import type { PoolClient } from 'pg';
import { isUuid } from '../middleware/anonSession.js';
import { MapprSystemSchema } from '../schema/mapprSystem.js';
import { readRevisionedMap } from './canonicalRevision.js';
import { isRevision } from './revisionState.js';
import { ArtifactError, artifactReadTransaction, freshness, resolveArtifact } from './artifacts/provenance.js';
import { digest, inputExpression, inputFingerprint } from './artifacts/registry.js';

type Row = Record<string, any>;
const fail = (): never => { throw new ArtifactError(500, 'internal_error'); };
const invalid = (): never => { throw new ArtifactError(400, 'invalid_request'); };
const hash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const uuid = (value: unknown): value is string => isUuid(value) && value === value.toLowerCase();
const object = (value: unknown): value is Row => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonblank = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

// Calendar validation only: no Date conversion may round a pagination key or
// rewrite a retained document timestamp. Metadata and saved strings differ.
export function validAdrHistoryTimestamp(value: unknown, metadata = false): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})([T ])(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-](?:\d{2}|\d{4}|\d{6}|\d{2}:\d{2}|\d{2}:\d{2}:\d{2}))$/.exec(value);
  if (!match) return false;
  if (metadata && (match[4] !== 'T' || match[8]?.length !== 6 || match[9] !== 'Z')) return false;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]!
    || Number(match[5]) > 23 || Number(match[6]) > 59 || Number(match[7]) > 59) return false;
  const zone = match[9]!;
  if (zone !== 'Z') {
    const parts = zone.slice(1).replaceAll(':', '').match(/\d{2}/g)!;
    if (Number(parts[0]) > 23 || parts.slice(1).some(part => Number(part) > 59)) return false;
  }
  return true;
}

interface Cursor { v: 1; mapId: string; at: string; generationId: string }
const encode = (cursor: Cursor) => Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
function decode(value: unknown, mapId: string): Cursor {
  try {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) return invalid();
    const bytes = Buffer.from(value, 'base64url');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const candidate = JSON.parse(text);
    if (!object(candidate) || candidate.v !== 1 || candidate.mapId !== mapId || !uuid(candidate.mapId)
      || !uuid(candidate.generationId) || !validAdrHistoryTimestamp(candidate.at, true)) return invalid();
    const cursor: Cursor = { v: 1, mapId, at: candidate.at, generationId: candidate.generationId };
    // Fixed key order/UTF-8/base64url round trip rejects duplicates, extras,
    // whitespace, escaped identities and noncanonical trailing encoding bits.
    if (encode(cursor) !== value) return invalid();
    return cursor;
  } catch { return invalid(); }
}

const recording = `to_char(g.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const generationSelect = `SELECT g.id,g.map_id,g.artifact_type,g.storage_key,g.origin,g.source_revision,
  g.input_fingerprint,g.generator_version,g.dependency_policy,g.payload_fingerprint,g.payload::text AS payload_text,
  ${recording} AS recorded_at,v.version AS bound_revision,${inputExpression('adrs', 'v.data')} AS source_input_text
  FROM public.artifact_generations g LEFT JOIN public.map_versions v
    ON v.map_id=g.map_id AND v.version=g.source_revision
  WHERE g.map_id=$1 AND g.artifact_type='adrs'`;

function document(payload: Row, mapId: string, storageKey: string) {
  if (payload.map_id !== mapId || !uuid(payload.id) || !hash(payload.tech_arch_hash)
    || payload.tech_arch_hash !== storageKey || !Array.isArray(payload.adrs)
    || !validAdrHistoryTimestamp(payload.created_at) || !validAdrHistoryTimestamp(payload.updated_at)) return fail();
  const adrs = payload.adrs.map((adr: unknown) => {
    if (!object(adr) || !['tech_stack', 'architecture_node', 'architecture_edge'].includes(adr.subjectType)
      || ['subjectId','title','context','decision'].some(key => typeof adr[key] !== 'string')
      || !Array.isArray(adr.alternatives) || !Array.isArray(adr.consequences)
      || adr.consequences.some((value: unknown) => typeof value !== 'string')) return fail();
    const alternatives = adr.alternatives.map((alt: unknown) => {
      if (!object(alt) || typeof alt.option !== 'string' || typeof alt.reasonRejected !== 'string') return fail();
      return { option: alt.option, reasonRejected: alt.reasonRejected };
    });
    return { subjectType: adr.subjectType, subjectId: adr.subjectId, title: adr.title,
      context: adr.context, decision: adr.decision, alternatives, consequences: [...adr.consequences] as string[] };
  });
  return { mapId, techArchHash: payload.tech_arch_hash, adrs, createdAt: payload.created_at, updatedAt: payload.updated_at };
}

function project(row: Row, mapId: string, revision: number, fingerprint: string, selected: string | null) {
  if (!uuid(row.id) || row.map_id !== mapId || row.artifact_type !== 'adrs' || !hash(row.storage_key)
    || !hash(row.payload_fingerprint) || typeof row.payload_text !== 'string'
    || digest(row.payload_text) !== row.payload_fingerprint || !validAdrHistoryTimestamp(row.recorded_at, true)) return fail();
  const payload: unknown = JSON.parse(row.payload_text);
  if (!object(payload)) return fail();
  const saved = document(payload, mapId, row.storage_key);
  const legacy = row.origin === 'legacy';
  if (legacy) {
    if ([row.source_revision,row.input_fingerprint,row.generator_version,row.dependency_policy,row.bound_revision].some(value => value !== null)) return fail();
  } else {
    if (row.origin !== 'generated' || !isRevision(row.source_revision) || row.source_revision > revision
      || row.bound_revision !== row.source_revision || !hash(row.input_fingerprint)
      || !nonblank(row.generator_version) || !nonblank(row.dependency_policy) || typeof row.source_input_text !== 'string'
      || digest(JSON.stringify([row.dependency_policy, row.generator_version, row.source_input_text])) !== row.input_fingerprint) return fail();
  }
  const metadata = freshness('adrs', { record: payload, payload_text: row.payload_text, provenance: row, generation_id: row.id }, fingerprint, revision);
  if (!['inputs_unchanged','generator_changed','source_changed','provenance_unknown'].includes(metadata.reason)) return fail();
  return { metadata: { generationId: row.id, recordKind: legacy ? 'legacy_archive' as const : 'generated' as const,
    sourceRevision: row.source_revision as number | null, sourceFingerprint: row.input_fingerprint as string | null,
    generatorVersion: row.generator_version as string | null, publishedAt: legacy ? null : row.recorded_at as string,
    recordedAt: row.recorded_at as string, isSelected: selected === row.id,
    freshness: { status: metadata.status, reason: metadata.reason } }, document: saved };
}

// This reader uses no publisher, quota service, AI or mutation callback. The
// explicit first query is necessary: shared GET authorization skips ownership,
// and withArtifactSnapshot checks readiness before its callback can check owner.
export async function readAdrHistory(mapId: string, actorId: string, query: Record<string, unknown>, generationId?: string) {
  if (!isUuid(mapId) || (generationId !== undefined && !isUuid(generationId))) throw new ArtifactError(404, 'not_found');
  mapId = mapId.toLowerCase(); generationId = generationId?.toLowerCase();
  return artifactReadTransaction(async (client: PoolClient) => {
    const owned = await client.query('/* adr-history:owner */ SELECT id FROM public.maps WHERE id=$1 AND anon_id=$2', [mapId, actorId.toLowerCase()]);
    if (owned.rowCount !== 1) throw new ArtifactError(404, 'not_found');
    const map = await readRevisionedMap(mapId, client);
    if (map.anon_id !== actorId.toLowerCase()) throw new ArtifactError(404, 'not_found');
    if (Object.keys(query).some(key => generationId !== undefined || !['limit','cursor'].includes(key))) return invalid();
    if (query.limit !== undefined && (typeof query.limit !== 'string' || !/^(?:[1-9]|[1-4][0-9]|50)$/.test(query.limit))) return invalid();
    const limit = query.limit === undefined ? 20 : Number(query.limit);
    const cursor = query.cursor === undefined ? null : decode(query.cursor, mapId);
    if (cursor) {
      const { rows } = await client.query(`/* adr-history:boundary */ SELECT g.id,${recording} AS recorded_at
        FROM public.artifact_generations g WHERE g.map_id=$1 AND g.artifact_type='adrs' AND g.id=$2`, [mapId, cursor.generationId]);
      if (rows.length !== 1 || rows[0].id !== cursor.generationId || rows[0].recorded_at !== cursor.at) return invalid();
    }
    const context = { system: MapprSystemSchema.parse(map.data), revision: map.current_revision };
    const current = await resolveArtifact(client, mapId, 'adrs', context);
    const selected = current.row?.generation_id ?? null;
    if (selected !== null && (!uuid(selected) || current.row?.provenance?.id !== selected
      || current.row.provenance.map_id !== mapId || current.row.provenance.artifact_type !== 'adrs')) return fail();
    const { rows: [input] } = await client.query(`/* adr-history:inputs */ SELECT ${inputExpression('adrs', 'm.data')} AS input_text
      FROM public.maps m WHERE m.id=$1`, [mapId]);
    if (!input || typeof input.input_text !== 'string') return fail();
    const fingerprint = inputFingerprint('adrs', input.input_text);
    const base = { contractVersion: 1 as const, mapId, artifactType: 'adrs' as const,
      currentRevision: map.current_revision, selectedGenerationId: selected, readMode: 'history' as const, inspectionOnly: true as const };
    if (generationId !== undefined) {
      const { rows } = await client.query(`/* adr-history:detail */ ${generationSelect} AND g.id=$2`, [mapId, generationId]);
      if (rows.length === 0) throw new ArtifactError(404, 'not_found');
      if (rows.length !== 1 || rows[0].id !== generationId) return fail();
      const result = project(rows[0], mapId, map.current_revision, fingerprint, selected);
      return { ...base, generation: { ...result.metadata, document: result.document } };
    }
    const { rows } = await client.query(`/* adr-history:list */ ${generationSelect}
      AND ($2::timestamptz IS NULL OR (g.published_at,g.id)<($2::timestamptz,$3::uuid))
      ORDER BY g.published_at DESC,g.id DESC LIMIT $4`, [mapId, cursor?.at ?? null, cursor?.generationId ?? null, limit + 1]);
    if (rows.length > limit + 1 || new Set(rows.map(row => row.id)).size !== rows.length) return fail();
    const values = rows.map(row => project(row, mapId, map.current_revision, fingerprint, selected).metadata);
    const generations = values.slice(0, limit), last = generations.at(-1);
    return { ...base, generations, pagination: { limit, nextCursor: values.length > limit && last
      ? encode({ v: 1, mapId, at: last.recordedAt, generationId: last.generationId }) : null } };
  });
}
