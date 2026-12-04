import type { PoolClient } from 'pg';
import { ArtifactError } from './artifacts/provenance.js';
import { digest } from './artifacts/registry.js';
import { parseSchemaJson, schemaJsonEqual } from './schemaJson.js';
import { verifyReadmeReady, verifyReadmeAppliedReceipt } from './changes/readmeCommit.js';
import { validAdrHistoryTimestamp } from './adrHistory.js';

type Row=Record<string,any>;
const fail=():never=>{throw new ArtifactError(500,'internal_error');};
const same=(a:unknown,b:unknown)=>{if(!schemaJsonEqual(a,b))fail();};
const keys=(v:Row,names:string[])=>same(Object.keys(v).sort(),[...names].sort());
export const readmeMarkerSql = (v='v',p='p') => `(${v}.change_metadata ? 'readmeEvent' OR (${v}.change_metadata->'diff') ? 'readme'
  OR ${p}.request_payload->'context'->>'activeView'='readme' OR ${p}.preview_response->'context'->>'activeView'='readme' OR ${p}.apply_receipt ? 'readme')`;

// Original recorded publication evidence only; no current artifact comparison,
// provider, locks or writes. Optional revisions restrict history page validation.
export async function readReadmeEvents(client:Pick<PoolClient,'query'>,mapId:string,from:number,to:number,revisions?:number[]) {
  if(from>=to)return [];
  const {rows}=await client.query(`/* readme-history:events */ SELECT v.map_id,v.version,v.proposal_id,v.summary,
    v.data::text AS source_text,previous.data::text AS previous_source_text,v.change_metadata::text AS metadata_text,
    to_jsonb(p)::text AS proposal_text,to_jsonb(g)::text AS generation_text,g.payload::text AS payload_text,
    to_jsonb(parent)::text AS parent_text,parent.payload::text AS parent_payload_text,ps.data::text AS parent_source_text,
    to_jsonb(pp)::text AS parent_proposal_text
    FROM public.map_versions v LEFT JOIN public.map_change_proposals p ON p.id=v.proposal_id AND p.map_id=v.map_id
    LEFT JOIN public.map_versions previous ON previous.map_id=v.map_id AND previous.version=v.version-1
    LEFT JOIN public.artifact_generations g ON g.id::text=v.change_metadata#>>'{readmeEvent,publication,generationId}' AND g.map_id=v.map_id AND g.artifact_type='readme'
    LEFT JOIN public.artifact_generations parent ON parent.id=g.parent_id AND parent.map_id=v.map_id AND parent.artifact_type='readme'
    LEFT JOIN public.map_versions ps ON ps.map_id=parent.map_id AND ps.version=parent.source_revision
    LEFT JOIN public.map_change_proposals pp ON pp.map_id=parent.map_id AND pp.applied_revision=parent.source_revision AND pp.state='applied'
    WHERE v.map_id=$1 AND v.version>$2 AND v.version<=$3 AND ($4::integer[] IS NULL OR v.version=ANY($4::integer[]))
      AND ${readmeMarkerSql()} ORDER BY v.version ASC`,[mapId,from,to,revisions??null]);
  const result:Row[]=[],seen=new Set<number>();
  for(const row of rows){
    try{
      if(row.map_id!==mapId||row.version<=from||row.version>to||seen.has(row.version))fail();seen.add(row.version);
      const p=parseSchemaJson(row.proposal_text),g=parseSchemaJson(row.generation_text),parent=parseSchemaJson(row.parent_text),metadata=parseSchemaJson(row.metadata_text);
      for(const name of ['admitted_at','ready_at','expires_at','lease_expires_at','applied_at']){if(!validAdrHistoryTimestamp(p[name]))fail();p[name]=new Date(p[name]);}
      if(p.state!=='applied'||p.map_id!==mapId||p.id!==row.proposal_id||p.applied_revision!==row.version||row.summary!=='README documentation updated'
        ||row.source_text!==row.previous_source_text||row.source_text!==p.request_payload?._readmeArtifact?.canonicalText)fail();
      const verified=await verifyReadmeReady(client as PoolClient,p,true),receipt=verifyReadmeAppliedReceipt(p,verified),e=verified.evidence;
      const delta=verified.change.diff.readme,event=metadata.readmeEvent;
      keys(event,['eventVersion','revision','proposalId','baseArtifact','diff','publication']);
      if(event.eventVersion!==1||event.revision!==row.version||event.proposalId!==p.id||metadata.kind!=='proposal'||metadata.baseRevision!==p.base_revision||metadata.actorId!==p.actor_id)fail();
      same(event.baseArtifact,e.baseArtifact);same(event.diff,delta);same(metadata.diff,p.preview_response.diff);same(metadata.operations,p.preview_response.operations);same(metadata.validationPolicy,p.validation_policy);
      same(event.publication,{generationId:receipt.readme.generationId,parentGenerationId:e.baseArtifact.generationId,version:row.version,sourceRevision:row.version});
      const payload=parseSchemaJson(row.payload_text);
      if(g.map_id!==mapId||g.artifact_type!=='readme'||g.id!==receipt.readme.generationId||g.origin!=='review_edit'||g.source_revision!==row.version
        ||g.storage_key!==String(row.version)||g.parent_id!==parent.id||g.parent_id!==e.baseArtifact.generationId||digest(row.payload_text)!==g.payload_fingerprint
        ||g.input_fingerprint!==e.currentFingerprint||g.generator_version!==e.currentGenerator||g.dependency_policy!==e.currentPolicy||g.published_at!==receipt.readme.publishedAt
        ||payload.map_id!==mapId||payload.version!==row.version)fail();
      same(g.payload,payload);same({overview:payload.overview,gettingStarted:payload.getting_started},verified.change.candidate);
      if(row.parent_payload_text!==e.recordText||row.parent_source_text!==e.sourceText)fail();
      const {payload:parentPayload,...parentProvenance}=parent;same(parentProvenance,e.row.provenance);same(parentPayload,parseSchemaJson(e.recordText));
      if(parent.origin==='review_edit'){
        const pp=parseSchemaJson(row.parent_proposal_text);
        if(pp.map_id!==mapId||pp.state!=='applied'||pp.applied_revision!==parent.source_revision||pp.apply_receipt?.readme?.generationId!==parent.id)fail();
        same(e.protection,pp.apply_receipt.protection);
      }else same(e.protection,{required:false,firstReviewedRevision:null,reviewHeadGenerationId:null});
      result.push({revision:event.revision,proposalId:event.proposalId,baseArtifact:event.baseArtifact,diff:event.diff,publication:event.publication});
    }catch{return fail();}
  }
  return result.sort((a,b)=>a.revision-b.revision);
}
