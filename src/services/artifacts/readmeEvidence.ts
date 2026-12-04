import type { PoolClient } from 'pg';
import { isUuid } from '../../middleware/anonSession.js';
import { isRevision } from '../revisionState.js';
import { cloneSchemaJson, parseSchemaJson, schemaJsonEqual, schemaJsonEvidence } from '../schemaJson.js';
import { digest } from './registry.js';

type Row = Record<string, any>;
export interface ReadmeProtection {
  required: boolean; firstReviewedRevision: number | null; reviewHeadGenerationId: string | null;
}
export interface ReadmeStored { record: Row; payload_text: string; generation_id: string | null; provenance: Row | null }
const fail = (): never => { throw new Error('README retained evidence is unsafe'); };
const object = (v: any): v is Row => v !== null && typeof v === 'object' && !Array.isArray(v);
const uuid = (v: any) => typeof v === 'string' && isUuid(v) && v === v.toLowerCase();
const hash = (v: any) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const text = (v: any) => typeof v === 'string' && v.length > 0;
const same = (a: any, b: any) => { if (!schemaJsonEqual(a, b)) fail(); };
const parse = (v: any): Row => { if (typeof v !== 'string') return fail(); const result = parseSchemaJson(v); return object(result) ? result : fail(); };

// No pg parser, ordinary DTO or global serializer changes. Unknown step data is
// authoritative only through validated source text, never a rounded driver value.
export function exactReadmeRecord(row: ReadmeStored): Row {
  // A resolved README already contains exact values; raw SQL rows contain the
  // driver's rounded projection. In both cases text is the source of authority.
  const exact = parse(row.payload_text);
  if (schemaJsonEqual(exact, row.record)) return exact;
  return schemaJsonEvidence(row.payload_text, row.record);
}
export function savedReadmePayload(record: Row) {
  if (!Object.hasOwn(record, 'overview') || !Object.hasOwn(record, 'getting_started')
    || typeof record.overview !== 'string' || !Array.isArray(record.getting_started)) return fail();
  for (const step of record.getting_started) {
    if (!object(step) || !Object.hasOwn(step, 'description') || !Object.hasOwn(step, 'command') || typeof step.description !== 'string'
      || !(step.command === null || typeof step.command === 'string')) return fail();
  }
  return cloneSchemaJson({ overview: record.overview, gettingStarted: record.getting_started });
}

// One parameterized, read-only statement observes EVERY committed protection
// signal. Ready/rejected work alone is deliberately excluded. Parent snapshots
// and source revisions are retained evidence, not today's mutable artifact.
export const README_REVIEW_EVIDENCE_SQL = `/* readme:review-evidence */
 SELECT 'generation' AS evidence_kind,g.id::text AS evidence_id,to_jsonb(g)::text AS evidence_text,
 g.payload::text AS payload_text,s.data::text AS source_text,
 to_jsonb(parent)::text AS parent_text,parent.payload::text AS parent_payload_text,ps.data::text AS parent_source_text,
 jsonb_build_object('overview',g.payload->'overview','gettingStarted',g.payload->'getting_started')::text AS candidate_text
 FROM public.artifact_generations g
 LEFT JOIN public.map_versions s ON s.map_id=g.map_id AND s.version=g.source_revision
 LEFT JOIN public.artifact_generations parent ON parent.id=g.parent_id AND parent.map_id=g.map_id AND parent.artifact_type='readme'
 LEFT JOIN public.map_versions ps ON ps.map_id=parent.map_id AND ps.version=parent.source_revision
 WHERE g.map_id=$1 AND g.artifact_type='readme' AND g.origin='review_edit'
 UNION ALL
 SELECT 'proposal',p.id::text,to_jsonb(p)::text,NULL,NULL,NULL,NULL,NULL,NULL
 FROM public.map_change_proposals p WHERE p.map_id=$1 AND
 ((p.state='applied' AND (p.request_payload->'context'->>'activeView'='readme'
   OR p.preview_response->'context'->>'activeView'='readme')) OR p.apply_receipt ? 'readme')
 UNION ALL
 SELECT 'version',v.version::text,jsonb_build_object('map_id',v.map_id,'version',v.version,
 'proposal_id',v.proposal_id,'summary',v.summary,'change_metadata',v.change_metadata)::text,
 v.data::text,previous.data::text,NULL,NULL,NULL,NULL
 FROM public.map_versions v LEFT JOIN public.map_change_proposals p ON p.id=v.proposal_id AND p.map_id=v.map_id
 LEFT JOIN public.map_versions previous ON previous.map_id=v.map_id AND previous.version=v.version-1
 WHERE v.map_id=$1 AND (v.change_metadata ? 'readmeEvent' OR (v.change_metadata->'diff') ? 'readme'
   OR p.request_payload->'context'->>'activeView'='readme' OR p.apply_receipt ? 'readme')`;

function generation(row: Row, payloadText: any, sourceText: any, mapId: string, revision: number) {
  if (!uuid(row.id) || row.map_id !== mapId || row.artifact_type !== 'readme'
    || !['generated','review_edit'].includes(row.origin) || !isRevision(row.source_revision) || row.source_revision > revision
    || !text(row.generator_version) || !text(row.dependency_policy) || !hash(row.input_fingerprint)
    || typeof payloadText !== 'string' || digest(payloadText) !== row.payload_fingerprint || typeof sourceText !== 'string'
    || digest(JSON.stringify([row.dependency_policy,row.generator_version,sourceText])) !== row.input_fingerprint) return fail();
  const payload = parse(payloadText);
  same(payload, row.payload);
  if (!uuid(payload.id) || payload.map_id !== mapId || !isRevision(payload.version) || payload.version > revision
    || row.storage_key !== String(payload.version) || !text(payload.created_at) || !text(payload.updated_at)) return fail();
  return { record: payload, payload: savedReadmePayload(payload) };
}

// Integrity and cross-record binding only. Operation/sourceIndices validation and
// candidate/delta construction belong to R5/R7; this does not implement them.
export async function resolveReadmeProtection(client: Pick<PoolClient, 'query'>, mapId: string,
  revision: number, stored: ReadmeStored[]) {
  const rows = (await client.query(README_REVIEW_EVIDENCE_SQL, [mapId])).rows as Row[];
  const generations = new Map<string, Row>(), proposals = new Map<string, Row>(), versions = new Map<number, Row>();
  for (const row of rows) {
    const value = parse(row.evidence_text);
    const key = row.evidence_kind === 'version' ? value.version : value.id;
    const target: Map<any, Row> = row.evidence_kind === 'generation' ? generations
      : row.evidence_kind === 'proposal' ? proposals : row.evidence_kind === 'version' ? versions : fail();
    if (String(key) !== row.evidence_id || target.has(key)) return fail();
    target.set(key, { ...row, value });
  }
  if (generations.size !== proposals.size || generations.size !== versions.size) return fail();
  for (const row of stored) if (row.provenance?.origin === 'review_edit' && !generations.has(row.generation_id!)) return fail();
  let first: number | null = null, head: string | null = null;
  const usedProposals = new Set(), usedVersions = new Set();
  for (const entry of [...generations.values()].sort((a,b) => a.value.source_revision - b.value.source_revision)) {
    const g = entry.value;
    if (g.origin !== 'review_edit') return fail();
    const current = generation(g, entry.payload_text, entry.source_text, mapId, revision);
    const parent = parse(entry.parent_text);
    if (parent.origin === 'review_edit') same(parent, generations.get(parent.id)?.value);
    const original = generation(parent, entry.parent_payload_text, entry.parent_source_text, mapId, revision);
    const version = versions.get(g.source_revision), v = version?.value;
    const p = proposals.get(v?.proposal_id)?.value;
    if (!v || !p || v.map_id !== mapId || v.summary !== 'README documentation updated'
      || p.state !== 'applied' || p.map_id !== mapId || !uuid(p.id) || !uuid(p.actor_id)
      || !object(p.validation_policy) || p.validation_policy.artifacts !== g.dependency_policy || !text(p.generator_id)
      || !isRevision(p.base_revision) || p.applied_revision !== p.base_revision + 1 || p.applied_revision !== v.version
      || g.source_revision !== v.version || current.record.version !== v.version || g.parent_id !== parent.id
      || parent.source_revision > p.base_revision || original.record.version > p.base_revision
      || (head !== null && parent.id !== head) || usedProposals.has(p.id) || usedVersions.has(v.version)
      || version!.payload_text !== entry.source_text || version!.source_text !== entry.source_text) return fail();
    const request = p.request_payload, preview = p.preview_response, receipt = p.apply_receipt;
    if (!object(request) || request.context?.activeView !== 'readme' || request.context.selectedTarget !== null
      || request.expectedBaseRevision !== p.base_revision || typeof request.instruction !== 'string'
      || request.instruction !== request.instruction.trim() || !request.instruction.length || request.instruction.length > 2000) return fail();
    same(request.context, { activeView: 'readme', selectedTarget: null });
    const intent = request.readmeIntent === undefined ? 'edit_content' : request.readmeIntent;
    if (!['edit_content','reaffirm_source'].includes(intent) || request.readmeIntent === 'edit_content') return fail();
    const normalized = { instruction: request.instruction, context: request.context, expectedBaseRevision: request.expectedBaseRevision,
      ...(request.readmeIntent === undefined ? {} : { readmeIntent: request.readmeIntent }) };
    if (digest(JSON.stringify(normalized)) !== p.request_digest || digest(version!.source_text) !== p.base_fingerprint
      || typeof entry.candidate_text !== 'string' || digest(entry.candidate_text) !== p.candidate_fingerprint) return fail();
    const base = { artifactType: 'readme', version: original.record.version, generationId: parent.id, sourceRevision: parent.source_revision };
    const captured = request._readmeArtifact;
    if (!object(captured) || captured.evidenceVersion !== 1 || captured.canonicalText !== version!.source_text
      || captured.recordText !== entry.parent_payload_text
      || captured.headToken !== digest(JSON.stringify([parent.id,entry.parent_payload_text]))) return fail();
    same(captured.baseArtifact, base);
    same(captured.protection, { required: head !== null, firstReviewedRevision: first, reviewHeadGenerationId: head });
    if (!object(preview) || !object(receipt) || preview.contractVersion !== 1 || receipt.contractVersion !== 1
      || preview.mapId !== mapId || receipt.mapId !== mapId || preview.proposalId !== p.id || receipt.proposalId !== p.id
      || preview.status !== 'ready' || receipt.status !== 'applied' || preview.baseRevision !== p.base_revision
      || receipt.previousRevision !== p.base_revision || receipt.revision !== v.version || receipt.version !== v.version
      || preview.readmeIntent !== intent || receipt.readmeIntent !== intent || typeof preview.summary !== 'string'
      || preview.summary !== receipt.summary || !Array.isArray(preview.operations) || !preview.operations.length) return fail();
    same(preview.context, request.context); same(preview.baseArtifact, base); same(receipt.baseArtifact, base);
    same(preview.protection, captured.protection);
    same(preview.artifactImpactsContext, { asOfRevision: v.version, semantics: 'proposed_revision_snapshot' });
    same(receipt.artifactFreshnessContext, { asOfRevision: v.version, semantics: 'transaction_snapshot' });
    same(preview.affectedSections, ['readme']); same(receipt.affectedSections, ['readme']);
    same(receipt.data, parse(entry.source_text));
    const metadata = v.change_metadata, event = metadata?.readmeEvent, delta = event?.diff;
    if (!object(event) || event.eventVersion !== 1 || event.revision !== v.version || event.proposalId !== p.id
      || !object(delta) || delta.sourceReaffirmed !== (intent === 'reaffirm_source') || preview.diff?.hasChanges !== true) return fail();
    if (!Array.isArray(delta.changedFields) || !object(delta.gettingStarted)
      || !['added','removed','changed','positions'].every(key => Array.isArray(delta.gettingStarted[key]))) return fail();
    same(metadata.validationPolicy, p.validation_policy); same(metadata.operations, preview.operations);
    same(metadata.diff, preview.diff); same(preview.diff, receipt.diff); same(delta, preview.diff.readme);
    same(event.baseArtifact, base);
    same(event.publication, { generationId: g.id, parentGenerationId: parent.id, version: v.version, sourceRevision: v.version });
    same(delta.before, original.payload); same(delta.after, current.payload);
    same(delta.changedFields, ['overview','gettingStarted'].filter(key => !schemaJsonEqual(delta.before[key], delta.after[key])));
    if (intent === 'reaffirm_source') {
      if (request.instruction !== 'Reaffirm the unchanged README against the current project sources.'
        || p.generator_id !== 'readme-reaffirmation:deterministic-v1') return fail();
      same(preview.operations, [{ op: 'reaffirm_source', path: 'readme' }]);
      same(delta.before, delta.after); same(delta.changedFields, []);
      same(delta.gettingStarted, { added: [], removed: [], changed: [], positions: [] });
      const reason = parent.generator_version !== g.generator_version || parent.dependency_policy !== g.dependency_policy
        ? 'generator_changed' : 'source_changed';
      if (reason === 'source_changed' && parent.input_fingerprint === g.input_fingerprint) return fail();
      same(delta.sourceReview, { originalSourceRevision: parent.source_revision, originalSourceFingerprint: parent.input_fingerprint,
        originalGeneratorVersion: parent.generator_version, reviewedRevision: p.base_revision,
        reviewedSourceFingerprint: g.input_fingerprint, reviewedGeneratorVersion: g.generator_version, staleReason: reason });
    } else if (schemaJsonEqual(delta.before, delta.after) || Object.hasOwn(delta, 'sourceReview')) return fail();
    const record = receipt.readme;
    if (!object(record) || record.mapId !== mapId || record.version !== v.version || record.generationId !== g.id
      || record.sourceRevision !== v.version || record.currentRevision !== v.version || record.sourceFingerprint !== g.input_fingerprint
      || record.generatorVersion !== g.generator_version || record.publishedAt !== g.published_at || record.freshness?.status !== 'fresh'
      || record.freshness?.reason !== 'inputs_unchanged' || record.isCurrent !== true || record.inspectionOnly !== false
      || record.readMode !== 'tracked') return fail();
    same({ overview: record.overview, gettingStarted: record.gettingStarted }, current.payload);
    if (record.createdAt !== new Date(current.record.created_at).toISOString()
      || record.updatedAt !== new Date(current.record.updated_at).toISOString()
      || preview.createdAt !== new Date(p.ready_at).toISOString() || preview.expiresAt !== new Date(p.expires_at).toISOString()
      || receipt.appliedAt !== new Date(p.applied_at).toISOString()) return fail();
    first ??= v.version; head = g.id;
    same(receipt.protection, { required: true, firstReviewedRevision: first, reviewHeadGenerationId: head });
    usedProposals.add(p.id); usedVersions.add(v.version);
  }
  const protection: ReadmeProtection = { required: head !== null, firstReviewedRevision: first, reviewHeadGenerationId: head };
  const selected = head === null ? undefined : stored.find(row => row.generation_id === head);
  if (head !== null) {
    const expected = generations.get(head)!;
    if (!selected || selected.payload_text !== expected.payload_text || selected.record.version !== expected.value.source_revision
      || selected.provenance?.payload_fingerprint !== expected.value.payload_fingerprint) return fail();
    for (const field of ['id','map_id','artifact_type','origin','source_revision','input_fingerprint','generator_version','dependency_policy','parent_id','published_at']) {
      same(selected.provenance?.[field], expected.value[field]);
    }
    same(exactReadmeRecord(selected), expected.value.payload);
  }
  const evidenceToken = digest(JSON.stringify(rows.map(row => [row.evidence_kind,row.evidence_id,row.evidence_text,
    row.source_text,row.payload_text,row.parent_text,row.parent_payload_text,row.parent_source_text,row.candidate_text])
    .sort((a,b) => { const x = JSON.stringify(a), y = JSON.stringify(b); return x < y ? -1 : x > y ? 1 : 0; })));
  return { protection, selected, evidenceToken };
}
