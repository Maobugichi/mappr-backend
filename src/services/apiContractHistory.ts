import { isDeepStrictEqual } from 'node:util';
import { isUuid } from '../middleware/anonSession.js';
import { isRevision } from './revisionState.js';
import { validateApiContractDelta, type ApiContractDelta } from './changes/apiContract.js';
import type { ApiContractBaseArtifact } from './changes/artifacts.js';

export interface ApiContractHistoryEvent {
  revision: number; proposalId: string; baseArtifact: ApiContractBaseArtifact; diff: ApiContractDelta;
}
interface HistoryRow { map_id?: string; version: number; data: any; proposal_id?: string | null; change_metadata?: Record<string, any> | null }
// Recorded edit events, not a reconstructed net artifact state. Regeneration
// can replace an API projection without allocating a canonical revision.
export function apiContractHistoryEvents(mapId: string, from: number, to: number, rows: HistoryRow[]): ApiContractHistoryEvent[] {
  const result: ApiContractHistoryEvent[] = [];
  for (const row of rows) {
    if (row.version <= from || row.version > to || !row.change_metadata || !Object.hasOwn(row.change_metadata, 'apiContractEvent')) continue;
    const metadata = row.change_metadata, event = metadata.apiContractEvent;
    const base = event?.baseArtifact, publication = event?.publication;
    if (row.map_id?.toLowerCase() !== mapId.toLowerCase() || !isRevision(row.version)
      || !event || event.revision !== row.version || metadata.kind !== 'proposal' || metadata.baseRevision !== row.version - 1
      || !isUuid(event.proposalId) || event.proposalId !== row.proposal_id
      || base?.artifactType !== 'api_contract' || !isRevision(base.version) || base.version >= row.version
      || !isRevision(base.sourceRevision) || base.sourceRevision >= row.version || !isUuid(base.generationId)
      || !isUuid(publication?.generationId) || publication.generationId === base.generationId
      || publication.parentGenerationId !== base.generationId || publication.version !== row.version || publication.sourceRevision !== row.version) {
      throw new Error('Stored API edit history is invalid');
    }
    const diff = validateApiContractDelta(row.data, event.diff?.before, event.diff);
    if (!isDeepStrictEqual(diff, event.diff) || !isDeepStrictEqual(event.diff, metadata.diff?.apiContract)) throw new Error('Stored API edit history is inconsistent');
    result.push({ revision: row.version, proposalId: event.proposalId, baseArtifact: structuredClone(base), diff: structuredClone(event.diff) });
  }
  return result.sort((a, b) => a.revision - b.revision);
}
