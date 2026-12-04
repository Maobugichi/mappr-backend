import { Router } from 'express';
import { z } from 'zod';
import { artifactReadTransaction } from '../services/artifacts/provenance.js';
import { readReadmeEvents } from '../services/readmeHistoryEvidence.js';
import { computeSystemDiff } from '../services/diff.js';
import { MapprSystemSchema } from '../schema/mapprSystem.js';
import { apiContractHistoryEvents } from '../services/apiContractHistory.js';
import { schemaHistoryEvents } from '../services/schemaHistory.js';

const router = Router();

const diffQuerySchema = z.object({
  from: z.coerce.number().int().positive(),
  to: z.coerce.number().int().positive(),
});

// GET /maps/:id/diff?from=1&to=3 — deterministic diff between two stored
// versions. No AI call here at all: both snapshots already exist in
// map_versions (written by /maps/:id/iterate), so this is pure
// comparison, same as the rest of the deterministic-where-possible code
// in this codebase (layout, markdown export, etc.).
router.get('/maps/:id/diff', async (req, res) => {
  res.set('Cache-Control','no-store');res.vary('Cookie');
  const { id } = req.params;

  const parsedQuery = diffQuerySchema.safeParse(req.query);
  if (!parsedQuery.success) {
    return res.status(400).json({ error: 'invalid_request', details: parsedQuery.error.flatten() });
  }
  const { from, to } = parsedQuery.data;

  if (from === to) {
    return res.status(400).json({ error: 'invalid_request', message: '"from" and "to" must differ' });
  }

  try {
    const result = await artifactReadTransaction(async client => {
    const owner = req.hasEstablishedAnonSession && (await client.query('/* history:diff-owner */ SELECT id FROM public.maps WHERE id=$1 AND anon_id=$2',[id,req.anonId.toLowerCase()])).rowCount === 1;
    // Only public event evidence reaches the established public validators. Raw
    // README-only metadata is never selected, even for owner requests: private
    // events use their separately authorized, exact linked-evidence reader.
    const { rows } = await client.query(
      `/* history:diff */ SELECT v.map_id,v.version,v.data,v.proposal_id,visible.metadata AS change_metadata,visible.metadata::text AS change_metadata_text
       FROM public.map_versions v CROSS JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(v.change_metadata->'operations')='array'
         THEN (v.change_metadata-'operations') || jsonb_build_object('operations',
           (SELECT COALESCE(jsonb_agg(item.value ORDER BY item.ord),'[]'::jsonb)
            FROM jsonb_array_elements(v.change_metadata->'operations') WITH ORDINALITY item(value,ord)
            WHERE NOT COALESCE(item.value->>'op'='reaffirm_source' OR item.value->>'path'='readme'
              OR left(item.value->>'path',7)='readme.',false))) ELSE v.change_metadata END AS metadata) public_scope
       CROSS JOIN LATERAL (SELECT CASE WHEN
         v.change_metadata ?| ARRAY['apiContractEvent','relationalSchemaEvent','documentSchemaEvent']
         OR (v.change_metadata->'diff') ?| ARRAY['relationalSchema','documentSchema']
         THEN (public_scope.metadata-'readmeEvent') || jsonb_build_object('diff',(public_scope.metadata->'diff')-'readme') ELSE NULL END AS metadata) visible
       WHERE v.map_id = $1 AND (v.version IN ($2,$3) OR (v.version>$2 AND v.version<=$3
         AND (v.change_metadata ?| ARRAY['apiContractEvent','relationalSchemaEvent','documentSchemaEvent']
           OR (v.change_metadata->'diff') ?| ARRAY['relationalSchema','documentSchema']))) ORDER BY v.version ASC`,
      [id, from, to]
    );

    const fromRow = rows.find((r) => r.version === from);
    const toRow = rows.find((r) => r.version === to);

    if (!fromRow || !toRow) {
      return {status:404,body:{
        error: 'not_found',
        message: `One or both versions don't exist for this map (found ${[fromRow,toRow].filter(Boolean).length}/2).`,
      }};
    }

    const fromParse = MapprSystemSchema.safeParse(fromRow.data);
    const toParse = MapprSystemSchema.safeParse(toRow.data);
    if (!fromParse.success || !toParse.success) {
      console.error('Stored version failed MapprSystem validation');
      return {status:500,body:{ error: 'internal_error' }};
    }

    const canonicalDiff = computeSystemDiff(fromParse.data, toParse.data);
    const events = apiContractHistoryEvents(String(id), from, to, rows);
    const { relationalSchemaEvents, documentSchemaEvents } = schemaHistoryEvents(String(id), from, to, rows);
    const readmeEvents = owner && from < to ? await readReadmeEvents(client,String(id).toLowerCase(),from,to) : [];
    const hasEvents = events.length + relationalSchemaEvents.length + documentSchemaEvents.length + readmeEvents.length > 0;
    const diff = hasEvents ? { ...canonicalDiff, hasChanges: true,
      ...(to === from + 1 && events.length ? { apiContract: events[0]!.diff } : {}),
      ...(to === from + 1 && relationalSchemaEvents.length ? { relationalSchema: relationalSchemaEvents[0]!.diff } : {}),
      ...(to === from + 1 && documentSchemaEvents.length ? { documentSchema: documentSchemaEvents[0]!.diff } : {}),
      ...(to === from + 1 && readmeEvents.length ? { readme: readmeEvents[0]!.diff } : {}) } : canonicalDiff;

    return {status:200,body:{ mapId: id, from, to, diff, ...(events.length ? { apiContractEvents: events } : {}),
      ...(relationalSchemaEvents.length ? { relationalSchemaEvents } : {}),
      ...(documentSchemaEvents.length ? { documentSchemaEvents } : {}),...(readmeEvents.length ? {readmeEvents} : {}) }};
    });
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Stored map history could not be compared');
    return res.status(500).json({ error: 'internal_error' });
  }
});

export default router;
