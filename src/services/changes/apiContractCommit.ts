import type { PoolClient } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import type { MapprSystem } from '../../schema/mapprSystem.js';
import { ApiEndpointSchema } from '../../schema/apiContract.js';
import { PreviewRequestSchema } from '../../schema/changeProposal.js';
import { digest } from '../artifacts/registry.js';
import { artifactIdentityToken } from '../artifacts/provenance.js';
import { apiContractCandidate, validateApiContractDiff } from './apiContract.js';
import type { ApiContractPreviewEvidence } from './artifacts.js';
import { ChangeError } from './errors.js';

export function revalidateApiContractProposal(system: MapprSystem, canonicalText: string, proposal: {
  request_payload: Record<string, any>; request_digest: string; candidate_fingerprint: string | null; preview_response: Record<string, any>;
}) {
  try {
    const { _apiContract: evidence, ...request } = proposal.request_payload;
    const normalized = PreviewRequestSchema.parse(request);
    const saved = proposal.preview_response;
    if (!evidence || evidence.evidenceVersion !== 1 || evidence.canonicalText !== canonicalText
      || digest(JSON.stringify(normalized)) !== proposal.request_digest
      || !isDeepStrictEqual(evidence.baseArtifact, saved.baseArtifact)) throw new Error();
    const record = JSON.parse(evidence.recordText);
    if (artifactIdentityToken({ record, payload_text: evidence.recordText, generation_id: evidence.baseArtifact.generationId, provenance: evidence.provenance }) !== evidence.headToken
      || !isDeepStrictEqual({ endpoints: record.endpoints }, evidence.payload)) throw new Error();
    // Reconstruct from the exact source text, not JSONB-reordered object keys.
    const expected = apiContractCandidate(system, { endpoints: record.endpoints }, { operations: saved.operations });
    validateApiContractDiff(system, evidence.payload, saved.diff);
    if (!isDeepStrictEqual(expected.operations, saved.operations) || !isDeepStrictEqual(expected.diff, saved.diff)
      || expected.summary !== saved.summary || !isDeepStrictEqual(saved.affectedSections, ['apiContract'])
      || digest(JSON.stringify(expected.candidate)) !== proposal.candidate_fingerprint) throw new Error();
    return { ...expected, evidence: evidence as ApiContractPreviewEvidence };
  } catch { throw new ChangeError('proposal_obsolete'); }
}

// Known editable values are bound separately from exact captured JSONB. Merge
// extensions by endpoint ID, field name and error status; never serialize raw
// extensions through JavaScript on publication/history/receipt persistence.
const mergedCollections = ['queryParams','bodyFields','responseFields','errors'].map(collection => {
  const key = collection === 'errors' ? 'status' : 'name';
  return `'${collection}',(SELECT COALESCE(jsonb_agg(COALESCE((SELECT old.item
    FROM jsonb_array_elements(COALESCE(previous.endpoint->'${collection}','[]'::jsonb)) old(item)
    WHERE old.item->'${key}'=wanted_item.item->'${key}'),'{}'::jsonb) || wanted_item.item ORDER BY wanted_item.ord),'[]'::jsonb)
    FROM jsonb_array_elements(wanted.endpoint->'${collection}') WITH ORDINALITY wanted_item(item,ord))`;
}).join(',');
export const API_CONTRACT_PROJECTION_SQL = `/* changes:project-api */ WITH source AS (
  SELECT ($1::jsonb)->'endpoints' AS endpoints
), candidate AS (
  SELECT COALESCE(jsonb_agg(COALESCE(previous.endpoint,'{}'::jsonb) || wanted.endpoint
    || jsonb_build_object(${mergedCollections}) ORDER BY wanted.ord),'[]'::jsonb) AS endpoints
  FROM source CROSS JOIN LATERAL jsonb_array_elements($2::jsonb) WITH ORDINALITY wanted(endpoint,ord)
  LEFT JOIN LATERAL (SELECT old.endpoint FROM jsonb_array_elements(source.endpoints) old(endpoint)
    WHERE old.endpoint->'id'=wanted.endpoint->'id') previous ON true
), delta AS (
  SELECT jsonb_build_object('before',jsonb_build_object('endpoints',source.endpoints),
    'after',jsonb_build_object('endpoints',candidate.endpoints),'endpoints',jsonb_build_object(
      'added',(SELECT COALESCE(jsonb_agg(item.endpoint ORDER BY entry.ord),'[]'::jsonb)
        FROM jsonb_array_elements(($3::jsonb)#>'{endpoints,added}') WITH ORDINALITY entry(value,ord)
        JOIN LATERAL jsonb_array_elements(candidate.endpoints) item(endpoint) ON item.endpoint->'id'=entry.value->'id'),
      'removed',(SELECT COALESCE(jsonb_agg(item.endpoint ORDER BY entry.ord),'[]'::jsonb)
        FROM jsonb_array_elements(($3::jsonb)#>'{endpoints,removed}') WITH ORDINALITY entry(value,ord)
        JOIN LATERAL jsonb_array_elements(source.endpoints) item(endpoint) ON item.endpoint->'id'=entry.value->'id'),
      'changed',(SELECT COALESCE(jsonb_agg(entry.value || jsonb_build_object('before',old.endpoint,'after',next_item.endpoint) ORDER BY entry.ord),'[]'::jsonb)
        FROM jsonb_array_elements(($3::jsonb)#>'{endpoints,changed}') WITH ORDINALITY entry(value,ord)
        JOIN LATERAL jsonb_array_elements(source.endpoints) old(endpoint) ON old.endpoint->'id'=entry.value#>'{before,id}'
        JOIN LATERAL jsonb_array_elements(candidate.endpoints) next_item(endpoint) ON next_item.endpoint->'id'=entry.value#>'{after,id}')
    )) AS value FROM source CROSS JOIN candidate
) SELECT candidate.endpoints,candidate.endpoints::text AS endpoints_text,delta.value AS delta,
  delta.value::text AS delta_text FROM candidate CROSS JOIN delta`;

export async function projectApiContractCommit(client: PoolClient, expected: ReturnType<typeof revalidateApiContractProposal>) {
  const { rows: [row] } = await client.query(API_CONTRACT_PROJECTION_SQL, [expected.evidence.recordText,
    JSON.stringify(expected.candidate.endpoints.map(item => ApiEndpointSchema.parse(item))), JSON.stringify(expected.diff.apiContract)]);
  if (!row || !isDeepStrictEqual({ endpoints: row.endpoints }, expected.candidate)
    || !isDeepStrictEqual(row.delta, expected.diff.apiContract)) throw new ChangeError('proposal_obsolete');
  return row as { endpoints: unknown[]; endpoints_text: string; delta: typeof expected.diff.apiContract; delta_text: string };
}
