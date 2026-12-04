import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import test, { mock, before, beforeEach, after, afterEach } from 'node:test';
import express from 'express';
import cookieParser from 'cookie-parser';
import * as sqlRenderer from '../../src/services/relationalRender.ts';
import * as mongoRenderer from '../../src/services/documentRender.ts';
import { constraintSymbol, RelationalNameError } from '../../src/services/relationalNames.ts';
import { RelationalEnumError } from '../../src/services/relationalEnums.ts';
import { ARTIFACTS, ARTIFACT_POLICY, digest, generatorVersion, rendererVersion, inputFingerprint, legacyTechArchHash } from '../../src/services/artifacts/registry.ts';

process.env.DATABASE_URL='mock-only-never-connect';process.env.NODE_ENV='test';
process.env.COOKIE_SECRET='r5-offline-fixture-only';
delete process.env.GEMINI_API_KEY;delete process.env.GROQ_API_KEY;
const mapId='10000000-0000-4000-8000-000000000001',owner='20000000-0000-4000-8000-000000000001',other='20000000-0000-4000-8000-000000000002';
const copy=value=>structuredClone(value),privateText='PRIVATE_SENTINEL';
const system={meta:{productName:'R5 fixture',oneLineSummary:'Keep'},product:{summary:'Keep',concepts:[]},users:[],features:[],techStack:[],
  architecture:{nodes:[],edges:[]},dataModel:{entities:[],relations:[]},designSystem:{colors:[],typography:[],spacing:[],components:[]},developmentPlan:[]};
const column=(name='id',extra={})=>({name,type:'uuid',nullable:false,primaryKey:true,references:null,enumValues:null,...extra});
const table=(tableName='PRIVATE_SENTINEL_orders',columns=[column()])=>({entityId:'opaque',tableName,columns});
const field=(name='label',extra={})=>({name,type:'string',required:false,enumValues:null,relation:null,...extra});
const collection=(collectionName='PRIVATE_SENTINEL_records',fields=[field()])=>({entityId:'entity',collectionName,fields});
let state,queries,clients,onRows,sqlFailure,mongoFailure,renderCalls,fallbacks,server,port;
function inputs(kind,data){return ARTIFACTS[kind].inputs==='dataModel'?data.dataModel:ARTIFACTS[kind].inputs==='techArch'?{techStack:data.techStack,architecture:data.architecture}:data;}
function seed(kind,payload){
  const record={id:'30000000-0000-4000-8000-000000000001',map_id:mapId,version:1,created_at:'2026-11-17T10:00:00.000Z',updated_at:'2026-11-17T10:00:00.000Z',...copy(payload)};
  if(ARTIFACTS[kind].key==='hash'){delete record.version;record.tech_arch_hash=legacyTechArchHash(state.map.data);}
  const generation_id=kind==='relational_schema'?'40000000-0000-4000-8000-000000000001':'40000000-0000-4000-8000-000000000002';
  const payload_text=JSON.stringify(record),provenance={id:generation_id,map_id:mapId,artifact_type:kind,storage_key:String(record.version??record.tech_arch_hash),origin:'generated',source_revision:1,
    input_fingerprint:inputFingerprint(kind,JSON.stringify(inputs(kind,state.map.data))),payload_fingerprint:digest(payload_text),generator_version:generatorVersion(kind),dependency_policy:ARTIFACT_POLICY,parent_id:null,published_at:record.updated_at};
  state.records.set(kind,{record,payload_text,generation_id,provenance});
}
function reset(){
  state={map:{id:mapId,anon_id:owner,current_revision:1,data:copy(system),created_at:new Date('2026-11-17T10:00:00Z'),updated_at:new Date('2026-11-17T10:00:00Z')},
    records:new Map(),history:[{version:1,data:copy(system)}],receipts:[{private:privateText}],usage:[],missing:false,notReady:false,safetyFailure:false};
  queries=[];clients=new Set();onRows=null;sqlFailure=null;mongoFailure=null;renderCalls=0;fallbacks=0;
  seed('relational_schema',{tables:[table()]});seed('document_schema',{collections:[collection()]});seed('adrs',{adrs:[]});
}
const database={async connect(){
  const client={snapshot:null,query:async(text,args=[])=>{
    const sql=text.replace(/\s+/g,' ').trim();queries.push(sql);
    if(sql==='BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'){client.snapshot=copy(state);return {rows:[]};}
    if(sql.startsWith('SET LOCAL ')||sql==='ROLLBACK')return {rows:[]};
    assert.ok(client.snapshot,'all reads must be inside the existing coherent snapshot');
    const snapshot=client.snapshot;
    if(sql.startsWith('SELECT m.id, m.anon_id'))return {rows:snapshot.missing||args[0]!==mapId?[]:[{...snapshot.map,minimum_revision:1,maximum_revision:snapshot.map.current_revision,
      snapshot_count:snapshot.map.current_revision,snapshot_matches:!snapshot.notReady}]};
    if(sql.startsWith('/* artifacts:inputs:')){const kind=sql.match(/inputs:(\w+)/)[1];return {rows:[{input_text:JSON.stringify(inputs(kind,snapshot.map.data))}]};}
    if(sql.startsWith('/* artifacts:rows:')){
      if(snapshot.safetyFailure)throw Object.assign(new Error(privateText),{code:'42703'});
      if(onRows)onRows(args[1]);const row=snapshot.records.get(args[1]);return {rows:row?[copy(row)]:[]};
    }
    throw new Error('Forbidden write or unexpected SQL in the R5 read-only mock');
  },release:()=>clients.delete(client)};clients.add(client);return client;
},query:()=>{throw new Error('Non-transactional database access forbidden');}};
mock.module('pg',{namedExports:{Pool:class{constructor(){throw new Error('Real database forbidden');}}}});
mock.module(new URL('../../src/db/pool.ts',import.meta.url).href,{namedExports:{pool:database}});
// Injection is limited to this test process. Normal cases delegate to actual R1–R4.
mock.module(new URL('../../src/services/relationalRender.ts',import.meta.url).href,{namedExports:{...sqlRenderer,renderRelationalSchema:(...args)=>{
  renderCalls++;if(sqlFailure)throw sqlFailure;return sqlRenderer.renderRelationalSchema(...args);
}}});
mock.module(new URL('../../src/services/documentRender.ts',import.meta.url).href,{namedExports:{...mongoRenderer,renderDocumentSchema:(...args)=>{
  renderCalls++;if(mongoFailure)throw mongoFailure;return mongoRenderer.renderDocumentSchema(...args);
}}});
const {SchemaRenderError,SchemaExportError,SCHEMA_EXPORT_REASONS}=await import('../../src/services/artifacts/schemaExport.ts');
const {artifactReadMiddleware}=await import('../../src/middleware/artifactReads.ts');
const {anonSession}=await import('../../src/middleware/anonSession.ts');
before(async()=>{
  const app=express();app.use(cookieParser());app.use(anonSession);app.use(artifactReadMiddleware);
  app.use((_req,res)=>{fallbacks++;res.status(599).send(privateText);});
  server=app.listen(0,'127.0.0.1');await once(server,'listening');port=server.address().port;
});
beforeEach(reset);
afterEach(()=>{assert.equal(clients.size,0);assert.equal(fallbacks,0);assert.ok(queries.every(sql=>!/^INSERT|^UPDATE|^DELETE|^COMMIT|FOR UPDATE/.test(sql)));});
after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
const sqlPath=dialect=>`/maps/${mapId}/relational-schema/sql?dialect=${dialect}`;
const mongoPath=`/maps/${mapId}/document-schema/script`;
async function request(path,{actor,method='GET'}={}){
  const headers=actor?{Cookie:`mappr_anon=${actor}.${createHmac('sha256',process.env.COOKIE_SECRET).update(actor).digest('hex')}`}:{ };
  return new Promise((resolve,reject)=>{
    const req=http.request({hostname:'127.0.0.1',port,path,method,headers},res=>{
      const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);res.on('end',()=>{
        const text=Buffer.concat(chunks).toString('utf8');resolve({status:res.statusCode,headers:res.headers,text,data:text&&res.headers['content-type']?.includes('application/json')?JSON.parse(text):null});
      });
    });req.setTimeout(10000,()=>req.destroy(new Error('Offline HTTP fixture timeout')));req.on('error',reject);req.end();
  });
}
function errorHeaders(response){
  assert.match(response.headers['content-type'],/^application\/json/);assert.equal(response.headers['cache-control'],'no-store');assert.match(response.headers.vary,/Cookie/);
  for(const name of ['x-mappr-render-fingerprint','x-mappr-current-revision','x-mappr-artifact-generation','content-disposition'])assert.equal(response.headers[name],undefined);
  assert.equal(response.headers['retry-after'],undefined);assert.doesNotMatch(response.text,/PRIVATE_SENTINEL|CREATE TABLE|db\.createCollection|stack|DATABASE_URL/);
}
async function expect422(path,kind,dialect,code,issuePath){
  const before=copy(state),response=await request(path);assert.equal(response.status,422,response.text);errorHeaders(response);
  assert.deepEqual(response.data,{error:'artifact_not_exportable',message:'The saved schema cannot be exported faithfully.',reason:code,
    details:{artifactType:kind,dialect,issues:[{code,path:issuePath}]}});
  assert.deepEqual(state,before,'failed renders never mutate artifacts, lineage, receipts, history or usage');return response;
}

for(const dialect of ['postgres','mysql','sqlite'])test(`successful ${dialect} export has exact coherent v2 headers and unchanged provenance`,async()=>{
  const before=copy(state),row=state.records.get('relational_schema'),response=await request(sqlPath(dialect));
  assert.equal(response.status,200);assert.match(response.headers['content-type'],/^text\/plain; charset=utf-8/);
  assert.equal(response.text,sqlRenderer.renderRelationalSchema(row.record.tables,dialect));
  assert.equal(response.headers['x-mappr-render-fingerprint'],digest(JSON.stringify({generationId:row.generation_id,revision:1,dependencies:{},dialect,renderer:'relational-schema-render:v2'})));
  assert.equal(response.headers['x-mappr-current-revision'],'1');assert.equal(response.headers['x-mappr-artifact-generation'],row.generation_id);
  assert.equal(response.headers['cache-control'],'no-store');assert.match(response.headers.vary,/Cookie/);assert.deepEqual(state,before);
});
test('successful Mongo export uses document v2 only and retains the reviewed safe transport',async()=>{
  const before=copy(state),row=state.records.get('document_schema'),response=await request(mongoPath);
  assert.equal(response.status,200);assert.equal(response.text,mongoRenderer.renderDocumentSchema(row.record.collections));
  assert.match(response.text,/validator: JSON\.parse\(/);assert.match(response.headers['content-type'],/^text\/plain; charset=utf-8/);
  assert.equal(response.headers['x-mappr-render-fingerprint'],digest(JSON.stringify({generationId:row.generation_id,revision:1,dependencies:{},dialect:null,renderer:'document-schema-render:v2'})));
  assert.equal(response.headers['x-mappr-current-revision'],'1');assert.equal(response.headers['x-mappr-artifact-generation'],row.generation_id);assert.deepEqual(state,before);
});
test('per-kind renderer identities retain SQL/Mongo safety alongside scoped ADR D1 versions',async()=>{
  assert.equal(rendererVersion('relational_schema'),'relational-schema-render:v2');assert.equal(rendererVersion('document_schema'),'document-schema-render:v2');assert.equal(rendererVersion('adrs'),'adrs-render:v2');
  for(const kind of ['relational_schema','document_schema','adrs']){
    assert.equal(generatorVersion(kind),kind==='adrs'?'adrs:derived-d1-v1':`${kind}:s5a-1`);const row=state.records.get(kind),before=copy(state);
    const tracked=await request(`/maps/${mapId}/${ARTIFACTS[kind].route}?freshness=tracked`);
    assert.equal(tracked.status,200);assert.equal(tracked.data.generatorVersion,generatorVersion(kind));assert.equal(tracked.data.generationId,row.generation_id);
    assert.deepEqual(tracked.data.freshness,{status:'fresh',reason:'inputs_unchanged'});assert.equal(tracked.data.isCurrent,true);assert.deepEqual(state,before);
  }
  const response=await request(`/maps/${mapId}/adrs/markdown`),row=state.records.get('adrs');
  assert.equal(response.status,200);assert.equal(response.headers['x-mappr-render-fingerprint'],digest(JSON.stringify({generationId:row.generation_id,revision:1,dependencies:{},dialect:null,renderer:'adrs-render:v2'})));
});

const actualSqlFailures=[
  ['shape',null,'invalid_schema',['tables']],
  ['unknown logical type',[table('private',[column('private',{type:'sql-injection'})])],'invalid_schema',['tables',0,'columns',0,'type']],
  ['missing required flag',[table('private',[{name:'private',type:'uuid',nullable:false,references:null,enumValues:null}])],'invalid_schema',['tables',0,'columns',0,'primaryKey']],
  ['invalid name',[table('PRIVATE_SENTINEL ')],'invalid_identifier',['tables',0,'tableName']],
  ['duplicate names',[table('private'),table('PRIVATE')],'duplicate_identifier',['tables',1,'tableName']],
  ['dangling reference',[table('private',[column(),column('ref',{primaryKey:false,references:{table:'PRIVATE_SENTINEL',column:'id'}})])],'invalid_reference',['tables',0,'columns',1,'references']],
  ['composite target',[table('child',[column('ref',{references:{table:'parent',column:'a'}})]),table('parent',[column('a'),column('b')])],'unsupported_composite_reference',['tables',0,'columns',0,'references']],
  ['unsupported full key',[table('child',[column('ref',{type:'text',references:{table:'parent',column:'id'}})]),table('parent',[column('id',{type:'text'})])],'unsupported_key_type',['tables',0,'columns',0,'references']],
  ['empty enum',[table('private',[column('status',{type:'enum',enumValues:[]})])],'invalid_enum',['tables',0,'columns',0,'enumValues']],
  ['duplicate enum',[table('private',[column('status',{type:'enum',enumValues:[privateText,privateText]})])],'invalid_enum',['tables',0,'columns',0,'enumValues',1]],
  ['unsafe Unicode',[table('private',[column('status',{type:'enum',enumValues:['\ud800']})])],'unrepresentable_literal',['tables',0,'columns',0,'enumValues',0]],
];
for(const [label,tables,code,path] of actualSqlFailures)for(const dialect of ['postgres','mysql','sqlite'])test(`${dialect} actual renderer failure ${label} has private-safe 422`,async()=>{
  seed('relational_schema',{tables});await expect422(sqlPath(dialect),'relational_schema',dialect,code,path);
});
for(const [label,collections,code,path] of [
  ['shape',null,'invalid_schema',['collections']],['name',[collection('bad$name')],'invalid_identifier',['collections',0,'collectionName']],
  ['duplicate field',[collection('private',[field('__proto__'),field('__proto__')])],'duplicate_identifier',['collections',0,'fields',1,'name']],
  ['reference',[collection('private',[field('ref',{type:'objectId',relation:{kind:'reference',targetEntityId:privateText}})])],'invalid_reference',['collections',0,'fields',0,'relation']],
  ['enum',[collection('private',[field('status',{type:'enum',enumValues:[]})])],'invalid_enum',['collections',0,'fields',0,'enumValues']],
  ['Unicode',[collection('private',[field('status',{type:'enum',enumValues:['\udfff']})])],'unrepresentable_literal',['collections',0,'fields',0,'enumValues',0]],
])test(`actual Mongo failure ${label} has null dialect and exact 422`,async()=>{
  seed('document_schema',{collections});await expect422(mongoPath,'document_schema',null,code,path);
});

test('the typed boundary supports exactly the frozen vocabulary; later capabilities use synthetic fixtures only',async()=>{
  assert.deepEqual(SCHEMA_EXPORT_REASONS,['invalid_schema','invalid_identifier','duplicate_identifier','invalid_reference','unsupported_composite_reference','unsupported_key_type','key_limit_exceeded','invalid_enum','unrepresentable_literal','constraint_name_exhausted']);
  for(const code of SCHEMA_EXPORT_REASONS){sqlFailure=new SchemaRenderError(code,[]);await expect422(sqlPath('postgres'),'relational_schema','postgres',code,[]);}
});
test('actual R1 constraint-symbol exhaustion maps safely without iterating an unbounded allocation',async()=>{
  try{constraintSymbol(['pk',privateText,['private']],()=> '0'.repeat(64),36n**40n);assert.fail();}catch(error){assert.ok(error instanceof RelationalNameError);sqlFailure=error;}
  await expect422(sqlPath('mysql'),'relational_schema','mysql','constraint_name_exhausted',[]);
});
for(const [label,failure] of [
  ['programming error',new TypeError(privateText)],['duck-typed reason',Object.assign(new Error(privateText),{code:'invalid_enum',path:['tables']})],
  ['incidental driver code',Object.assign(new Error(privateText),{code:'42703'})],
  ['unknown code',new SchemaRenderError('unknown-private-code',[])],['private path',new SchemaRenderError('invalid_reference',['tables',0,privateText])],
  ['negative index',new SchemaRenderError('invalid_reference',['tables',-1])],['fractional index',new SchemaRenderError('invalid_reference',['tables',0.5])],
  ['invalid structural path',new SchemaRenderError('invalid_reference',['tables','name'])],['wrong domain class',new mongoRenderer.DocumentRenderError('invalid_enum',[])],
])test(`${label} remains sanitized 500 rather than an invented validation failure`,async()=>{
  sqlFailure=failure;const before=copy(state),response=await request(sqlPath('postgres'));assert.equal(response.status,500);assert.deepEqual(response.data,{error:'internal_error'});errorHeaders(response);assert.deepEqual(state,before);
});
test('unrecognized Mongo programming errors are sanitized 500 too',async()=>{
  mongoFailure=new Error(privateText);const response=await request(mongoPath);assert.equal(response.status,500);assert.deepEqual(response.data,{error:'internal_error'});errorHeaders(response);
});
test('invalid internal scope and issue paths fail closed and immutable bodies cannot be changed after validation',()=>{
  for(const args of [['private',null,'invalid_schema',[]],['document_schema','postgres','invalid_schema',[]],['relational_schema','bad','invalid_schema',[]]])assert.throws(()=>new SchemaExportError(...args));
  const path=['tables',0,'columns',1,'references','column'],error=new SchemaExportError('relational_schema','postgres','invalid_reference',path);
  path[5]=privateText;assert.equal(error.body.details.issues[0].path[5],'column');assert.ok(Object.isFrozen(error.body.details.issues[0].path));
});

test('first issue is deterministic across shape, name, reference and enum phases',async()=>{
  seed('relational_schema',{tables:[table('private',[column('enum',{type:'enum',enumValues:[]}),column('ref',{primaryKey:false,references:{table:'absent',column:'id'}})])]});
  await expect422(sqlPath('postgres'),'relational_schema','postgres','invalid_reference',['tables',0,'columns',1,'references']);
  const tables=state.records.get('relational_schema').record.tables;tables[0].tableName='invalid ';seed('relational_schema',{tables});
  await expect422(sqlPath('postgres'),'relational_schema','postgres','invalid_identifier',['tables',0,'tableName']);
  delete tables[0].columns[1].nullable;seed('relational_schema',{tables});
  await expect422(sqlPath('postgres'),'relational_schema','postgres','invalid_schema',['tables',0,'columns',1,'nullable']);
});
for(const [label,path,status,code] of [
  ['dialect',sqlPath('invalid'),400,'invalid_dialect'],['duplicate dialect',sqlPath('postgres')+'&dialect=mysql',400,'invalid_dialect'],
  ['tracked mode',sqlPath('postgres')+'&freshness=bad',400,'invalid_request'],['export inspection',sqlPath('postgres')+'&includeStale=true',400,'invalid_request'],
  ['inspection session',`/maps/${mapId}/relational-schema?freshness=tracked&includeStale=true`,401,'session_required'],
])test(`existing ${label} error precedes renderer 422`,async()=>{
  sqlFailure=new RelationalEnumError('invalid_enum',[]);const response=await request(path);assert.equal(response.status,status);assert.equal(response.data.error,code);assert.equal(renderCalls,0);errorHeaders(response);
});
test('owner-only inspection and shared-link reads retain existing access behavior',async()=>{
  seed('relational_schema',{tables:[table('invalid ')]});
  const denied=await request(`/maps/${mapId}/relational-schema?freshness=tracked&includeStale=true`,{actor:other});assert.equal(denied.status,404);assert.equal(renderCalls,0);
  const saved=await request(`/maps/${mapId}/relational-schema?freshness=tracked&includeStale=true`,{actor:owner});assert.equal(saved.status,200);assert.ok(saved.data.tables);
  const shared=await request(`/maps/${mapId}/relational-schema?freshness=tracked`);assert.equal(shared.status,200);assert.equal(shared.data.isCurrent,true);
  await expect422(sqlPath('postgres'),'relational_schema','postgres','invalid_identifier',['tables',0,'tableName']);
  const unchanged=await request(`/maps/${mapId}/relational-schema?freshness=tracked`);assert.deepEqual(unchanged.data,shared.data,'render failure is not saved provenance staleness');
});
for(const reason of ['source_changed','payload_changed','provenance_unknown','generator_changed'])test(`S5 ${reason} still blocks exports before rendering`,async()=>{
  const row=state.records.get('relational_schema');
  if(reason==='source_changed')row.provenance.input_fingerprint='different';if(reason==='payload_changed')row.provenance.payload_fingerprint='different';
  if(reason==='provenance_unknown')row.provenance=null;if(reason==='generator_changed')row.provenance.generator_version='old';
  sqlFailure=new SchemaRenderError('invalid_enum',[]);const response=await request(sqlPath('postgres'));assert.equal(response.status,409);assert.equal(response.data.error,'artifact_stale');assert.equal(response.data.freshness.reason,reason);assert.equal(renderCalls,0);errorHeaders(response);
});
for(const [label,mutate,status,code] of [
  ['missing map',()=>{state.missing=true;},404,'not_found'],['missing artifact',()=>state.records.delete('relational_schema'),404,'not_found'],
  ['incoherent revision',()=>{state.notReady=true;},503,'revision_not_ready'],['missing safety schema',()=>{state.safetyFailure=true;},503,'artifact_safety_not_ready'],
])test(`existing ${label} error precedes renderer work`,async()=>{
  mutate();sqlFailure=new SchemaRenderError('invalid_enum',[]);const response=await request(sqlPath('postgres'));assert.equal(response.status,status);assert.equal(response.data.error,code);assert.equal(renderCalls,0);errorHeaders(response);
});
test('HEAD and alternate-case export URLs use the same boundary without success headers or unchecked fall-through',async()=>{
  seed('relational_schema',{tables:[table('invalid ')]});const response=await request(sqlPath('postgres').split('?')[0].toUpperCase()+'?dialect=postgres',{method:'HEAD'});
  assert.equal(response.status,422);assert.equal(response.text,'');errorHeaders(response);
});
test('successful exports remain one coherent snapshot if live state changes while rows are read',async()=>{
  const row=copy(state.records.get('relational_schema'));let changed=false;
  onRows=()=>{if(changed)return;changed=true;state.map.current_revision=2;state.map.data.dataModel.entities.push({id:'new',name:'New',fields:[]});state.records.delete('relational_schema');};
  const response=await request(sqlPath('sqlite'));assert.equal(response.status,200);assert.equal(response.headers['x-mappr-current-revision'],'1');
  assert.equal(response.headers['x-mappr-artifact-generation'],row.generation_id);assert.equal(response.text,sqlRenderer.renderRelationalSchema(row.record.tables,'sqlite'));
  assert.ok(queries.includes('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'));assert.ok(queries.includes('ROLLBACK'));
});
test('existing app mounts the guard ahead of legacy unchecked render routes',()=>{
  const source=readFileSync(new URL('../../src/app.ts',import.meta.url),'utf8');
  assert.ok(source.indexOf('app.use(artifactReadMiddleware)')<source.indexOf('app.use(relationalSchemaRouter)'));
  assert.ok(source.indexOf('app.use(artifactReadMiddleware)')<source.indexOf('app.use(documentSchemaRouter)'));
});

test('DB schema frontend export fixture bundle records real guarded renderer/error responses',async()=>{
  const bundle={fixtureVersion:1,evidence:'Actual offline guarded HTTP captures; real R1–R5 renderers and middleware, read-only mocked PostgreSQL. Typed injections explicitly labeled.',scenarios:[],frontendNegativeInputs:[]};
  async function capture(id,mode,path,status,setup){
    const result=await request(path);assert.equal(result.status,status,result.text);
    bundle.scenarios.push({scenarioId:id,artifactMode:mode,sequence:{reset:true,syntheticSetup:setup},request:{method:'GET',path,headers:{}},
      response:{status:result.status,headers:Object.fromEntries(['content-type','cache-control','vary','x-mappr-render-fingerprint','x-mappr-current-revision','x-mappr-artifact-generation']
        .filter(key=>result.headers[key]!==undefined).map(key=>[key,result.headers[key]])),body:result.data??result.text},
      expected:{validation:status===200?'accepted':'rejected',downloadAllowed:status===200}});
  }
  for(const dialect of ['postgres','mysql','sqlite']){reset();await capture(`export.sql.${dialect}.success`,'relational_schema',sqlPath(dialect),200,'Valid synthetic UUID PK table.');}
  reset();await capture('export.mongo.success','document_schema',mongoPath,200,'Valid synthetic collection.');
  for(const[label,tables,code,path]of actualSqlFailures){reset();seed('relational_schema',{tables});await capture(`export.sql.actual.${label.replaceAll(' ','_')}`,'relational_schema',sqlPath('postgres'),422,`Actual renderer failure ${code}; no injected error.`);}
  for(const code of SCHEMA_EXPORT_REASONS){reset();sqlFailure=new SchemaRenderError(code,[]);await capture(`export.sql.typed.${code}`,'relational_schema',sqlPath('mysql'),422,
    'Synthetic trusted typed boundary error. Not evidence that this renderer currently produces this reason or that native capacity was exceeded.');}
  for(const[code,collections]of [
    ['invalid_identifier',[collection('bad$name')]],['duplicate_identifier',[collection('records',[field('__proto__'),field('__proto__')])]],
    ['invalid_reference',[collection('records',[field('ref',{type:'objectId',relation:{kind:'reference',targetEntityId:'missing'}})])]],
    ['invalid_enum',[collection('records',[field('status',{type:'enum',enumValues:[]})])]],
  ]){reset();seed('document_schema',{collections});await capture(`export.mongo.actual.${code}`,'document_schema',mongoPath,422,'Actual Mongo renderer failure.');}
  for(const[label,error]of [['unexpected',new TypeError('synthetic private diagnostic')],['unknown_reason',new SchemaRenderError('unknown_reason',[])],
    ['malformed_path',new SchemaRenderError('invalid_reference',['RAW_PRIVATE_NAME'])],['duck_typed',Object.assign(new Error('synthetic'),{code:'invalid_enum',path:[]})]]){
    reset();sqlFailure=error;await capture(`export.internal.${label}`,'relational_schema',sqlPath('postgres'),500,'Injected unexpected/untrusted internal failure must remain sanitized 500.');
  }
  for(const reason of ['source_changed','payload_changed','provenance_unknown']){reset();const row=state.records.get('relational_schema');
    if(reason==='source_changed')row.provenance.input_fingerprint='different';if(reason==='payload_changed')row.provenance.payload_fingerprint='different';if(reason==='provenance_unknown')row.provenance=null;
    await capture(`export.s5.${reason}`,'relational_schema',sqlPath('postgres'),409,'S5 safety failure precedes rendering.');}
  // Deliberately NOT claimed as backend captures: hostile/malformed 422 bodies
  // are consumer robustness inputs from the already accepted frontend policy.
  for(const[scenarioId,body,contentType]of [['unknown_reason',{error:'artifact_not_exportable',reason:'unknown'},'application/json'],
    ['null_body',null,'application/json'],['array_body',[],'application/json'],['non_json','<html>failure</html>','text/html'],
    ['malicious_message',{error:'artifact_not_exportable',reason:'invalid_enum',message:'UNTRUSTED_SENTINEL'},'application/json']]){
    bundle.frontendNegativeInputs.push({scenarioId,evidence:'Synthetic frontend robustness input; NOT emitted by backend.',response:{status:422,headers:{'content-type':contentType},body},
      expected:{message:'The saved schema cannot be exported faithfully.',downloadAllowed:false,cachePromotionAllowed:false,automaticRegenerationAllowed:false}});
  }
  const url=new URL('../fixtures/db-schema-export-contract.json',import.meta.url);
  if(process.env.MAPPR_DB_SCHEMA_WRITE_FIXTURES==='true')writeFileSync(url,JSON.stringify(bundle,null,2)+'\n');
  assert.deepEqual(JSON.parse(readFileSync(url,'utf8')),bundle);
  for(const scenario of bundle.scenarios.filter(s=>s.response.status>=400))assert.equal(scenario.response.headers['x-mappr-render-fingerprint'],undefined);
  reset();console.log(`DB schema export captures=${bundle.scenarios.length}; frontend-only negatives=${bundle.frontendNegativeInputs.length}`);
});
