import type { PoolClient } from 'pg';
import { schemaJsonEqual as isDeepStrictEqual, parseSchemaJson, schemaJsonEvidence } from '../schemaJson.js';
import type { MapprSystem } from '../../schema/mapprSystem.js';
import { PreviewRequestSchema } from '../../schema/changeProposal.js';
import { RelationalTableSchema } from '../../schema/relationalSchema.js';
import { DocumentCollectionSchema } from '../../schema/documentSchema.js';
import { digest } from '../artifacts/registry.js';
import { artifactIdentityToken } from '../artifacts/provenance.js';
import { relationalSchemaCandidate, documentSchemaCandidate, validateRelationalSchemaDiff, validateDocumentSchemaDiff } from './dbSchema.js';
import type { SchemaPreviewEvidence } from './artifacts.js';
import { ChangeError } from './errors.js';

export type SchemaKind = 'relational_schema' | 'document_schema';
export const schemaProposalTextColumns = `request_payload::text AS request_payload_text,
  preview_response::text AS preview_response_text,apply_receipt::text AS apply_receipt_text`;
export function hydrateSchemaProposal<T extends Record<string, any>>(row: T): T {
  const scopes = [row.request_payload?.context?.activeView,row.preview_response?.context?.activeView,row.apply_receipt?.baseArtifact?.artifactType];
  if (!scopes.some(kind => kind === 'relational_schema' || kind === 'document_schema')) return row;
  try {
    const result = { ...row } as Record<string, any>;
    for (const key of ['request_payload','preview_response','apply_receipt']) if (row[key] != null) {
      result[key] = schemaJsonEvidence(row[key + '_text'], row[key]);
    }
    return result as T;
  } catch { throw new ChangeError('proposal_obsolete'); }
}
// All SQL identifiers/path components below are server constants, never request data.
export const schemaCommitSpec = (kind: SchemaKind) => kind === 'relational_schema'
  ? { root: 'tables', domain: 'relationalSchema', child: 'columns', link: 'references', tuple: ['table','column'], event: 'relationalSchemaEvent' }
  : { root: 'collections', domain: 'documentSchema', child: 'fields', link: 'relation', tuple: ['kind','targetEntityId'], event: 'documentSchemaEvent' };

export function revalidateSchemaProposal(kind: SchemaKind, system: MapprSystem, canonicalText: string, proposal: {
  map_id: string; request_payload: Record<string, any>; request_digest: string; base_revision: number;
  candidate_fingerprint: string | null; preview_response: Record<string, any>;
}) {
  try {
    const spec = schemaCommitSpec(kind), { _schemaArtifact: evidence, ...request } = proposal.request_payload;
    const normalized = PreviewRequestSchema.parse(request), saved = proposal.preview_response;
    if (!evidence || evidence.evidenceVersion !== 1 || evidence.canonicalText !== canonicalText
      || normalized.context.activeView !== kind || normalized.context.selectedTarget !== null
      || normalized.expectedBaseRevision !== proposal.base_revision || !isDeepStrictEqual(normalized.context, saved.context)
      || digest(JSON.stringify(normalized)) !== proposal.request_digest
      || evidence.baseArtifact?.artifactType !== kind || !isDeepStrictEqual(evidence.baseArtifact, saved.baseArtifact)) throw new Error();
    const record = parseSchemaJson(evidence.recordText), payload = { [spec.root]: record[spec.root] };
    if (record.map_id !== proposal.map_id || record.version !== evidence.baseArtifact.version
      || evidence.provenance?.id !== evidence.baseArtifact.generationId || evidence.provenance.map_id !== proposal.map_id
      || evidence.provenance.artifact_type !== kind || evidence.provenance.source_revision !== evidence.baseArtifact.sourceRevision
      || evidence.provenance.payload_fingerprint !== digest(evidence.recordText)) throw new Error();
    if (artifactIdentityToken({ record, payload_text: evidence.recordText, generation_id: evidence.baseArtifact.generationId, provenance: evidence.provenance }) !== evidence.headToken
      || !isDeepStrictEqual(payload, evidence.payload)) throw new Error();
    const expected = kind === 'relational_schema'
      ? relationalSchemaCandidate(system, payload, { operations: saved.operations }, normalized.context)
      : documentSchemaCandidate(system, payload, { operations: saved.operations }, normalized.context);
    if (kind === 'relational_schema') validateRelationalSchemaDiff(system, payload, saved.diff);
    else validateDocumentSchemaDiff(system, payload, saved.diff);
    if (!isDeepStrictEqual(expected.operations, saved.operations) || !isDeepStrictEqual(expected.diff, saved.diff)
      || expected.summary !== saved.summary || !isDeepStrictEqual(expected.affectedSections, saved.affectedSections)
      || digest(JSON.stringify(expected.candidate)) !== proposal.candidate_fingerprint) throw new Error();
    return { ...expected, evidence: evidence as SchemaPreviewEvidence };
  } catch { throw new ChangeError('proposal_obsolete'); }
}

// Exact JSONB extension merge at container entityId, child name and unchanged
// relationship tuple. Retargeting intentionally replaces relationship extras.
// Both full container AND nested delta snapshots are rebuilt from the SQL values.
export function schemaProjectionSql(kind: SchemaKind): string {
  const { root, child, link, tuple } = schemaCommitSpec(kind);
  const sameLink = tuple.map(key => `old_child.item#>'{${link},${key}}'=wanted_child.item#>'{${link},${key}}'`).join(' AND ');
  const nestedSnapshots = (which: 'added' | 'removed', array: string) => `(SELECT COALESCE(jsonb_agg(item.value ORDER BY part.ord),'[]'::jsonb)
    FROM jsonb_array_elements(entry.value#>'{${child},${which}}') WITH ORDINALITY part(value,ord)
    JOIN LATERAL jsonb_array_elements(${array}) item(value) ON item.value->'name'=part.value->'name')`;
  return `/* changes:project-schema:${kind} */ WITH source AS (
    SELECT ($1::jsonb)->'${root}' AS items
  ), candidate AS (
    SELECT COALESCE(jsonb_agg(COALESCE(previous.item,'{}'::jsonb) || wanted.item || jsonb_build_object('${child}',
      (SELECT COALESCE(jsonb_agg(COALESCE(old_child.item,'{}'::jsonb) || wanted_child.item || jsonb_build_object('${link}',
        CASE WHEN ${sameLink} THEN (old_child.item->'${link}') || (wanted_child.item->'${link}') ELSE wanted_child.item->'${link}' END)
        ORDER BY wanted_child.ord),'[]'::jsonb)
       FROM jsonb_array_elements(wanted.item->'${child}') WITH ORDINALITY wanted_child(item,ord)
       LEFT JOIN LATERAL (SELECT item FROM jsonb_array_elements(COALESCE(previous.item->'${child}','[]'::jsonb)) old(item)
         WHERE old.item->'name'=wanted_child.item->'name') old_child ON true)) ORDER BY wanted.ord),'[]'::jsonb) AS items
    FROM source CROSS JOIN LATERAL jsonb_array_elements($2::jsonb) WITH ORDINALITY wanted(item,ord)
    LEFT JOIN LATERAL (SELECT item FROM jsonb_array_elements(source.items) old(item)
      WHERE old.item->'entityId'=wanted.item->'entityId') previous ON true
  ), delta AS (
    SELECT jsonb_build_object('before',jsonb_build_object('${root}',source.items),'after',jsonb_build_object('${root}',candidate.items),
      '${root}',jsonb_build_object(
        'added',(SELECT COALESCE(jsonb_agg(item.value ORDER BY entry.ord),'[]'::jsonb)
          FROM jsonb_array_elements(($3::jsonb)#>'{${root},added}') WITH ORDINALITY entry(value,ord)
          JOIN LATERAL jsonb_array_elements(candidate.items) item(value) ON item.value->'entityId'=entry.value->'entityId'),
        'removed',(SELECT COALESCE(jsonb_agg(item.value ORDER BY entry.ord),'[]'::jsonb)
          FROM jsonb_array_elements(($3::jsonb)#>'{${root},removed}') WITH ORDINALITY entry(value,ord)
          JOIN LATERAL jsonb_array_elements(source.items) item(value) ON item.value->'entityId'=entry.value->'entityId'),
        'changed',(SELECT COALESCE(jsonb_agg(entry.value || jsonb_build_object('before',old.item,'after',next_item.item,
          '${child}',jsonb_build_object(
            'added',${nestedSnapshots('added', `next_item.item->'${child}'`)},
            'removed',${nestedSnapshots('removed', `old.item->'${child}'`)},
            'changed',(SELECT COALESCE(jsonb_agg(part.value || jsonb_build_object('before',old_child.value,'after',next_child.value) ORDER BY part.ord),'[]'::jsonb)
              FROM jsonb_array_elements(entry.value#>'{${child},changed}') WITH ORDINALITY part(value,ord)
              JOIN LATERAL jsonb_array_elements(old.item->'${child}') old_child(value) ON old_child.value->'name'=part.value#>'{before,name}'
              JOIN LATERAL jsonb_array_elements(next_item.item->'${child}') next_child(value) ON next_child.value->'name'=part.value#>'{after,name}')))
          ORDER BY entry.ord),'[]'::jsonb)
          FROM jsonb_array_elements(($3::jsonb)#>'{${root},changed}') WITH ORDINALITY entry(value,ord)
          JOIN LATERAL jsonb_array_elements(source.items) old(item) ON old.item->'entityId'=entry.value#>'{before,entityId}'
          JOIN LATERAL jsonb_array_elements(candidate.items) next_item(item) ON next_item.item->'entityId'=entry.value#>'{after,entityId}')
      )) AS value FROM source CROSS JOIN candidate
  ) SELECT candidate.items,candidate.items::text AS items_text,delta.value AS delta,delta.value::text AS delta_text
    FROM candidate CROSS JOIN delta`;
}

export async function projectSchemaCommit(client: PoolClient, kind: SchemaKind, expected: ReturnType<typeof revalidateSchemaProposal>) {
  const spec = schemaCommitSpec(kind), candidate = expected.candidate as unknown as Record<string, unknown[]>;
  const delta = (expected.diff as unknown as Record<string, unknown>)[spec.domain];
  const wanted = candidate[spec.root].map(item => kind === 'relational_schema' ? RelationalTableSchema.parse(item) : DocumentCollectionSchema.parse(item));
  const { rows: [row] } = await client.query(schemaProjectionSql(kind), [expected.evidence.recordText, JSON.stringify(wanted), JSON.stringify(delta)]);
  if (!row) throw new ChangeError('proposal_obsolete');
  try {
    row.items = schemaJsonEvidence(row.items_text, row.items);
    row.delta = schemaJsonEvidence(row.delta_text, row.delta);
    if (!isDeepStrictEqual({ [spec.root]: row.items }, candidate) || !isDeepStrictEqual(row.delta, delta)) throw new Error();
  } catch { throw new ChangeError('proposal_obsolete'); }
  return row as { items: unknown[]; items_text: string; delta: unknown; delta_text: string };
}
