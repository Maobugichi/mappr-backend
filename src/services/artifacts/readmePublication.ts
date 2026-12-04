import type { PoolClient } from 'pg';
import { ArtifactError, storedArtifacts, freshness } from './provenance.js';
import { ARTIFACT_POLICY, digest, generatorVersion, inputFingerprint } from './registry.js';
import { exactReadmeRecord, savedReadmePayload } from './readmeEvidence.js';
import { parseSchemaJson, schemaJsonEqual } from '../schemaJson.js';

// Transaction participant only: the caller holds map/proposal/README locks and
// has inserted R+1. This stages a publication, NOT selection authority. The caller
// must persist the receipt/proposal and validate the complete R3 evidence before
// COMMIT. Calling the committed resolver halfway through staging is unsafe.
export async function stageReadmePublication(client: PoolClient, source: {
  mapId: string; revision: number; generationId: string; parentId: string;
  recordText: string; candidateText: string; canonicalText: string;
}) {
  const inserted = await client.query(`/* readme:review-insert */ INSERT INTO public.readmes
    (map_id,version,overview,getting_started,created_at,updated_at)
    SELECT $1,$2,($3::jsonb)->>'overview',($3::jsonb)->'gettingStarted',
      (($4::jsonb)->>'created_at')::timestamptz,m.updated_at FROM public.maps m
    WHERE m.id=$1 AND m.current_revision=$2
    ON CONFLICT(map_id,version) DO NOTHING RETURNING id`,
  [source.mapId,source.revision,source.candidateText,source.recordText]);
  if (inserted.rowCount !== 1) throw new ArtifactError(409,'artifact_publication_conflict');
  const row = (await storedArtifacts(client,source.mapId,'readme')).find(item => item.record.id === inserted.rows[0].id);
  if (!row || !schemaJsonEqual(savedReadmePayload(exactReadmeRecord(row)),parseSchemaJson(source.candidateText))) throw new ArtifactError(503,'artifact_safety_not_ready');
  const fingerprint = inputFingerprint('readme',source.canonicalText);
  const saved = await client.query(`/* artifacts:save:readme */ INSERT INTO public.artifact_generations
    (id,map_id,artifact_type,storage_key,origin,source_revision,input_fingerprint,generator_version,dependency_policy,
     payload_fingerprint,payload,parent_id)
    SELECT $1,a.map_id,$2,$3,$4,$5,$6,$7,$8,$9,to_jsonb(a)-'generation_id',$10
    FROM public.readmes a WHERE a.id=$11`,
  [source.generationId,'readme',String(source.revision),'review_edit',source.revision,fingerprint,
    generatorVersion('readme'),ARTIFACT_POLICY,digest(row.payload_text),source.parentId,row.record.id]);
  if (saved.rowCount !== 1) throw new ArtifactError(503,'artifact_safety_not_ready');
  const attached = await client.query('/* artifacts:attach:readme */ UPDATE public.readmes SET generation_id=$2 WHERE id=$1',
    [row.record.id,source.generationId]);
  if (attached.rowCount !== 1) throw new ArtifactError(503,'artifact_safety_not_ready');
  const staged = (await storedArtifacts(client,source.mapId,'readme')).find(item => item.record.id === row.record.id);
  const metadata = freshness('readme',staged,fingerprint,source.revision);
  if (!staged || staged.generation_id !== source.generationId || staged.provenance?.parent_id !== source.parentId
    || staged.provenance?.origin !== 'review_edit' || staged.payload_text !== row.payload_text
    || metadata.status !== 'fresh' || metadata.sourceRevision !== source.revision) throw new ArtifactError(503,'artifact_safety_not_ready');
  return {row:staged,metadata};
}
