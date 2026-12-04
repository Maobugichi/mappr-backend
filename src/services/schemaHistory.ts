import { isDeepStrictEqual } from 'node:util';
import { isUuid } from '../middleware/anonSession.js';
import { isRevision } from './revisionState.js';
import {
  relationalSchemaCandidate, documentSchemaCandidate,
  validateRelationalSchemaDiff, validateDocumentSchemaDiff,
  type RelationalSchemaDelta, type DocumentSchemaDelta,
} from './changes/dbSchema.js';
import type { SchemaPreviewEvidence } from './changes/artifacts.js';

interface HistoryRow {
  map_id?: string; version: number; data: any; proposal_id?: string | null;
  change_metadata?: Record<string, any> | null; change_metadata_text?: string;
}
export interface SchemaHistoryEvent<D> {
  revision: number; proposalId: string; baseArtifact: SchemaPreviewEvidence['baseArtifact']; diff: D;
}
const eventKeys = ['apiContractEvent', 'relationalSchemaEvent', 'documentSchemaEvent'];
const invalid = (): never => { throw new Error('Stored artifact edit history is invalid'); };
const exactKeys = (value: any, keys: string[]) => value && typeof value === 'object' && !Array.isArray(value)
  && isDeepStrictEqual(Object.keys(value).sort(), [...keys].sort());

// PostgreSQL's JSONB text is evidence from the SAME SELECT as the decoded row.
// Retain numeric tokens that JSON.parse would round when sending raw extensions.
// No current artifacts/proposals are consulted and no history is rewritten.
function recordedMetadata(row: HistoryRow, tokenEvidence = false) {
  if (row.change_metadata_text === undefined) return structuredClone(row.change_metadata);
  if (!isDeepStrictEqual(JSON.parse(row.change_metadata_text), row.change_metadata)) invalid();
  return JSON.parse(row.change_metadata_text, (_key, value, context?: { source?: string }) => {
    if (typeof value !== 'number' || !context?.source || JSON.stringify(value) === context.source) return value;
    if (tokenEvidence) return { jsonNumberToken: context.source };
    return (JSON as typeof JSON & { rawJSON(source: string): unknown }).rawJSON(context.source);
  });
}

// One immutable artifact edit per revision. The public projection deliberately
// excludes actor/operations/policy/publication/private proposal evidence.
export function schemaHistoryEvents(mapId: string, from: number, to: number, rows: HistoryRow[]) {
  const relationalSchemaEvents: SchemaHistoryEvent<RelationalSchemaDelta>[] = [];
  const documentSchemaEvents: SchemaHistoryEvent<DocumentSchemaDelta>[] = [];
  const revisions = new Set<number>(), proposals = new Set<string>();
  for (const row of rows) {
    if (row.version <= from || row.version > to || !row.change_metadata) continue;
    const metadata = row.change_metadata, keys = eventKeys.filter(key => Object.hasOwn(metadata, key));
    if (!keys.length) {
      if (metadata.diff && ['relationalSchema','documentSchema'].some(domain => Object.hasOwn(metadata.diff, domain))) invalid();
      continue;
    }
    if (keys.length !== 1 || revisions.has(row.version)) invalid();
    revisions.add(row.version);
    const key = keys[0]!, event = metadata[key];
    if (!event || proposals.has(event.proposalId)) invalid();
    proposals.add(event.proposalId);
    // S4K keeps its own validator and unchanged public shape.
    if (key === 'apiContractEvent') continue;
    const sql = key === 'relationalSchemaEvent', kind = sql ? 'relational_schema' : 'document_schema';
    const domain = sql ? 'relationalSchema' : 'documentSchema';
    const base = event.baseArtifact, publication = event.publication;
    if (row.map_id?.toLowerCase() !== mapId.toLowerCase() || !isRevision(row.version)
      || !exactKeys(event, ['revision','proposalId','baseArtifact','diff','publication'])
      || event.revision !== row.version || metadata.kind !== 'proposal' || metadata.baseRevision !== row.version - 1
      || !isUuid(event.proposalId) || event.proposalId !== row.proposal_id
      || !exactKeys(base, ['artifactType','version','generationId','sourceRevision'])
      || base.artifactType !== kind || !isRevision(base.version) || base.version >= row.version
      || !isRevision(base.sourceRevision) || base.sourceRevision >= row.version || !isUuid(base.generationId)
      || !exactKeys(publication, ['generationId','parentGenerationId','version','sourceRevision'])
      || !isUuid(publication.generationId) || publication.generationId === base.generationId
      || publication.parentGenerationId !== base.generationId || publication.version !== row.version || publication.sourceRevision !== row.version) invalid();
    try {
      const validate = sql ? validateRelationalSchemaDiff : validateDocumentSchemaDiff;
      const candidate = sql ? relationalSchemaCandidate : documentSchemaCandidate;
      const verified = validate(row.data, event.diff?.before, metadata.diff);
      const rebuilt = candidate(row.data, event.diff.before, { operations: metadata.operations });
      if (!isDeepStrictEqual(event.diff, metadata.diff?.[domain])
        || !isDeepStrictEqual(verified, metadata.diff) || !isDeepStrictEqual(rebuilt.diff, metadata.diff)) invalid();
      const recorded = recordedMetadata(row);
      // Compare raw-token evidence too: decoded large numbers alone are not an
      // adequate equality check between the event and its audit delta.
      if (!isDeepStrictEqual(recorded[key].diff, recorded.diff[domain])) invalid();
      if (row.change_metadata_text !== undefined) {
        // A second pure R7 pass retains rounded numeric tokens as ordinary JSON
        // evidence. This catches hidden extension changes that two decoded
        // JavaScript numbers could otherwise make appear equal.
        const tokens = recordedMetadata(row, true);
        validate(row.data, tokens[key].diff.before, tokens.diff);
        if (!isDeepStrictEqual(candidate(row.data, tokens[key].diff.before, { operations: tokens.operations }).diff, tokens.diff)) invalid();
      }
      const result = { revision: row.version, proposalId: event.proposalId,
        baseArtifact: structuredClone(base), diff: recorded[key].diff };
      if (sql) relationalSchemaEvents.push(result);
      else documentSchemaEvents.push(result);
    } catch { invalid(); }
  }
  relationalSchemaEvents.sort((a, b) => a.revision - b.revision);
  documentSchemaEvents.sort((a, b) => a.revision - b.revision);
  return { relationalSchemaEvents, documentSchemaEvents };
}
