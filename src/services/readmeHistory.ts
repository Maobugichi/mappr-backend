import type { PoolClient } from 'pg';
import { isUuid } from '../middleware/anonSession.js';
import { readRevisionedMap } from './canonicalRevision.js';
import { MapprSystemSchema } from '../schema/mapprSystem.js';
import { isRevision } from './revisionState.js';
import { ArtifactError, artifactReadTransaction, freshness, readmeProtection, resolveArtifact, storedArtifacts } from './artifacts/provenance.js';
import { digest,inputFingerprint } from './artifacts/registry.js';
import { savedReadmePayload } from './artifacts/readmeEvidence.js';
import { parseSchemaJson, cloneSchemaJson, schemaJsonEvidence } from './schemaJson.js';
import { validAdrHistoryTimestamp as timestamp } from './adrHistory.js';
import { readReadmeEvents } from './readmeHistoryEvidence.js';

type Row=Record<string,any>;
const fail=():never=>{throw new ArtifactError(500,'internal_error');},invalid=():never=>{throw new ArtifactError(400,'invalid_request');};
const uuid=(v:unknown):v is string=>typeof v==='string'&&isUuid(v)&&v===v.toLowerCase();
const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const encode=(v:Row)=>Buffer.from(JSON.stringify(v),'utf8').toString('base64url');
function cursor(value:unknown,mapId:string){try{
  if(typeof value!=='string'||!/^[A-Za-z0-9_-]+$/.test(value))return invalid();
  const item=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(value,'base64url')));
  if(item?.v!==1||item.mapId!==mapId||!uuid(item.generationId)||!timestamp(item.at,true))return invalid();
  const canonical={v:1,mapId,at:item.at,generationId:item.generationId};if(encode(canonical)!==value)return invalid();return canonical;
}catch{return invalid();}}
const recording=`to_char(g.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const select=`SELECT g.id,g.map_id,g.artifact_type,g.storage_key,g.origin,g.source_revision,g.input_fingerprint,g.generator_version,g.dependency_policy,
 g.payload_fingerprint,g.payload::text AS payload_text,g.parent_id,${recording} AS recorded_at,v.version AS bound_revision,v.data::text AS source_text,
 to_jsonb(parent)::text AS parent_text,parent.payload::text AS parent_payload_text,ps.data::text AS parent_source_text
 FROM public.artifact_generations g LEFT JOIN public.map_versions v ON v.map_id=g.map_id AND v.version=g.source_revision
 LEFT JOIN public.artifact_generations parent ON parent.id=g.parent_id AND parent.map_id=g.map_id AND parent.artifact_type='readme'
 LEFT JOIN public.map_versions ps ON ps.map_id=parent.map_id AND ps.version=parent.source_revision
 WHERE g.map_id=$1 AND g.artifact_type='readme'`;

function snapshot(row:Row,mapId:string,revision:number){
  if(!uuid(row.id)||row.map_id!==mapId||row.artifact_type!=='readme'||!hash(row.payload_fingerprint)||typeof row.payload_text!=='string'
    ||digest(row.payload_text)!==row.payload_fingerprint)return fail();
  const payload=parseSchemaJson(row.payload_text);
  if(!uuid(payload.id)||payload.map_id!==mapId||!isRevision(payload.version)||payload.version>revision||String(payload.version)!==row.storage_key
    ||!timestamp(payload.created_at)||!timestamp(payload.updated_at))return fail();
  const editable=savedReadmePayload(payload),legacy=['legacy','legacy_edit'].includes(row.origin);
  if(legacy){if([row.source_revision,row.input_fingerprint,row.generator_version,row.dependency_policy].some(v=>v!==null))return fail();}
  else if(!['generated','review_edit'].includes(row.origin)||!isRevision(row.source_revision)||row.source_revision>revision
    ||!hash(row.input_fingerprint)||typeof row.generator_version!=='string'||!row.generator_version.trim()||typeof row.dependency_policy!=='string'||!row.dependency_policy.trim()
    ||typeof row.source_text!=='string'||digest(JSON.stringify([row.dependency_policy,row.generator_version,row.source_text]))!==row.input_fingerprint)return fail();
  return {payload,editable,legacy};
}
export async function readReadmeHistory(mapId:string,actorId:string,query:Row,generationId?:string){
  if(!isUuid(mapId)||(generationId!==undefined&&!isUuid(generationId)))return invalid();mapId=mapId.toLowerCase();generationId=generationId?.toLowerCase();
  return artifactReadTransaction(async(client:PoolClient)=>{
    const owned=await client.query('/* readme-history:owner */ SELECT id FROM public.maps WHERE id=$1 AND anon_id=$2',[mapId,actorId.toLowerCase()]);
    if(owned.rowCount!==1)throw new ArtifactError(404,'not_found');
    const map=await readRevisionedMap(mapId,client);if(map.anon_id!==actorId.toLowerCase())throw new ArtifactError(404,'not_found');
    if(Object.keys(query).some(key=>generationId!==undefined||!['limit','cursor'].includes(key)))return invalid();
    if(query.limit!==undefined&&(typeof query.limit!=='string'||!/^(?:[1-9]|[1-4][0-9]|50)$/.test(query.limit)))return invalid();
    const limit=query.limit===undefined?20:Number(query.limit),boundary=query.cursor===undefined?null:cursor(query.cursor,mapId);
    let boundaryRow:Row|undefined;
    if(boundary){const {rows}=await client.query(`/* readme-history:boundary */ ${select} AND g.id=$2`,[mapId,boundary.generationId]);
      if(rows.length!==1||rows[0].id!==boundary.generationId||rows[0].recorded_at!==boundary.at)return invalid();boundaryRow=rows[0];}
    const {rows:[source]}=await client.query('/* readme-history:source */ SELECT data::text AS canonical_text FROM public.maps WHERE id=$1',[mapId]);
    if(typeof source?.canonical_text!=='string')return fail();
    schemaJsonEvidence(source.canonical_text,map.data);
    const system=MapprSystemSchema.parse(map.data),context={system,revision:map.current_revision,canonicalText:source.canonical_text};
    const stored=await storedArtifacts(client,mapId,'readme'),state=await readmeProtection(client,mapId,map.current_revision,stored),current=await resolveArtifact(client,mapId,'readme',context);
    const selected=current.row?.generation_id??null;
    if(selected!==null&&(!uuid(selected)||current.row?.provenance?.id!==selected||current.row.provenance.map_id!==mapId||current.row.provenance.artifact_type!=='readme'))return fail();
    if(state.protection.required&&selected!==state.protection.reviewHeadGenerationId)throw new ArtifactError(503,'artifact_safety_not_ready');
    const base={contractVersion:1,mapId,artifactType:'readme',currentRevision:map.current_revision,selectedGenerationId:selected,readMode:'history',inspectionOnly:true,protection:state.protection};
    const result=await client.query(generationId!==undefined?`/* readme-history:detail */ ${select} AND g.id=$2`
      :`/* readme-history:list */ ${select} AND ($2::timestamptz IS NULL OR (g.published_at,g.id)<($2::timestamptz,$3::uuid)) ORDER BY g.published_at DESC,g.id DESC LIMIT $4`,
      generationId!==undefined?[mapId,generationId]:[mapId,boundary?.at??null,boundary?.generationId??null,limit+1]);
    if(generationId!==undefined&&result.rows.length===0)throw new ArtifactError(404,'not_found');
    if(result.rows.length>(generationId!==undefined?1:limit+1)||new Set(result.rows.map(r=>r.id)).size!==result.rows.length)return fail();
    const validationRows=[...result.rows,...(boundaryRow?[boundaryRow]:[])];
    const reviewRevisions=validationRows.filter(r=>r.origin==='review_edit').map(r=>r.source_revision);
    const events=reviewRevisions.length?await readReadmeEvents(client,mapId,0,map.current_revision,reviewRevisions):[];
    const fingerprint=inputFingerprint('readme',source.canonical_text);
    const values=validationRows.map(row=>{
      const {payload,editable,legacy}=snapshot(row,mapId,map.current_revision);
      if(!timestamp(row.recorded_at,true)||(!legacy&&row.bound_revision!==row.source_revision)||legacy&&row.bound_revision!==null)return fail();
      if(row.parent_id!==null){if(!uuid(row.parent_id)||row.parent_id===row.id||typeof row.parent_text!=='string')return fail();
        const parent=parseSchemaJson(row.parent_text);if(parent.id!==row.parent_id)return fail();snapshot({...parent,payload_text:row.parent_payload_text,source_text:row.parent_source_text},mapId,map.current_revision);}
      const event=events.find(e=>e.publication.generationId===row.id)??null;
      if((row.origin==='review_edit')!==!!event)return fail();
      if(event&&(event.revision!==payload.version||event.publication.sourceRevision!==row.source_revision||event.publication.parentGenerationId!==row.parent_id))return fail();
      const metadata=freshness('readme',{record:payload,payload_text:row.payload_text,provenance:row,generation_id:row.id},fingerprint,map.current_revision);
      if(!['inputs_unchanged','source_changed','generator_changed','provenance_unknown'].includes(metadata.reason))return fail();
      return {metadata:{generationId:row.id,origin:legacy?'legacy_archive':row.origin,sourceRevision:row.source_revision,sourceFingerprint:row.input_fingerprint,
        generatorVersion:row.generator_version,publishedAt:legacy?null:row.recorded_at,recordedAt:row.recorded_at,parentGenerationId:row.parent_id,
        proposalId:event?.proposalId??null,appliedRevision:event?.revision??null,reviewKind:event?(event.diff.sourceReaffirmed?'source_reaffirmation':'content_edit'):null,
        selected:selected===row.id,freshness:{status:metadata.status,reason:metadata.reason}},
        document:{mapId,version:payload.version,...editable,createdAt:payload.created_at,updatedAt:payload.updated_at},reviewEvent:event};
    }).slice(0,result.rows.length);
    for(let i=0;i<values.length;i++){const v=values[i]!.metadata,previous=values[i-1]?.metadata;
      if(boundary&&(v.recordedAt>boundary.at||v.recordedAt===boundary.at&&v.generationId>=boundary.generationId))return fail();
      if(previous&&(v.recordedAt>previous.recordedAt||v.recordedAt===previous.recordedAt&&v.generationId>=previous.generationId))return fail();}
    if(generationId!==undefined)return {...base,generation:{...values[0]!.metadata,document:cloneSchemaJson(values[0]!.document),reviewEvent:values[0]!.reviewEvent}};
    const generations=values.slice(0,limit).map(v=>v.metadata),last=generations.at(-1);
    return {...base,generations,pagination:{limit,nextCursor:values.length>limit&&last?encode({v:1,mapId,at:last.recordedAt,generationId:last.generationId}):null}};
  });
}
