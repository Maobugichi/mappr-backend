import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { MapprSystem } from '../../schema/mapprSystem.js';
import { ApplyRequestSchema, RejectRequestSchema } from '../../schema/changeProposal.js';
import { readmeObjectSchema } from '../../schema/readme.js';
import { isUuid } from '../../middleware/anonSession.js';
import { MAX_REVISION, isRevision } from '../revisionState.js';
import { ArtifactError, artifactIdentityToken, artifactInventory, readmeProtection, resolveArtifact, storedArtifacts } from '../artifacts/provenance.js';
import { stageReadmePublication } from '../artifacts/readmePublication.js';
import { ARTIFACT_POLICY, artifactTypes, digest, generatorVersion, serializeArtifact } from '../artifacts/registry.js';
import { exactReadmeRecord } from '../artifacts/readmeEvidence.js';
import { parseSchemaJson, schemaJsonEvidence, schemaJsonEqual } from '../schemaJson.js';
import { ChangeError, knownChangeCode } from './errors.js';
import { buildReadmeContentChange, buildReadmeReaffirmationChange, validateReadmeEditingBase, validateReadmeDiffText } from './readme.js';
import { captureReadmePreviewBase, type ReadmePreviewEvidence } from './readmePreview.js';
import { README_PREVIEW_POLICY, parseReadmePreviewRequest, readmeIntent, readmeProcessor, readmeSummary, readmeWarnings } from './readmePreviewPolicy.js';

type Row = Record<string,any>;
type Host = { coherent(client:PoolClient,mapId:string):Promise<{data:MapprSystem;current_revision:number}>; now(client:PoolClient):Promise<Date> };
const obsolete = ():never => {throw new ChangeError('proposal_obsolete');};
const same = (a:unknown,b:unknown) => {if(!schemaJsonEqual(a,b))obsolete();};
const keys = (value:Row,names:string[]) => same(Object.keys(value).sort(),[...names].sort());
const hash = (v:unknown) => typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const uuid = (v:unknown) => typeof v==='string'&&isUuid(v)&&v===v.toLowerCase();
const time = (v:unknown):v is Date => v instanceof Date&&Number.isFinite(+v);
export const isReadmeProposal = (p:Row) => p.request_payload?.context?.activeView==='readme'
  || p.preview_response?.context?.activeView==='readme' || Object.hasOwn(p.request_payload??{},'_readmeArtifact') || Object.hasOwn(p.apply_receipt??{},'readme');
const applyBody=readmeObjectSchema(ApplyRequestSchema.shape),rejectBody=readmeObjectSchema(RejectRequestSchema.shape);
export function assertReadmeDecisionBody(input:unknown,kind:'apply'|'reject') {
  if(!(kind==='apply'?applyBody:rejectBody).safeParse(input).success)throw new ChangeError('invalid_request');
}

// Reconstruct independently from the original exact source, never today's DTO or
// a provider-authored candidate/delta. Historical replay uses recorded bindings;
// current generator/head/expiry eligibility is checked ONLY for a new Apply.
export async function verifyReadmeReady(client:PoolClient,p:Row,historical=false) {
  try {
    const {_readmeArtifact:e,...body}=p.request_payload;
    const request=parseReadmePreviewRequest(body),saved=p.preview_response;
    if(!uuid(p.id)||!uuid(p.map_id)||!uuid(p.actor_id)||e?.evidenceVersion!==1||e.mapId!==p.map_id
      ||!isRevision(p.base_revision)||request.expectedBaseRevision!==p.base_revision||e.currentRevision!==p.base_revision
      ||digest(JSON.stringify(request))!==p.request_digest||digest(e.canonicalText)!==p.base_fingerprint
      ||typeof e.currentGenerator!=='string'||!e.currentGenerator.trim()||typeof e.currentPolicy!=='string'||!e.currentPolicy.trim()
      ||e.currentFingerprint!==digest(JSON.stringify([e.currentPolicy,e.currentGenerator,e.canonicalText]))
      ||p.generator_id!==readmeProcessor(request)||!saved||e.recordText!==e.row?.payload_text||e.headToken!==artifactIdentityToken(e.row))obsolete();
    same(p.validation_policy,{contract:1,operations:'readme-v1',prompt:'readme-v1',artifacts:e.currentPolicy});
    if(!historical)same(p.validation_policy,README_PREVIEW_POLICY);
    if(!historical&&(e.currentGenerator!==generatorVersion('readme')||e.currentPolicy!==ARTIFACT_POLICY))obsolete();
    keys(e.protection,['required','firstReviewedRevision','reviewHeadGenerationId']);
    if(e.protection.required===false ? e.protection.firstReviewedRevision!==null||e.protection.reviewHeadGenerationId!==null
      : e.protection.required!==true||!isRevision(e.protection.firstReviewedRevision)||e.protection.firstReviewedRevision>p.base_revision
        ||e.protection.reviewHeadGenerationId!==e.baseArtifact.generationId)obsolete();
    if(!hash(e.protectionToken)||!(e.slotToken===null||hash(e.slotToken)))obsolete();
    const base=validateReadmeEditingBase(e),g=e.row.provenance;
    const reason=g.generator_version!==e.currentGenerator||g.dependency_policy!==e.currentPolicy?'generator_changed'
      :g.input_fingerprint!==e.currentFingerprint?'source_changed':null;
    if(reason!==e.staleReason)obsolete();
    const system=parseSchemaJson(e.canonicalText) as MapprSystem;
    const change=readmeIntent(request)==='edit_content'
      ?buildReadmeContentChange(system,e,request.context,{operations:saved.operations})
      :reason?buildReadmeReaffirmationChange(system,e,request.context,saved.operations,{
        originalSourceRevision:e.baseArtifact.sourceRevision,originalSourceFingerprint:g.input_fingerprint,originalGeneratorVersion:g.generator_version,
        reviewedRevision:p.base_revision,reviewedSourceFingerprint:e.currentFingerprint,reviewedGeneratorVersion:e.currentGenerator,staleReason:reason}):obsolete();
    validateReadmeDiffText(system,JSON.stringify(saved.diff),base.payload);
    keys(saved,['contractVersion','mapId','proposalId','status','baseRevision','context','createdAt','expiresAt','summary','operations','diff','affectedSections',
      'baseArtifact','protection','readmeIntent','warnings','artifactImpacts','artifactImpactsContext']);
    if(saved.contractVersion!==1||saved.status!=='ready'||saved.mapId!==p.map_id||saved.proposalId!==p.id||saved.baseRevision!==p.base_revision
      ||saved.readmeIntent!==readmeIntent(request)||saved.summary!==readmeSummary(request))obsolete();
    same(saved.context,request.context);same(saved.operations,change.operations);same(saved.diff,change.diff);same(saved.baseArtifact,e.baseArtifact);
    same(saved.protection,e.protection);same(saved.affectedSections,['readme']);same(saved.warnings,readmeWarnings(request,reason!==null));
    same(saved.artifactImpactsContext,{asOfRevision:p.base_revision+1,semantics:'proposed_revision_snapshot'});
    if(!Array.isArray(saved.artifactImpacts)||saved.artifactImpacts.length!==artifactTypes.length)obsolete();
    saved.artifactImpacts.forEach((impact:Row,i:number)=>{
      keys(impact,['artifactType','action','reason']);
      if(impact.artifactType!==artifactTypes[i]||!['not_generated','inputs_unchanged','source_changed','generator_changed','provenance_unknown','payload_changed'].includes(impact.reason)
        ||impact.action!==(impact.reason==='not_generated'?'none':impact.reason==='inputs_unchanged'?'retain':'invalidate'))obsolete();
    });
    if(!time(p.admitted_at)||!time(p.ready_at)||!time(p.expires_at)||!time(p.lease_expires_at)
      ||saved.createdAt!==p.ready_at.toISOString()||saved.expiresAt!==p.expires_at.toISOString()
      ||+p.expires_at-+p.ready_at!==900000||+p.lease_expires_at-+p.admitted_at!==180000
      ||+p.ready_at<+p.admitted_at||+p.ready_at-+p.admitted_at>=120000
      ||(readmeIntent(request)==='reaffirm_source'&&+p.ready_at!==+p.admitted_at))obsolete();
    const {rows:[projection]}=await client.query('/* readme:commit-project */ SELECT $1::jsonb AS candidate,($1::jsonb)::text AS candidate_text',[JSON.stringify(change.candidate)]);
    if(!projection||!schemaJsonEqual(schemaJsonEvidence(projection.candidate_text,projection.candidate),change.candidate)
      ||digest(projection.candidate_text)!==p.candidate_fingerprint)obsolete();
    return {request,evidence:e as ReadmePreviewEvidence,change,system,candidateText:projection.candidate_text as string};
  } catch {return obsolete();}
}

function verifyReceipt(p:Row,verified:Awaited<ReturnType<typeof verifyReadmeReady>>) {
  try {
    const r=p.apply_receipt,v=p.base_revision+1,e=verified.evidence,d=r.readme;
    keys(r,['contractVersion','mapId','proposalId','status','previousRevision','revision','version','appliedAt','summary','data','diff',
      'affectedSections','baseArtifact','readmeIntent','readme','protection','warnings','artifactFreshness','artifactFreshnessContext']);
    if(r.contractVersion!==1||r.status!=='applied'||r.mapId!==p.map_id||r.proposalId!==p.id||r.previousRevision!==p.base_revision
      ||r.revision!==v||r.version!==v||p.applied_revision!==v||!time(p.applied_at)||r.appliedAt!==p.applied_at.toISOString()
      ||r.summary!==p.preview_response.summary||r.readmeIntent!==readmeIntent(verified.request))obsolete();
    same(r.data,verified.system);same(r.diff,verified.change.diff);same(r.affectedSections,['readme']);same(r.baseArtifact,e.baseArtifact);same(r.warnings,p.preview_response.warnings);
    same(r.artifactFreshnessContext,{asOfRevision:v,semantics:'transaction_snapshot'});
    keys(d,['mapId','version','overview','gettingStarted','createdAt','updatedAt','currentRevision','sourceRevision','generationId','sourceFingerprint',
      'generatorVersion','publishedAt','freshness','isCurrent','inspectionOnly','readMode']);
    if(d.mapId!==p.map_id||d.version!==v||d.currentRevision!==v||d.sourceRevision!==v||!uuid(d.generationId)||d.generationId===e.baseArtifact.generationId
      ||d.sourceFingerprint!==e.currentFingerprint||d.generatorVersion!==e.currentGenerator||typeof d.publishedAt!=='string'||!Number.isFinite(Date.parse(d.publishedAt))
      ||d.createdAt!==new Date(exactReadmeRecord(e.row).created_at).toISOString()||d.updatedAt!==r.appliedAt
      ||d.isCurrent!==true||d.inspectionOnly!==false||d.readMode!=='tracked')obsolete();
    same(d.freshness,{status:'fresh',reason:'inputs_unchanged'});same({overview:d.overview,gettingStarted:d.gettingStarted},verified.change.candidate);
    same(r.protection,{required:true,firstReviewedRevision:e.protection.firstReviewedRevision??v,reviewHeadGenerationId:d.generationId});
    keys(r.artifactFreshness,artifactTypes);
    for(const kind of artifactTypes){const f=r.artifactFreshness[kind];keys(f,['currentRevision','sourceRevision','generationId','sourceFingerprint','generatorVersion','publishedAt','status','reason']);
      if(f.currentRevision!==v||!['fresh','stale','missing'].includes(f.status)
        ||!(f.status==='fresh'?f.reason==='inputs_unchanged':f.status==='missing'?f.reason==='not_generated':['source_changed','generator_changed','provenance_unknown','payload_changed'].includes(f.reason))
        ||!(f.sourceRevision===null||isRevision(f.sourceRevision)&&f.sourceRevision<=v)||!(f.generationId===null||uuid(f.generationId))
        ||!(f.sourceFingerprint===null||hash(f.sourceFingerprint))||!(f.generatorVersion===null||typeof f.generatorVersion==='string')
      ||!(f.publishedAt===null||typeof f.publishedAt==='string'&&Number.isFinite(Date.parse(f.publishedAt))))obsolete();
      if(f.status==='missing'&&['sourceRevision','generationId','sourceFingerprint','generatorVersion','publishedAt'].some(key=>f[key]!==null))obsolete();
      if(f.status==='fresh'||['source_changed','generator_changed','payload_changed'].includes(f.reason)){
        if(!isRevision(f.sourceRevision)||!uuid(f.generationId)||!hash(f.sourceFingerprint)||typeof f.generatorVersion!=='string'||!f.generatorVersion.trim()||typeof f.publishedAt!=='string')obsolete();
      }
    }
    const {freshness,...record}=d;
    same(r.artifactFreshness.readme,{currentRevision:record.currentRevision,sourceRevision:record.sourceRevision,generationId:record.generationId,
      sourceFingerprint:record.sourceFingerprint,generatorVersion:record.generatorVersion,publishedAt:record.publishedAt,...freshness});
    return r;
  } catch {return obsolete();}
}

async function conflict(client:PoolClient,p:Row,code:'revision_conflict'|'artifact_conflict',details:Row={}) {
  await client.query(`/* changes:conflict */ UPDATE public.map_change_proposals SET state='conflicted',terminal_error=$2 WHERE id=$1 AND state='ready'`,
    [p.id,JSON.stringify({code,details})]);return {error:new ChangeError(code,details,'readme')};
}
function rejectedReceipt(p:Row) {
  try {
    const r=p.terminal_error.details;keys(r,['contractVersion','mapId','proposalId','status','baseRevision','rejectedAt']);
    if(r.contractVersion!==1||r.mapId!==p.map_id||r.proposalId!==p.id||r.status!=='rejected'||r.baseRevision!==p.base_revision
      ||typeof r.rejectedAt!=='string'||!Number.isFinite(Date.parse(r.rejectedAt)))obsolete();
    return r;
  }catch{return obsolete();}
}
async function terminalFailure(client:PoolClient,p:Row) {
  try{
    const {code,details}=p.terminal_error;
    if(!knownChangeCode(code))obsolete();
    if(code==='proposal_rejected'){await verifyReadmeReady(client,p,true);return {error:new ChangeError(code,rejectedReceipt(p),'readme')};}
    const {_readmeArtifact,...body}=p.request_payload,request=parseReadmePreviewRequest(body);
    if(digest(JSON.stringify(request))!==p.request_digest||p.generator_id!==readmeProcessor(request)||request.expectedBaseRevision!==p.base_revision)obsolete();
    if(code==='revision_conflict'){
      keys(details,Object.hasOwn(details,'proposalId')?['proposalId','expectedBaseRevision','currentRevision']:['expectedBaseRevision','currentRevision']);
      if((Object.hasOwn(details,'proposalId')&&details.proposalId!==p.id)||details.expectedBaseRevision!==p.base_revision||!isRevision(details.currentRevision)||details.currentRevision<=p.base_revision)obsolete();
    }else same(details,{});
    return {error:new ChangeError(code,details,'readme')};
  }catch{return obsolete();}
}
export async function applyReadme(host:Host,client:PoolClient,p:Row,canonicalText:string,expectedBaseRevision:number) {
  if(expectedBaseRevision!==p.base_revision)throw new ChangeError('proposal_mismatch');
  if(p.state==='applied')return {response:verifyReceipt(p,await verifyReadmeReady(client,p,true)),replayed:true};
  if(p.state==='expired'){await verifyReadmeReady(client,p,true);return {error:new ChangeError('proposal_expired',{expiresAt:p.expires_at.toISOString()})};}
  if(['failed','conflicted'].includes(p.state)&&p.terminal_error)return terminalFailure(client,p);
  if(p.state!=='ready'||!p.preview_response)throw new ChangeError('proposal_not_ready');
  const now=await host.now(client);
  if(!time(p.expires_at))obsolete();
  if(now>=p.expires_at){await client.query("/* changes:expire */ UPDATE public.map_change_proposals SET state='expired' WHERE id=$1",[p.id]);return {error:new ChangeError('proposal_expired',{expiresAt:p.expires_at.toISOString()})};}
  const verified=await verifyReadmeReady(client,p),e=verified.evidence,current=await host.coherent(client,p.map_id);
  if(current.current_revision!==p.base_revision)return conflict(client,p,'revision_conflict',{proposalId:p.id,expectedBaseRevision:p.base_revision,currentRevision:current.current_revision});
  if(current.current_revision===MAX_REVISION||canonicalText!==e.canonicalText)throw new ChangeError('revision_not_ready');
  try{await captureReadmePreviewBase(client,p.map_id,{system:current.data,revision:p.base_revision,canonicalText},e);}
  catch(error){if(error instanceof ChangeError&&error.code==='artifact_conflict')return conflict(client,p,'artifact_conflict');throw error;}
  const revision=p.base_revision+1,generationId=randomUUID();
  const updated=await client.query(`/* readme:review-map */ UPDATE public.maps SET current_revision=$2,updated_at=clock_timestamp()
    WHERE id=$1 AND current_revision=$3 RETURNING data,data::text AS canonical_text,updated_at`,[p.map_id,revision,p.base_revision]);
  if(updated.rowCount!==1||updated.rows[0].canonical_text!==canonicalText)obsolete();
  const event={eventVersion:1,revision,proposalId:p.id,baseArtifact:e.baseArtifact,diff:verified.change.diff.readme,
    publication:{generationId,parentGenerationId:e.baseArtifact.generationId,version:revision,sourceRevision:revision}};
  const metadata={kind:'proposal',baseRevision:p.base_revision,actorId:p.actor_id,operations:verified.change.operations,diff:verified.change.diff,
    validationPolicy:p.validation_policy,readmeEvent:event};
  const snapshot=await client.query(`/* readme:review-snapshot */ INSERT INTO public.map_versions(map_id,version,data,patch,summary,proposal_id,change_metadata)
    SELECT id,$2,data,NULL,$3,$4,$5::jsonb FROM public.maps WHERE id=$1`,[p.map_id,revision,'README documentation updated',p.id,JSON.stringify(metadata)]);
  if(snapshot.rowCount!==1)throw new ChangeError('internal_error');
  try{
    const staged=await stageReadmePublication(client,{mapId:p.map_id,revision,generationId,parentId:e.baseArtifact.generationId,recordText:e.recordText,
      candidateText:verified.candidateText,canonicalText});
    const {status,reason,...identity}=staged.metadata;
    const readme={...serializeArtifact('readme',exactReadmeRecord(staged.row)),...identity,freshness:{status,reason},isCurrent:true,inspectionOnly:false,readMode:'tracked'};
    const protection={required:true,firstReviewedRevision:e.protection.firstReviewedRevision??revision,reviewHeadGenerationId:generationId};
    // Bounded staging, not an alternative head resolver: compute the prospective
    // registered inventory, then require the COMPLETE persisted combination to
    // pass real R3 selection and the ordinary inventory before allowing COMMIT.
    const artifactFreshness:Row={};
    for(const kind of artifactTypes)artifactFreshness[kind]=kind==='readme'?staged.metadata
      :(await resolveArtifact(client,p.map_id,kind,{system:current.data,revision,canonicalText})).metadata;
    const receipt={contractVersion:1,mapId:p.map_id,proposalId:p.id,status:'applied',previousRevision:p.base_revision,revision,version:revision,
      appliedAt:updated.rows[0].updated_at.toISOString(),summary:p.preview_response.summary,data:parseSchemaJson(canonicalText),diff:verified.change.diff,
      affectedSections:['readme'],baseArtifact:e.baseArtifact,readmeIntent:readmeIntent(verified.request),readme,protection,warnings:p.preview_response.warnings,
      artifactFreshness,artifactFreshnessContext:{asOfRevision:revision,semantics:'transaction_snapshot'}};
    const applied=await client.query(`/* readme:review-applied */ UPDATE public.map_change_proposals p SET state='applied',applied_revision=$2,applied_at=$3,
      apply_receipt=jsonb_set($4::jsonb,'{data}',m.data,false) FROM public.maps m
      WHERE p.id=$1 AND p.map_id=m.id AND p.state='ready' RETURNING p.apply_receipt,p.apply_receipt::text AS apply_receipt_text`,
    [p.id,revision,updated.rows[0].updated_at,JSON.stringify(receipt)]);
    if(applied.rowCount!==1)obsolete();
    const saved=schemaJsonEvidence(applied.rows[0].apply_receipt_text,applied.rows[0].apply_receipt);same(saved,receipt);
    verifyReceipt({...p,state:'applied',applied_revision:revision,applied_at:updated.rows[0].updated_at,apply_receipt:saved},verified);
    const complete=await readmeProtection(client,p.map_id,revision,await storedArtifacts(client,p.map_id,'readme'));
    same(complete.protection,protection);if(complete.selected?.generation_id!==generationId)obsolete();
    const resolved=await resolveArtifact(client,p.map_id,'readme',{system:current.data,revision,canonicalText});
    same(resolved.metadata,staged.metadata);same(exactReadmeRecord(resolved.row!),exactReadmeRecord(staged.row));
    same((await artifactInventory(client,p.map_id,canonicalText,revision)).artifactFreshness,artifactFreshness);
    return {response:saved,replayed:false};
  }catch(error){if(error instanceof ArtifactError)throw new ChangeError(error.code==='artifact_publication_conflict'?'artifact_conflict':'temporarily_unavailable',{},'readme');throw error;}
}

export async function rejectReadme(host:Host,client:PoolClient,p:Row,expectedBaseRevision:number) {
  if(expectedBaseRevision!==p.base_revision)throw new ChangeError('proposal_mismatch');
  if(p.state==='failed'&&p.terminal_error?.code==='proposal_rejected'){
    await verifyReadmeReady(client,p,true);return {response:rejectedReceipt(p),replayed:true};
  }
  if(p.state!=='ready')throw new ChangeError('proposal_not_ready');
  await verifyReadmeReady(client,p,true);
  const response={contractVersion:1,mapId:p.map_id,proposalId:p.id,status:'rejected',baseRevision:p.base_revision,rejectedAt:(await host.now(client)).toISOString()};
  const result=await client.query(`/* changes:reject */ UPDATE public.map_change_proposals SET state='failed',terminal_error=$2 WHERE id=$1 AND state='ready'`,
    [p.id,JSON.stringify({code:'proposal_rejected',details:response})]);
  if(result.rowCount!==1)throw new ChangeError('proposal_not_ready');
  return {response,replayed:false};
}
// Read-only version-1 receipt verifier for R8 retained-evidence readers.
export { verifyReceipt as verifyReadmeAppliedReceipt };
