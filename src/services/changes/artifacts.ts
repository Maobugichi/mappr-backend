import type { PoolClient } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import { artifactInventory, resolveArtifact, artifactIdentityToken, lockArtifactRows } from '../artifacts/provenance.js';
import { ARTIFACTS, artifactTypes, type ArtifactType } from '../artifacts/registry.js';
import type { MapprSystem } from '../../schema/mapprSystem.js';
import { isUuid } from '../../middleware/anonSession.js';
import { isRevision } from '../revisionState.js';
import { ChangeError } from './errors.js';
import { exactSchemaRecord } from '../schemaJson.js';
import { validateApiContractEditingBase, type ApiContractPayload } from './apiContract.js';
import { validateRelationalSchemaEditingBase, validateDocumentSchemaEditingBase,
  type RelationalSchemaPayload, type DocumentSchemaPayload } from './dbSchema.js';

export const ARTIFACT_TABLES = Object.fromEntries(artifactTypes.map(kind => [kind, ARTIFACTS[kind].table])) as Record<ArtifactType, string>;
export { changeWarnings } from './warnings.js';
// S4 callers already hold the parent map lock. All S5 publishers use that lock,
// so this inventory cannot race a participating publisher. It never writes metadata.
export async function conservativeArtifacts(client: Pick<PoolClient, 'query'>, mapId: string, candidateText?: string, revision?: number) {
  return artifactInventory(client, mapId, candidateText, revision);
}

export interface ApiContractBaseArtifact {
  artifactType: 'api_contract'; version: number; generationId: string; sourceRevision: number;
}
// Private evidence in request_payload._apiContract, never a request/response field.
// Exact PostgreSQL text retains raw JSONB extensions/numbers for a later commit.
export interface ApiContractPreviewEvidence {
  evidenceVersion: 1; canonicalText: string; recordText: string; headToken: string;
  baseArtifact: ApiContractBaseArtifact; payload: ApiContractPayload; provenance: Record<string, unknown>;
}
export type PreviewArtifactType = 'api_contract' | 'relational_schema' | 'document_schema';
export interface SchemaPreviewEvidence extends Omit<ApiContractPreviewEvidence, 'baseArtifact' | 'payload'> {
  baseArtifact: { artifactType: 'relational_schema' | 'document_schema'; version: number; generationId: string; sourceRevision: number };
  payload: RelationalSchemaPayload | DocumentSchemaPayload;
}
export type ArtifactPreviewEvidence = ApiContractPreviewEvidence | SchemaPreviewEvidence;
// Caller holds the parent map lock. Use the SAME head selection/token as B1/S5.
export async function captureArtifactPreviewBase(client: PoolClient, mapId: string, kind: PreviewArtifactType,
  context: { system: MapprSystem; revision: number; canonicalText: string }, expected?: ArtifactPreviewEvidence): Promise<ArtifactPreviewEvidence> {
  await lockArtifactRows(client, mapId, kind);
  const { row, metadata } = await resolveArtifact(client, mapId, kind, context);
  const identity = artifactIdentityToken(row);
  if (expected && identity !== expected.headToken) throw new ChangeError('artifact_conflict');
  if (!row || !row.provenance || !isUuid(row.generation_id) || row.provenance.source_revision === null
    || row.provenance.id !== row.generation_id || row.provenance.map_id !== mapId || row.provenance.artifact_type !== kind) {
    throw new ChangeError('artifact_not_ready');
  }
  if (metadata.status !== 'fresh') throw new ChangeError('artifact_stale');
  if (!isRevision(row.record.version) || row.record.version > context.revision
    || !isRevision(metadata.sourceRevision) || metadata.sourceRevision > context.revision) throw new ChangeError('invalid_base_artifact');
  const baseArtifact = { artifactType: kind, version: row.record.version,
    generationId: row.generation_id!, sourceRevision: metadata.sourceRevision };
  if (expected && !isDeepStrictEqual(expected.baseArtifact, baseArtifact)) throw new ChangeError('artifact_conflict');
  const record = kind === 'api_contract' ? row.record : exactSchemaRecord(row);
  const payload = kind === 'api_contract' ? validateApiContractEditingBase(context.system, { endpoints: record.endpoints })
    : kind === 'relational_schema' ? validateRelationalSchemaEditingBase(context.system, { tables: record.tables })
    : validateDocumentSchemaEditingBase(context.system, { collections: record.collections });
  return { evidenceVersion: 1, canonicalText: context.canonicalText, recordText: row.payload_text, headToken: identity!,
    baseArtifact,
    payload, provenance: structuredClone(row.provenance) } as ArtifactPreviewEvidence;
}
// Existing S4K commit callers retain their exact typed capture/recheck entrypoint.
export async function captureApiContractPreviewBase(client: PoolClient, mapId: string,
  context: { system: MapprSystem; revision: number; canonicalText: string }, expected?: ApiContractPreviewEvidence): Promise<ApiContractPreviewEvidence> {
  return await captureArtifactPreviewBase(client, mapId, 'api_contract', context, expected) as ApiContractPreviewEvidence;
}
