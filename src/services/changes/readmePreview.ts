import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { MapprSystem } from '../../schema/mapprSystem.js';
import { isUuid } from '../../middleware/anonSession.js';
import { MAX_REVISION } from '../revisionState.js';
import { ArtifactError, artifactIdentityToken, lockArtifactRows, readmeProtection, resolveArtifact, storedArtifacts } from '../artifacts/provenance.js';
import { ARTIFACT_POLICY, artifactTypes, digest, generatorVersion, inputFingerprint } from '../artifacts/registry.js';
import { cloneSchemaJson, parseSchemaJson, schemaJsonEvidence, schemaJsonEqual } from '../schemaJson.js';
import { conservativeArtifacts } from './artifacts.js';
import { ChangeError, safeChangeError, type ChangeErrorCode } from './errors.js';
import type { PreviewAdmission } from './admission.js';
import { buildReadmeContentChange, buildReadmeReaffirmationChange, validateReadmeEditingBase, type ReadmeEditingEvidence, type ReadmePayload } from './readme.js';
import { README_PREVIEW_POLICY, README_REAFFIRM_PROCESSOR, parseReadmePreviewRequest, readmeIntent,
  readmeProcessor, readmeProviderPayload, readmeSummary, readmeWarnings, type ReadmePreviewRequest } from './readmePreviewPolicy.js';

type Row = Record<string, any>;
type Outcome = { response: Row; replayed: boolean } | { error: ChangeError };
const unwrap = (outcome: Outcome) => { if ('error' in outcome) throw outcome.error; return outcome; };
export interface ReadmePreviewEvidence extends ReadmeEditingEvidence {
  evidenceVersion: 1; canonicalText: string; recordText: string; headToken: string; slotToken: string | null;
  protection: { required: boolean; firstReviewedRevision: number | null; reviewHeadGenerationId: string | null };
  protectionToken: string; currentFingerprint: string; currentGenerator: string; currentPolicy: string;
  staleReason: 'source_changed' | 'generator_changed' | null;
}
// Scoped participant in ChangeEngine. Shared transaction/owner/proposal/failure
// and AI admission infrastructure remains authoritative; no parallel endpoint.
export interface ReadmePreviewHost {
  transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T>;
  lockMap(client: PoolClient, mapId: string, actorId: string): Promise<{ canonical_text: string }>;
  coherent(client: PoolClient, mapId: string): Promise<{ data: MapprSystem; current_revision: number }>;
  now(client: PoolClient): Promise<Date>;
  proposal(client: PoolClient, mapId: string, actorId: string, proposalId: string): Promise<Row>;
  fail(client: PoolClient, proposal: any, code: ChangeErrorCode, details?: Row, state?: string): Promise<Outcome>;
  admission: PreviewAdmission; ttlSeconds(): number; timeoutMs: number;
  generate(base: MapprSystem, instruction: string, signal: AbortSignal, context: any, artifact?: any): Promise<unknown>;
}
export const readmeProposalTextColumns = 'request_payload::text AS request_payload_text,preview_response::text AS preview_response_text,apply_receipt::text AS apply_receipt_text';
export function hydrateReadmeProposal(row: Row) {
  try {
    const result = { ...row };
    for (const key of ['request_payload','preview_response','apply_receipt']) if (row[key] != null) result[key] = schemaJsonEvidence(row[key + '_text'], row[key]);
    return result;
  } catch { throw new ChangeError('proposal_obsolete'); }
}
export async function captureReadmePreviewBase(client: PoolClient, mapId: string,
  context: { system: MapprSystem; revision: number; canonicalText: string }, expected?: ReadmePreviewEvidence): Promise<ReadmePreviewEvidence> {
  try {
    await lockArtifactRows(client, mapId, 'readme');
    const rows = await storedArtifacts(client, mapId, 'readme');
    const protection = await readmeProtection(client, mapId, context.revision, rows);
    const { row, metadata } = await resolveArtifact(client, mapId, 'readme', context);
    if (expected && artifactIdentityToken(row) !== expected.headToken) throw new ChangeError('artifact_conflict');
    if (!row?.provenance || !row.generation_id || row.provenance.source_revision === null) throw new ChangeError('artifact_not_ready');
    if (!['fresh','stale'].includes(metadata.status) || (metadata.status === 'stale' && !['source_changed','generator_changed'].includes(metadata.reason))) throw new ChangeError('invalid_base_artifact');
    const { rows: [source] } = await client.query('/* readme:preview-source */ SELECT data::text AS source_text FROM public.map_versions WHERE map_id=$1 AND version=$2', [mapId,row.provenance.source_revision]);
    const evidence: ReadmePreviewEvidence = { evidenceVersion: 1, canonicalText: context.canonicalText, recordText: row.payload_text,
      headToken: artifactIdentityToken(row)!, slotToken: artifactIdentityToken(rows.find(item => item.record.version === context.revision)),
      protection: protection.protection, protectionToken: protection.evidenceToken,
      currentFingerprint: inputFingerprint('readme',context.canonicalText), currentGenerator: generatorVersion('readme'), currentPolicy: ARTIFACT_POLICY,
      staleReason: metadata.status === 'stale' ? metadata.reason as 'source_changed' | 'generator_changed' : null,
      row, sourceText: source?.source_text, mapId, currentRevision: context.revision,
      baseArtifact: { artifactType: 'readme', version: row.record.version, generationId: row.generation_id, sourceRevision: row.provenance.source_revision } };
    validateReadmeEditingBase(evidence);
    if (expected && !schemaJsonEqual(evidence, expected)) throw new ChangeError('artifact_conflict');
    return cloneSchemaJson(evidence);
  } catch (error) {
    if (error instanceof ArtifactError) throw new ChangeError(error.status === 404 ? 'not_found' : 'temporarily_unavailable', {}, 'readme');
    throw error;
  }
}
function candidate(system: MapprSystem, evidence: ReadmePreviewEvidence, request: ReadmePreviewRequest, output?: unknown) {
  if (readmeIntent(request) === 'edit_content') return buildReadmeContentChange(system,evidence,request.context,output);
  if (!evidence.staleReason) throw new ChangeError('no_changes');
  return buildReadmeReaffirmationChange(system,evidence,request.context,[{ op:'reaffirm_source',path:'readme' }], {
    originalSourceRevision: evidence.baseArtifact.sourceRevision, originalSourceFingerprint: evidence.row.provenance!.input_fingerprint,
    originalGeneratorVersion: evidence.row.provenance!.generator_version, reviewedRevision: evidence.currentRevision,
    reviewedSourceFingerprint: evidence.currentFingerprint, reviewedGeneratorVersion: evidence.currentGenerator, staleReason: evidence.staleReason });
}
async function project(client: PoolClient, value: unknown) {
  const { rows: [row] } = await client.query('/* readme:preview-project */ SELECT $1::jsonb AS candidate,($1::jsonb)::text AS candidate_text', [JSON.stringify(value)]);
  if (typeof row?.candidate_text !== 'string' || !schemaJsonEqual(schemaJsonEvidence(row.candidate_text,row.candidate),value)) throw new ChangeError('proposal_obsolete');
  return row.candidate_text as string;
}
function validateBinding(p: Row, request: ReadmePreviewRequest) {
  const { _readmeArtifact: e, ...original } = p.request_payload;
  const normalized = parseReadmePreviewRequest(original);
  if (p.map_id !== e?.mapId || p.base_revision !== normalized.expectedBaseRevision || normalized.expectedBaseRevision !== e?.currentRevision
    || digest(JSON.stringify(normalized)) !== p.request_digest || !schemaJsonEqual(normalized,request)
    || !schemaJsonEqual(p.validation_policy,README_PREVIEW_POLICY) || p.generator_id !== readmeProcessor(normalized)
    || e?.evidenceVersion !== 1 || digest(e.canonicalText) !== p.base_fingerprint
    || e.currentFingerprint !== inputFingerprint('readme',e.canonicalText) || e.currentGenerator !== generatorVersion('readme') || e.currentPolicy !== ARTIFACT_POLICY
    || e.recordText !== e.row?.payload_text || e.headToken !== artifactIdentityToken(e.row)) throw new ChangeError('proposal_obsolete');
  const protectionKeys=['required','firstReviewedRevision','reviewHeadGenerationId'].sort();
  if(!schemaJsonEqual(Object.keys(e.protection??{}).sort(),protectionKeys)
    || (e.protection.required===false ? e.protection.firstReviewedRevision!==null||e.protection.reviewHeadGenerationId!==null
      : e.protection.required!==true||!Number.isInteger(e.protection.firstReviewedRevision)||e.protection.firstReviewedRevision<1
        ||e.protection.firstReviewedRevision>e.currentRevision||e.protection.reviewHeadGenerationId!==e.baseArtifact.generationId))throw new ChangeError('proposal_obsolete');
  const reason=e.row.provenance.generator_version!==e.currentGenerator||e.row.provenance.dependency_policy!==e.currentPolicy?'generator_changed'
    :e.row.provenance.input_fingerprint!==e.currentFingerprint?'source_changed':null;
  if(reason!==e.staleReason||!/^([a-f0-9]{64})$/.test(e.protectionToken)||!(e.slotToken===null||/^[a-f0-9]{64}$/.test(e.slotToken)))throw new ChangeError('proposal_obsolete');
  validateReadmeEditingBase(e); return e as ReadmePreviewEvidence;
}
async function replay(host: ReadmePreviewHost, client: PoolClient, p: Row, request: ReadmePreviewRequest): Promise<Outcome> {
  let evidence: ReadmePreviewEvidence;
  try { evidence = validateBinding(p,request); } catch { throw new ChangeError('proposal_obsolete'); }
  if (p.preview_response) {
    try {
      const saved = p.preview_response, expected = candidate(parseSchemaJson(evidence.canonicalText),evidence,request,{ operations:saved.operations });
      if(!schemaJsonEqual(Object.keys(saved).sort(),['contractVersion','mapId','proposalId','status','baseRevision','context','createdAt','expiresAt','summary','operations','diff','affectedSections','baseArtifact','protection','readmeIntent','warnings','artifactImpacts','artifactImpactsContext'].sort()))throw new Error();
      if(!Array.isArray(saved.artifactImpacts)||saved.artifactImpacts.length!==artifactTypes.length)throw new Error();
      saved.artifactImpacts.forEach((impact:Row,i:number)=>{
        if(!impact||!schemaJsonEqual(Object.keys(impact).sort(),['artifactType','action','reason'].sort())||impact.artifactType!==artifactTypes[i]
          ||!['not_generated','inputs_unchanged','source_changed','generator_changed','provenance_unknown','payload_changed'].includes(impact.reason)
          ||impact.action!==(impact.reason==='not_generated'?'none':impact.reason==='inputs_unchanged'?'retain':'invalidate'))throw new Error();
      });
      const projected = await project(client,expected.candidate);
      if (saved.contractVersion !== 1 || saved.status !== 'ready' || saved.mapId !== p.map_id || saved.proposalId !== p.id || saved.baseRevision !== p.base_revision
        || saved.readmeIntent !== readmeIntent(request) || saved.summary !== readmeSummary(request) || !schemaJsonEqual(saved.context,request.context)
        || !schemaJsonEqual(saved.operations,expected.operations) || !schemaJsonEqual(saved.diff,expected.diff) || !schemaJsonEqual(saved.affectedSections,['readme'])
        || !schemaJsonEqual(saved.baseArtifact,evidence.baseArtifact) || !schemaJsonEqual(saved.protection,evidence.protection)
        || !schemaJsonEqual(saved.warnings,readmeWarnings(request,evidence.staleReason !== null))
        || !schemaJsonEqual(saved.artifactImpactsContext,{asOfRevision:p.base_revision+1,semantics:'proposed_revision_snapshot'})
        || !Array.isArray(saved.artifactImpacts) || saved.createdAt !== p.ready_at?.toISOString() || saved.expiresAt !== p.expires_at?.toISOString()
        || p.expires_at.getTime()-p.ready_at.getTime() !== 900000 || digest(projected) !== p.candidate_fingerprint) throw new Error();
      return {response:saved,replayed:true};
    } catch { throw new ChangeError('proposal_obsolete'); }
  }
  if (readmeIntent(request) === 'reaffirm_source') throw new ChangeError('proposal_obsolete');
  if (p.terminal_error) return {error:new ChangeError(p.terminal_error.code,p.terminal_error.details,'readme')};
  if (p.state !== 'generating') return {error:new ChangeError('proposal_not_ready')};
  if (await host.now(client) >= p.lease_expires_at) return host.fail(client,p,'generation_timeout');
  return {error:new ChangeError('preview_in_progress')};
}
function response(p: Row, evidence: ReadmePreviewEvidence, request: ReadmePreviewRequest, change: ReturnType<typeof candidate>, at: Date, impacts: unknown[]) {
  return {contractVersion:1,mapId:p.map_id,proposalId:p.id,status:'ready',baseRevision:p.base_revision,context:request.context,
    createdAt:at.toISOString(),expiresAt:new Date(at.getTime()+900000).toISOString(),summary:readmeSummary(request),operations:change.operations,diff:change.diff,
    affectedSections:['readme'],baseArtifact:evidence.baseArtifact,protection:evidence.protection,readmeIntent:readmeIntent(request),
    warnings:readmeWarnings(request,evidence.staleReason !== null),artifactImpacts:impacts,
    artifactImpactsContext:{asOfRevision:p.base_revision+1,semantics:'proposed_revision_snapshot'}};
}
async function admitReaffirmation(client: PoolClient, actorId: string, mapId: string) {
  await client.query("/* readme:reaffirm-lock */ SELECT pg_advisory_xact_lock(hashtextextended('mappr:readme:reaffirmation:v1:'||$1::text,0))",[actorId]);
  const {rows:[count]} = await client.query(`/* readme:reaffirm-count */ WITH boundary AS MATERIALIZED (SELECT clock_timestamp() AS at)
    SELECT boundary.at AS now,boundary.at::text AS admitted_text,
      (SELECT count(*) FROM public.map_change_proposals WHERE actor_id=$1 AND generator_id=$3 AND admitted_at>boundary.at-interval '60 seconds' AND admitted_at<=boundary.at) AS actor_count,
      (SELECT count(*) FROM public.map_change_proposals WHERE actor_id=$1 AND map_id=$2 AND generator_id=$3 AND admitted_at>boundary.at-interval '60 seconds' AND admitted_at<=boundary.at) AS map_count FROM boundary`,[actorId,mapId,README_REAFFIRM_PROCESSOR]);
  if (!count || !(count.now instanceof Date) || !Number.isFinite(+count.now) || typeof count.admitted_text !== 'string'
    || !/^(0|[1-9][0-9]*)$/.test(String(count.map_count)) || !/^(0|[1-9][0-9]*)$/.test(String(count.actor_count))) throw new ChangeError('temporarily_unavailable');
  if (BigInt(count.map_count)>=5n || BigInt(count.actor_count)>=20n) throw new ChangeError('attempt_limit_exceeded',{},'readme_reaffirmation');
  return count as {now:Date;admitted_text:string};
}
export async function previewReadme(host: ReadmePreviewHost, mapId: string, actorId: string, key: string, input: unknown) {
  const request = parseReadmePreviewRequest(input);
  if (![mapId,actorId,key].every(isUuid)) throw new ChangeError('invalid_request');
  const deterministic = readmeIntent(request)==='reaffirm_source', requestDigest=digest(JSON.stringify(request));
  if (!deterministic) await host.admission.recover?.();
  const admitted = await host.transaction(async client => {
    const locked=await host.lockMap(client,mapId,actorId);
    const {rows:[raw]}=await client.query(`/* changes:key */ SELECT *,${readmeProposalTextColumns} FROM public.map_change_proposals WHERE actor_id=$1 AND map_id=$2 AND preview_key=$3 FOR UPDATE`,[actorId,mapId,key]);
    if(raw){if(raw.request_digest!==requestDigest)throw new ChangeError('idempotency_key_reused');return{outcome:await replay(host,client,hydrateReadmeProposal(raw),request)};}
    const current=await host.coherent(client,mapId);
    if(current.current_revision!==request.expectedBaseRevision)throw new ChangeError('revision_conflict',{expectedBaseRevision:request.expectedBaseRevision,currentRevision:current.current_revision});
    if(current.current_revision===MAX_REVISION)throw new ChangeError('revision_not_ready');
    if(host.ttlSeconds()!==900)throw new ChangeError('preview_policy_not_configured');
    const evidence=await captureReadmePreviewBase(client,mapId,{system:current.data,revision:current.current_revision,canonicalText:locked.canonical_text});
    const id=randomUUID();
    if(deterministic){
      const change=candidate(current.data,evidence,request),text=await project(client,change.candidate);
      const inventory=await conservativeArtifacts(client,mapId,locked.canonical_text,current.current_revision+1);
      const clock=await admitReaffirmation(client,actorId,mapId),p={id,map_id:mapId,base_revision:current.current_revision};
      const saved=response(p,evidence,request,change,clock.now,inventory.artifactImpacts);
      const inserted=await client.query(`/* readme:ready-insert */ INSERT INTO public.map_change_proposals
        (id,map_id,actor_id,preview_key,request_digest,request_payload,base_revision,base_fingerprint,state,admitted_at,lease_expires_at,
         ready_at,expires_at,validation_policy,generator_id,candidate_fingerprint,preview_response)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,'ready',$9::timestamptz,$9::timestamptz+interval '180 seconds',
         $9::timestamptz,$9::timestamptz+interval '900 seconds',$10,$11,$12,$13) RETURNING *,${readmeProposalTextColumns}`,
      [id,mapId,actorId,key,requestDigest,JSON.stringify({...request,_readmeArtifact:evidence}),current.current_revision,digest(locked.canonical_text),
        clock.admitted_text,JSON.stringify(README_PREVIEW_POLICY),readmeProcessor(request),digest(text),JSON.stringify(saved)]);
      if(inserted.rowCount!==1)throw new ChangeError('internal_error');
      const checked=await replay(host,client,hydrateReadmeProposal(inserted.rows[0]),request);
      if('error'in checked)throw checked.error;return{outcome:{...checked,replayed:false}};
    }
    host.admission.assertConfigured();const now=await host.now(client);
    const reserved=await client.query(`/* changes:reserve */ INSERT INTO public.map_change_proposals
      (id,map_id,actor_id,preview_key,request_digest,request_payload,base_revision,base_fingerprint,state,admitted_at,lease_expires_at,validation_policy,generator_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,'generating',$9,$10,$11,$12)`,[id,mapId,actorId,key,requestDigest,JSON.stringify({...request,_readmeArtifact:evidence}),
      current.current_revision,digest(locked.canonical_text),now,new Date(+now+180000),JSON.stringify(README_PREVIEW_POLICY),readmeProcessor(request)]);
    if(reserved.rowCount!==1)throw new ChangeError('internal_error');
    await host.admission.reserve(client,{proposalId:id,mapId,actorId,requestDigest,admittedAt:now,leaseExpiresAt:new Date(+now+180000)});
    return{id,base:current.data,evidence};
  });
  if('outcome'in admitted)return unwrap(admitted.outcome!);
  const id=admitted.id!,evidence=admitted.evidence!,controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,publishing=false;
  try{
    const output=await Promise.race([host.generate(parseSchemaJson(evidence.canonicalText),request.instruction,controller.signal,request.context,
      readmeProviderPayload(validateReadmeEditingBase(evidence).payload)),new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new ChangeError('generation_timeout'));},host.timeoutMs);})]);
    if(timer)clearTimeout(timer);
    const change=candidate(admitted.base!,evidence,request,output);publishing=true;
    const result=await host.transaction(async client=>{
      const locked=await host.lockMap(client,mapId,actorId),p=hydrateReadmeProposal(await host.proposal(client,mapId,actorId,id));
      if(p.state!=='generating')return replay(host,client,p,request);
      validateBinding(p,request);if(!schemaJsonEqual(p.request_payload._readmeArtifact,evidence))throw new ChangeError('proposal_obsolete');
      const now=await host.now(client);
      if(now>=p.lease_expires_at||+now-+p.admitted_at>=120000)return host.fail(client,p,'generation_timeout');
      const current=await host.coherent(client,mapId);
      if(current.current_revision!==p.base_revision)return host.fail(client,p,'revision_conflict',{expectedBaseRevision:p.base_revision,currentRevision:current.current_revision},'conflicted');
      if(locked.canonical_text!==evidence.canonicalText)return host.fail(client,p,'revision_not_ready');
      try{await captureReadmePreviewBase(client,mapId,{system:current.data,revision:current.current_revision,canonicalText:locked.canonical_text},evidence);}
      catch(error){if(!(error instanceof ChangeError))throw error;return host.fail(client,p,error.code,{},error.code==='artifact_conflict'?'conflicted':'failed');}
      const text=await project(client,change.candidate),inventory=await conservativeArtifacts(client,mapId,locked.canonical_text,p.base_revision+1),at=await host.now(client);
      if(at>=p.lease_expires_at||+at-+p.admitted_at>=120000)return host.fail(client,p,'generation_timeout');
      const saved=response(p,evidence,request,change,at,inventory.artifactImpacts);
      const updated=await client.query(`/* readme:ready-update */ UPDATE public.map_change_proposals SET state='ready',ready_at=$2,expires_at=$3,
        candidate_fingerprint=$4,preview_response=$5 WHERE id=$1 AND state='generating' AND lease_expires_at>clock_timestamp()
        AND admitted_at+interval '120 seconds'>clock_timestamp() RETURNING *,${readmeProposalTextColumns}`,[id,at,new Date(saved.expiresAt),digest(text),JSON.stringify(saved)]);
      if(updated.rowCount!==1)return host.fail(client,p,'generation_timeout');
      const checked=await replay(host,client,hydrateReadmeProposal(updated.rows[0]),request);if('error'in checked)throw checked.error;
      await host.admission.ready(client,{proposalId:id,mapId,actorId});return{...checked,replayed:false};
    });return unwrap(result);
  }catch(error){
    if(publishing&&!(error instanceof ChangeError))throw safeChangeError(error);
    const safe=error instanceof ChangeError?error:new ChangeError('change_generation_failed');
    return unwrap(await host.transaction(async client=>{await host.lockMap(client,mapId,actorId);const p=hydrateReadmeProposal(await host.proposal(client,mapId,actorId,id));
      validateBinding(p,request);if(p.state!=='generating')return replay(host,client,p,request);return host.fail(client,p,safe.code,safe.details);}));
  }finally{if(timer)clearTimeout(timer);}
}
