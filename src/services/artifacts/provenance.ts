import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from '../../db/pool.js';
import { revisionTransaction } from '../../db/revisionTransaction.js';
import { MapprSystemSchema, type MapprSystem } from '../../schema/mapprSystem.js';
import { readRevisionedMap } from '../canonicalRevision.js';
import { ARTIFACTS, ARTIFACT_POLICY, artifactTypes, digest, generatorVersion, inputExpression, inputFingerprint, storageKey, type ArtifactType } from './registry.js';
import { exactReadmeRecord, resolveReadmeProtection } from './readmeEvidence.js';
import { schemaJsonEqual } from '../schemaJson.js';

export class ArtifactError extends Error {
  constructor(readonly status: number, readonly code: string, readonly details: Record<string, unknown> = {}) { super(code); }
}
type Client = Pick<PoolClient, 'query'>;
type Row = Record<string, any>;
interface Stored { record: Row; payload_text: string; provenance: Row | null; generation_id: string | null }
export interface ArtifactSource {
  kind: ArtifactType; mapId: string; actorId: string; generationId: string; revision: number;
  system: MapprSystem; key: string; fingerprint: string; slotToken: string | null;
  // API/schema binding to the tracked head, which can live in an older slot.
  headToken?: string | null;
  readmeBinding?: { canonicalText: string; policy: string; generatorVersion: string; protectionToken: string;
    protection: { required: boolean; firstReviewedRevision: number | null; reviewHeadGenerationId: string | null };
    head: ReturnType<typeof readmeHeadEvidence> };
}
export async function artifactReadTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL statement_timeout='10s'"); await client.query("SET LOCAL lock_timeout='1s'");
    return await work(client);
  } finally { try { await client.query('ROLLBACK'); } finally { client.release(); } }
}
async function mapContext(client: Client, mapId: string) {
  const map = await readRevisionedMap(mapId, client);
  return { map, system: MapprSystemSchema.parse(map.data) };
}
async function inputs(client: Client, mapId: string, kind: ArtifactType, canonicalText?: string) {
  const expression = canonicalText === undefined ? 'm.data' : '$2::jsonb';
  const { rows: [row] } = await client.query(`/* artifacts:inputs:${kind} */ SELECT ${inputExpression(kind, expression)} AS input_text
    FROM public.maps m WHERE m.id=$1`, canonicalText === undefined ? [mapId] : [mapId, canonicalText]);
  if (!row) throw new ArtifactError(404, 'not_found');
  return inputFingerprint(kind, row.input_text);
}
export async function storedArtifacts(client: Client, mapId: string, kind: ArtifactType): Promise<Stored[]> {
  return (await client.query(`/* artifacts:rows:${kind} */ SELECT to_jsonb(a)-'generation_id' AS record,
    (to_jsonb(a)-'generation_id')::text AS payload_text,a.generation_id,
    to_jsonb(g)-'payload' AS provenance FROM public.${ARTIFACTS[kind].table} a
    LEFT JOIN public.artifact_generations g ON g.id=a.generation_id AND g.map_id=a.map_id AND g.artifact_type=$2
    WHERE a.map_id=$1 ORDER BY COALESCE(g.published_at,a.updated_at) DESC,a.id DESC`, [mapId, kind])).rows;
}
const keyOf = (kind: ArtifactType, row: Stored) => ARTIFACTS[kind].key === 'version' ? String(row.record.version)
  : ARTIFACTS[kind].key === 'hash' ? row.record.tech_arch_hash : 'single';
const token = (row?: Stored) => row ? digest(JSON.stringify([row.generation_id, row.payload_text])) : null;
// These artifacts share revision-bound review publication. Each generator guards
// its OWN tracked head: independent schema modes have no cross-artifact input.
const revisionHeadCas = (kind: ArtifactType) => kind === 'api_contract' || kind === 'relational_schema' || kind === 'document_schema' || kind === 'readme';
// Shared exact identity for artifact-bound proposals and generation CAS.
export const artifactIdentityToken = token;
function verifiedPayload(row: Stored) {
  return row.provenance && row.provenance.payload_fingerprint === digest(row.payload_text)
    && row.provenance.source_revision !== null;
}
export function freshness(kind: ArtifactType, row: Stored | undefined, fingerprint: string, revision: number) {
  const base = { currentRevision: revision, sourceRevision: row?.provenance?.source_revision ?? null,
    generationId: row?.generation_id ?? null, sourceFingerprint: row?.provenance?.input_fingerprint ?? null,
    generatorVersion: row?.provenance?.generator_version ?? null, publishedAt: row?.provenance?.published_at ?? null };
  if (!row) return { ...base, status: 'missing', reason: 'not_generated' };
  if (!row.provenance || row.provenance.source_revision === null) return { ...base, status: 'stale', reason: 'provenance_unknown' };
  if (!verifiedPayload(row)) return { ...base, status: 'stale', reason: 'payload_changed' };
  if (row.provenance.dependency_policy !== ARTIFACT_POLICY || row.provenance.generator_version !== generatorVersion(kind)) {
    return { ...base, status: 'stale', reason: 'generator_changed' };
  }
  return row.provenance.input_fingerprint === fingerprint
    ? { ...base, status: 'fresh', reason: 'inputs_unchanged' } : { ...base, status: 'stale', reason: 'source_changed' };
}
const artifactHead = (kind: ArtifactType, rows: Stored[], fingerprint: string, revision: number) =>
  rows.find(row => freshness(kind, row, fingerprint, revision).status === 'fresh') ?? rows[0];
export async function readmeProtection(client: Client, mapId: string, revision: number, rows: Stored[]) {
  try { return await resolveReadmeProtection(client, mapId, revision, rows); }
  catch { throw new ArtifactError(503, 'artifact_safety_not_ready'); }
}
function allowReadmeGeneration(required: boolean) {
  if (required) throw new ArtifactError(409, 'readme_review_required', {
    message: 'Review a README replacement before publishing it.',
  });
}
function readmeHeadEvidence(row?: Stored) {
  if (!row) return null;
  // Fixed metadata projection: never serialize a decoded payload as evidence.
  const g = row.provenance;
  return { generationId: row.generation_id, recordText: row.payload_text, source: g ? {
    id: g.id, mapId: g.map_id, artifactType: g.artifact_type, storageKey: g.storage_key, origin: g.origin,
    sourceRevision: g.source_revision, inputFingerprint: g.input_fingerprint, generatorVersion: g.generator_version,
    policy: g.dependency_policy, payloadFingerprint: g.payload_fingerprint, parentGenerationId: g.parent_id, publishedAt: g.published_at,
  } : null };
}
async function readmeCanonicalText(client: Client, mapId: string) {
  const { rows: [row] } = await client.query('/* readme:canonical */ SELECT data::text AS canonical_text FROM public.maps WHERE id=$1', [mapId]);
  if (typeof row?.canonical_text !== 'string') throw new ArtifactError(503, 'artifact_safety_not_ready');
  return row.canonical_text as string;
}
export async function resolveArtifact(client: Client, mapId: string, kind: ArtifactType,
  context: { system: MapprSystem; revision: number; canonicalText?: string }, legacy = false) {
  const fingerprint = await inputs(client, mapId, kind, context.canonicalText);
  let rows = await storedArtifacts(client, mapId, kind);
  if (kind === 'readme') {
    const state = await readmeProtection(client, mapId, context.revision, rows);
    if (state.protection.required) {
      const row = !legacy || keyOf(kind, state.selected!) === storageKey(kind, context.system, context.revision) ? state.selected : undefined;
      return { row: row ? { ...row, record: exactReadmeRecord(row) } : undefined, metadata: freshness(kind, row, fingerprint, context.revision) };
    }
  }
  if (legacy) rows = rows.filter(row => keyOf(kind, row) === storageKey(kind, context.system, context.revision));
  const row = artifactHead(kind, rows, fingerprint, context.revision);
  return { row: kind === 'readme' && row ? { ...row, record: exactReadmeRecord(row) } : row,
    metadata: freshness(kind, row, fingerprint, context.revision) };
}
export async function withArtifactSnapshot<T>(mapId: string, work: (client: PoolClient, context: { system: MapprSystem; revision: number; ownerId: string }) => Promise<T>) {
  return artifactReadTransaction(async client => {
    const { map, system } = await mapContext(client, mapId);
    return work(client, { system, revision: map.current_revision, ownerId: map.anon_id });
  });
}
export async function captureArtifactSource(mapId: string, actorId: string, kind: ArtifactType): Promise<ArtifactSource> {
  return withArtifactSnapshot(mapId, async (client, context) => {
    if (context.ownerId !== actorId.toLowerCase()) throw new ArtifactError(404, 'not_found');
    const key = storageKey(kind, context.system, context.revision);
    const rows = await storedArtifacts(client, mapId, kind);
    const fingerprint = await inputs(client, mapId, kind);
    let readmeBinding: ArtifactSource['readmeBinding'];
    if (kind === 'readme') {
      const state = await readmeProtection(client, mapId, context.revision, rows);
      allowReadmeGeneration(state.protection.required);
      readmeBinding = { canonicalText: await readmeCanonicalText(client, mapId), policy: ARTIFACT_POLICY,
        generatorVersion: generatorVersion(kind), protectionToken: state.evidenceToken, protection: state.protection,
        head: readmeHeadEvidence(artifactHead(kind, rows, fingerprint, context.revision)) };
      if (inputFingerprint(kind, readmeBinding.canonicalText) !== fingerprint) throw new ArtifactError(503, 'artifact_safety_not_ready');
    }
    return { kind, mapId, actorId, generationId: randomUUID(), revision: context.revision, system: context.system, key,
      fingerprint, slotToken: token(rows.find(row => keyOf(kind, row) === key)),
      ...(revisionHeadCas(kind) ? { headToken: token(artifactHead(kind, rows, fingerprint, context.revision)) } : {}),
      ...(readmeBinding ? { readmeBinding } : {}) };
  });
}
async function lockOwner(client: PoolClient, mapId: string, actorId: string) {
  await client.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
  const { rows: [row] } = await client.query('/* artifacts:lock */ SELECT id,anon_id FROM public.maps WHERE id=$1 FOR UPDATE', [mapId]);
  if (!row || row.anon_id !== actorId.toLowerCase()) throw new ArtifactError(404, 'not_found');
  return mapContext(client, mapId); // Fresh history statement AFTER map lock.
}
async function saveGeneration(client: PoolClient, kind: ArtifactType, row: Stored, id: string,
  source?: { revision: number; fingerprint: string; generatorVersion: string; policy: string }, origin = 'generated', parentId: string | null = null) {
  // Snapshot exact PostgreSQL JSONB, without a JavaScript reserialization.
  const result = await client.query(`/* artifacts:save:${kind} */ INSERT INTO public.artifact_generations
    (id,map_id,artifact_type,storage_key,origin,source_revision,input_fingerprint,generator_version,dependency_policy,
     payload_fingerprint,payload,parent_id)
    SELECT $1,a.map_id,$2,$3,$4,$5,$6,$7,$8,$9,to_jsonb(a)-'generation_id',$10
    FROM public.${ARTIFACTS[kind].table} a WHERE a.id=$11`,
  [id, kind, keyOf(kind, row), origin, source?.revision ?? null, source?.fingerprint ?? null,
    source?.generatorVersion ?? null, source?.policy ?? null, digest(row.payload_text), parentId, row.record.id]);
  if (result.rowCount !== 1) throw new ArtifactError(503, 'artifact_safety_not_ready');
}
async function archiveUnverified(client: PoolClient, kind: ArtifactType, row?: Stored) {
  if (row && (!row.provenance || row.provenance.payload_fingerprint !== digest(row.payload_text))) {
    await saveGeneration(client, kind, row, randomUUID(), undefined, 'legacy');
  }
}
export async function lockArtifactRows(client: PoolClient, mapId: string, kind: ArtifactType) {
  // The parent coordinates application publishers; these locks additionally
  // prevent an existing-row SQL writer from changing the value being archived.
  await client.query(`/* artifacts:lock-rows:${kind} */ SELECT id FROM public.${ARTIFACTS[kind].table}
    WHERE map_id=$1 ORDER BY id FOR UPDATE`, [mapId]);
}
async function attach(client: PoolClient, kind: ArtifactType, row: Stored, id: string) {
  const result = await client.query(`/* artifacts:attach:${kind} */ UPDATE public.${ARTIFACTS[kind].table}
    SET generation_id=$2 WHERE id=$1`, [row.record.id, id]);
  if (result.rowCount !== 1) throw new ArtifactError(503, 'artifact_safety_not_ready');
}
// Scoped transaction participant. Caller owns map/proposal/API row locks and
// has inserted the matching canonical history revision in this SAME transaction.
export async function publishApiContractReview(client: PoolClient, source: {
  mapId: string; recordText: string; parentId: string; fingerprint: string;
  revision: number; generationId: string; endpointsText: string; system: MapprSystem;
}) {
  return publishVersionedReview(client, 'api_contract', { ...source, itemsText: source.endpointsText });
}
export async function publishSchemaReview(client: PoolClient, kind: 'relational_schema' | 'document_schema', source: {
  mapId: string; recordText: string; parentId: string; fingerprint: string;
  revision: number; generationId: string; itemsText: string; system: MapprSystem;
}) {
  return publishVersionedReview(client, kind, source);
}
// Same versioned publication participant, restricted to these fixed registry keys.
// Caller owns map/proposal/artifact locks and has inserted R+1 history already.
async function publishVersionedReview(client: PoolClient, kind: 'api_contract' | 'relational_schema' | 'document_schema', source: {
  mapId: string; recordText: string; parentId: string; fingerprint: string;
  revision: number; generationId: string; itemsText: string; system: MapprSystem;
}) {
  const field = kind === 'api_contract' ? 'endpoints' : kind === 'relational_schema' ? 'tables' : 'collections';
  const inserted = await client.query(`/* artifacts:review-insert:${kind} */ INSERT INTO public.${ARTIFACTS[kind].table}
    (map_id,version,${field},created_at,updated_at)
    VALUES ($1,$2,$3::jsonb,(($4::jsonb)->>'created_at')::timestamptz,clock_timestamp())
    ON CONFLICT (map_id,version) DO NOTHING RETURNING id`,
  [source.mapId, source.revision, source.itemsText, source.recordText]);
  if (inserted.rowCount !== 1) throw new ArtifactError(409, 'artifact_publication_conflict');
  const row = (await storedArtifacts(client, source.mapId, kind)).find(row => row.record.id === inserted.rows[0].id);
  if (!row) throw new ArtifactError(503, 'artifact_safety_not_ready');
  await saveGeneration(client, kind, row, source.generationId,
    { revision: source.revision, fingerprint: source.fingerprint, generatorVersion: generatorVersion(kind), policy: ARTIFACT_POLICY },
    'review_edit', source.parentId);
  await attach(client, kind, row, source.generationId);
  const resolved = await resolveArtifact(client, source.mapId, kind, { system: source.system, revision: source.revision });
  if (resolved.row?.generation_id !== source.generationId || resolved.metadata.status !== 'fresh'
    || resolved.metadata.sourceRevision !== source.revision) throw new ArtifactError(503, 'artifact_safety_not_ready');
  return resolved;
}
const hydrate = (row: Stored) => ({ ...row.record, created_at: new Date(row.record.created_at), updated_at: new Date(row.record.updated_at) });
export async function publishArtifact<T extends Record<string, any>>(source: ArtifactSource, actorId: string, write: (client: PoolClient) => Promise<T>): Promise<T> {
  if (actorId.toLowerCase() !== source.actorId.toLowerCase()) throw new ArtifactError(404, 'not_found');
  return revisionTransaction(pool, async client => {
    const { map } = await lockOwner(client, source.mapId, actorId);
    let readmeRows: Stored[] | undefined;
    if (source.kind === 'readme') {
      await lockArtifactRows(client, source.mapId, source.kind);
      readmeRows = await storedArtifacts(client, source.mapId, source.kind);
      const state = await readmeProtection(client, source.mapId, map.current_revision, readmeRows);
      allowReadmeGeneration(state.protection.required);
      const binding = source.readmeBinding;
      if (!binding || binding.canonicalText !== await readmeCanonicalText(client, source.mapId)
        || binding.policy !== ARTIFACT_POLICY || binding.generatorVersion !== generatorVersion('readme')
        || binding.protectionToken !== state.evidenceToken || !schemaJsonEqual(binding.protection, state.protection) || source.key !== String(source.revision)
        || source.fingerprint !== inputFingerprint('readme', binding.canonicalText)) throw new ArtifactError(409, 'artifact_source_changed');
    }
    // Artifact edits can advance the revision without changing canonical inputs.
    // Recheck AFTER the parent lock; a matching input hash alone is insufficient.
    const guardHead = revisionHeadCas(source.kind);
    if (guardHead && map.current_revision !== source.revision) throw new ArtifactError(409, 'artifact_source_changed');
    const fingerprint = await inputs(client, source.mapId, source.kind);
    if (fingerprint !== source.fingerprint) throw new ArtifactError(409, 'artifact_source_changed');
    if (!readmeRows) await lockArtifactRows(client, source.mapId, source.kind);
    const rows = readmeRows ?? await storedArtifacts(client, source.mapId, source.kind);
    const previous = rows.find(row => keyOf(source.kind, row) === source.key);
    const head = guardHead ? artifactHead(source.kind, rows, fingerprint, map.current_revision) : undefined;
    // Same in-process work identity can recover an uncertain COMMIT only while
    // still the matching current publication. No duplicate usage write occurs.
    if (previous?.generation_id === source.generationId && verifiedPayload(previous)
      && (!guardHead || token(head) === token(previous))) {
      if (source.kind === 'readme' && (previous.provenance?.source_revision !== source.revision
        || freshness('readme', previous, fingerprint, map.current_revision).status !== 'fresh')) {
        throw new ArtifactError(409, 'artifact_publication_conflict');
      }
      return hydrate(previous) as unknown as T;
    }
    if (source.kind === 'readme' && !schemaJsonEqual(source.readmeBinding!.head, readmeHeadEvidence(head))) {
      throw new ArtifactError(409, 'artifact_publication_conflict');
    }
    // Compare exact generation/content across ALL slots, not version/UUID order.
    // Missing capture metadata fails closed; null explicitly means no head.
    if (guardHead && token(head) !== source.headToken) throw new ArtifactError(409, 'artifact_publication_conflict');
    if (token(previous) !== source.slotToken) throw new ArtifactError(409, 'artifact_publication_conflict');
    await archiveUnverified(client, source.kind, previous);
    const result = await write(client); // Existing upsert and usage accounting.
    const after = (await storedArtifacts(client, source.mapId, source.kind)).find(row => keyOf(source.kind, row) === source.key);
    if (!after) throw new ArtifactError(503, 'artifact_safety_not_ready');
    await saveGeneration(client, source.kind, after, source.generationId,
      { revision: source.revision, fingerprint: source.fingerprint, generatorVersion: generatorVersion(source.kind), policy: ARTIFACT_POLICY });
    await attach(client, source.kind, after, source.generationId);
    return result;
  });
}
export async function editReviewArtifact<T extends Record<string, any>>(mapId: string, actorId: string, kind: 'critique' | 'requirements',
  write: (client: PoolClient) => Promise<T | undefined>): Promise<T> {
  return revisionTransaction(pool, async client => {
    await lockOwner(client, mapId, actorId);
    await lockArtifactRows(client, mapId, kind);
    const previous = (await storedArtifacts(client, mapId, kind))[0];
    if (!previous) throw new ArtifactError(404, 'not_found');
    await archiveUnverified(client, kind, previous);
    const result = await write(client);
    if (!result) throw new ArtifactError(404, 'not_found');
    const after = (await storedArtifacts(client, mapId, kind))[0], id = randomUUID();
    const source = verifiedPayload(previous) ? { revision: previous.provenance!.source_revision,
      fingerprint: previous.provenance!.input_fingerprint, generatorVersion: previous.provenance!.generator_version,
      policy: previous.provenance!.dependency_policy } : undefined;
    await saveGeneration(client, kind, after, id, source, source ? 'review_edit' : 'legacy_edit', previous.provenance?.id ?? null);
    await attach(client, kind, after, id);
    return result;
  });
}
export async function artifactInventory(client: Client, mapId: string, canonicalText?: string, revision?: number) {
  const { map, system } = await mapContext(client, mapId);
  const context = { system, revision: revision ?? map.current_revision, canonicalText };
  const artifactFreshness: Record<string, any> = {}, artifactImpacts = [];
  for (const kind of artifactTypes) {
    const { metadata } = await resolveArtifact(client, mapId, kind, context);
    artifactFreshness[kind] = metadata;
    artifactImpacts.push({ artifactType: kind, action: metadata.status === 'missing' ? 'none' : metadata.status === 'fresh' ? 'retain' : 'invalidate', reason: metadata.reason });
  }
  return { artifactFreshness, artifactImpacts };
}
