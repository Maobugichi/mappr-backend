import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { parseSchemaJson } from '../../src/services/schemaJson.ts';
import { reconcileReadmeR8DiffHeaders } from '../fixtures/readme-r8-http-compatibility.mjs';

const base = new URL('../fixtures/', import.meta.url);
const json = value => JSON.stringify(value, null, 2) + '\n';
const sha = text => createHash('sha256').update(text).digest('hex');
const copy = value => structuredClone(value);
const normalize = (value, identities = new Map()) => {
  if (typeof value === 'string') return value.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, id => {
    if (!identities.has(id)) identities.set(id,`<uuid:${identities.size}>`); return identities.get(id);
  })
    .replace(/\b[0-9a-f]{64}\b/g, '<fingerprint>').replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g, '<timestamp>');
  if (Array.isArray(value)) return value.map(item=>normalize(item,identities));
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key,item]) => [key,normalize(item,identities)])) : value;
};
const tokenTree = text => JSON.parse(text, (_key,value,context) => typeof value === 'number' ? { numericToken: context.source } : value);
const at = (value,path) => path.reduce((next,key) => next[key],value);

// Test-only adapter to the existing shared transaction/provider/HTTP fixture.
// No second application engine or successful response constructor lives here.
export async function captureSchemaContract(t, f) {
  const write = process.env.MAPPR_DB_SCHEMA_WRITE_FIXTURES === 'true';
  const priorUrl=new URL('db-schema-numeric-loss-v1.json',base);
  if(write&&!existsSync(priorUrl)){
    const prior=JSON.parse(readFileSync(new URL('db-schema-contract.json',base),'utf8'));
    const examples=prior.scenarios.filter(s=>/\.(numeric_tracked_before|numeric_preview|numeric_apply)$/.test(s.scenarioId)).map(s=>{
      const {rawTextFile,rawTextSha256,...response}=s.response;
      return {...s,response,originalRawResponseText:readFileSync(new URL(rawTextFile,base),'utf8'),originalRawSha256:rawTextSha256,
        expected:{validation:'historical_negative_precision_loss',acceptableCurrentBackendBehavior:false}};
    });
    writeFileSync(priorUrl,json({fixtureVersion:1,evidence:'Original pre-remediation v1 HTTP captures, retained as NEGATIVE regression evidence only.',examples}));
  }
  const captured = { fixtureVersion: 2, contractVersion: 1,
    evidence: 'Actual offline HTTP captures: real backend middleware, routes, validators and engine; mocked PostgreSQL and AI. Availability injected only in this test.',
    relatedFixtures: { exports:'db-schema-export-contract.json',conformance:'db-schema-conformance.json',referenceManifest:'db-schema-reference-manifest.json',historicalNumericNegatives:'db-schema-numeric-loss-v1.json' },
    certification: 'BACKEND_WIRE_FIDELITY_VERIFIED_OFFLINE_CLIENT_PARSING_REQUIRED', transport: { session: 'Established synthetic owner session supplied privately by the test; cookie and Set-Cookie omitted.',
      jsonDecoding:'Use lossless JSON parsing for the bundle and raw response bodies. Ordinary response.json() is insufficient.' },
    scenarios: [], numericEvidence: [] };
  let active, output, source, kind, sequence, prior, resetState, sequenceIndex = 0;
  const rawTexts = new Map();
  const reset = (mode, options = {}) => {
    kind = mode; source = f.schemaFixture(mode, options); output = source.record[f.schemaRoot(mode)].length ? f.schemaOutput(mode,source.record) : {operations:[]};
    active = f.allowance(t, async () => { if (output instanceof Error) throw output; return copy(output); }).e;
    resetState={canonicalFixture:'db-schema-r7.json#/system',relationalFixture:'relational-r1.json#/tables',
      documentFixture:'document-r4.json#specialCollection+generatedCollections',overrides:copy(options),clock:'2026-11-10T12:00:00.000Z',
      instructions:'Fresh synthetic map/history, owner session, verified generation; see the test-only schemaFixture helper. Mutations between requests are documented in scenario names and capture source.'};
    sequence = `${mode}-${++sequenceIndex}`; prior = null; return source;
  };
  const forwarding = { preview: (...args) => active.preview(...args), apply: (...args) => active.apply(...args), reject: (...args) => active.reject(...args) };
  const server = f.createApp({ changesRouter: f.createChangesRouter({ engine: forwarding, assertAvailable: () => {} }) }).listen(0,'127.0.0.1');
  await once(server,'listening'); t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
  async function capture(name, method, suffix, body, status, key, { raw = false, compatibility = 'implemented_shape', setup = undefined } = {}) {
    const scenarioId = `${kind}.${name}`, path = `/maps/${f.mapA}${suffix}`;
    const headers = { Origin: process.env.FRONTEND_ORIGIN, ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...(key ? { 'Idempotency-Key': key } : {}) };
    const response = await new Promise((resolve,reject) => {
      const req = http.request({ hostname:'127.0.0.1',port:server.address().port,path,method,
        headers: { ...headers, Cookie: `mappr_anon=${f.actor}.${createHmac('sha256',process.env.COOKIE_SECRET).update(f.actor).digest('hex')}` } },res => {
        const chunks=[]; res.on('data',part=>chunks.push(part)); res.on('error',reject);
        res.on('end',()=>{ const text=Buffer.concat(chunks).toString('utf8'); resolve({ status:res.statusCode, headers:Object.fromEntries(
          ['content-type','cache-control','vary','idempotency-replayed','retry-after','x-mappr-current-revision','x-mappr-artifact-generation','x-mappr-render-fingerprint']
            .filter(key=>res.headers[key]!==undefined).map(key=>[key,res.headers[key]])),body:parseSchemaJson(text),text }); });
      }); req.setTimeout(10000,()=>req.destroy(new Error('Offline schema fixture HTTP timeout')));req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));
    });
    assert.equal(response.status,status,scenarioId+': '+response.text);
    const { text,...wire }=response;
    const entry={ scenarioId,artifactMode:kind,sequence:{ id:sequence,reset:prior===null,afterScenarioId:prior,...(prior===null?{resetState}:{}),
      ...(setup ? { syntheticSetup:setup } : {}) },request:{ method,path,headers,...(body===undefined?{}:{body}) },response:wire,
      expected:{ validation:status<400?'accepted':'rejected',compatibility } };
    if(raw){const filename=`db-schema-raw/${scenarioId}.json`;entry.response.rawTextFile=filename;entry.response.rawTextSha256=sha(text);rawTexts.set(filename,text);}
    captured.scenarios.push(entry);prior=scenarioId;return response;
  }
  const preview=(name,revision=1,status=201,key=randomUUID(),options)=>capture(name,'POST','/changes/preview',f.schemaRequest(kind,revision),status,key,options);
  const route=()=>kind==='relational_schema'?'relational-schema':'document-schema';
  const get=(name,options)=>capture(name,'GET',`/${route()}?freshness=tracked`,undefined,200,undefined,options);
  const apply=(name,p,revision=1,options,status=200)=>capture(name,'POST',`/changes/${p.body.proposalId}/apply`,{approved:true,expectedBaseRevision:revision},status,undefined,options);
  const model=mode=>mode==='relational_schema'?f.RelationalTableSchema:f.DocumentCollectionSchema;
  const domain=()=>f.schemaDomain(kind),root=()=>f.schemaRoot(kind);

  for(const mode of ['relational_schema','document_schema']){
    reset(mode,{revision:2,version:1,sourceRevision:1});await get('tracked_fresh_older_source');
    // One complete delta exercises add/update/remove, not disconnected hand-built examples.
    const old=source.record[root()], remove=model(mode).parse(old[1]);
    // SQL projects is referenced by the join, so remove the join instead.
    const removed=mode==='relational_schema'?old[2].entityId:remove.entityId;
    const added=model(mode).parse(old[1]);added.entityId='new';
    if(mode==='relational_schema')added.tableName='new_records';else added.collectionName='new_records';
    output.operations.push({op:'remove_item',collection:domain()+'.'+root(),key:removed},
      {op:'upsert_item',collection:domain()+'.'+root(),value:added});
    const key=randomUUID(),p=await preview('preview_add_update_remove',2,201,key),again=await preview('preview_ready_replay',2,201,key);
    assert.deepEqual(again.body,p.body);assert.equal(again.headers['idempotency-replayed'],'true');
    const delta=p.body.diff[domain()];assert.equal(delta[root()].added.length,1);assert.equal(delta[root()].removed.length,1);assert.equal(delta[root()].changed.length,1);
    const receipt=await apply('apply_complete',p,2);await get('tracked_after_apply');
    const replay=await apply('apply_original_replay',p,2);assert.deepEqual(replay.body,receipt.body);
    await capture('history_adjacent','GET','/diff?from=2&to=3',undefined,200);
    f.advanceApiRevision();f.seedTracked(mode,{[root()]:copy(old),version:4});f.db.clock=new Date(+f.db.clock+3600000);
    const later=await apply('apply_replay_after_revision_regeneration_expiry',p,2,{setup:'Advance canonical revision with unchanged data, replace selected generation, advance fixture clock beyond expiry.'});
    assert.deepEqual(later.body,receipt.body);
    assert.deepEqual((await preview('preview_original_replay_after_apply_expiry',2,201,key)).body,p.body);

    reset(mode,{[f.schemaRoot(mode)]:[]});await get('tracked_generated_empty');
    const value=model(mode).parse(mode==='relational_schema'?f.schemaRelational.tables[0]:f.schemaDocument.specialCollection);
    output={operations:[{op:'upsert_item',collection:domain()+'.'+root(),value}]};await preview('preview_generated_empty');

    reset(mode);const q=await preview('preview_for_reject');f.advanceApiRevision();
    const rejected=await capture('reject_original_base','POST',`/changes/${q.body.proposalId}/reject`,{rejected:true,expectedBaseRevision:1},200);
    assert.deepEqual((await capture('reject_replay','POST',`/changes/${q.body.proposalId}/reject`,{rejected:true,expectedBaseRevision:1},200)).body,rejected.body);

    for(const [name,mutate] of [
      ['missing',()=>f.db.trackedArtifacts.set(mode,[])],['unverified',row=>row.provenance=null],
      ['stale',row=>row.provenance.input_fingerprint='0'.repeat(64)],
      ['generation_identity',row=>row.generation_id='invalid-generation'],
      ['legacy',row=>{if(mode==='relational_schema')row.record.tables[0].columns[0].nullable=true;else row.record.collections[0].fields.find(field=>field.name==='_id').type='string';f.rehashApi(row);}]
    ]){const row=reset(mode);mutate(row);if(name==='legacy')await get('tracked_readable_edit_ineligible',{compatibility:'readable_but_edit_ineligible'});await preview(`preview_base_${name}`,1,409);}
    reset(mode);await preview('preview_revision_conflict',2,409);
    reset(mode);let conflict=await preview('preview_for_revision_conflict');f.advanceApiRevision();await apply('apply_revision_conflict',conflict,1,undefined,409);
    reset(mode);conflict=await preview('preview_for_head_conflict');f.seedTracked(mode,{[root()]:copy(source.record[root()])});await apply('apply_head_conflict',conflict,1,undefined,409);
    reset(mode);conflict=await preview('preview_for_source_conflict');source.provenance.source_revision=0;await apply('apply_source_binding_conflict',conflict,1,undefined,409);
    reset(mode);output=new Error('Synthetic provider failure: no prompt or customer data');await preview('preview_provider_failure',1,502);
    reset(mode);output={operations:[{op:'set_field',path:'dataModel.entities',value:[]}]};await preview('preview_invalid_candidate',1,422);
    reset(mode);output={operations:[{op:'upsert_item',collection:domain()+'.'+root(),value:model(mode).parse(source.record[root()][0])}]};await preview('preview_noop',1,422);
    reset(mode);for(let i=0;i<2;i++)f.db.usage.push({actorId:f.actor,createdAt:f.db.clock});await preview('preview_daily_allowance',1,429);
    reset(mode);for(let i=0;i<200;i++)f.db.usage.push({actorId:f.stranger,createdAt:f.db.clock});await preview('preview_global_capacity',1,503);

    // Complete numeric evidence at every public boundary, plus exact simulated
    // source and stored receipt evidence. No native JSONB normalization claimed.
    reset(mode);const probeText='{"pair":[9007199254740992,9007199254740993],"negative":[-9007199254740992,-9007199254740993],"decimal":[0.123456789012345678901,0.123456789012345678902],"exponents":[1e3,1.0000000000000001e+0,9.007199254740993e15],"nested":[{"values":[9007199254740993,-9007199254740993]}]}';
    rawTexts.set('db-schema-raw/numeric-source.json',probeText);
    const child=mode==='relational_schema'?'columns':'fields';
    source.record[root()][0].numericProbe=null;source.record[root()][0][child][1].numericProbe=null;
    if(mode==='relational_schema')source.record.tables[2].columns[0].references.numericProbe=null;
    else source.record.collections[0].fields.push({name:'team_ref',type:'objectId',required:false,enumValues:null,relation:{kind:'reference',targetEntityId:'team',numericProbe:null}});
    source.payload_text=JSON.stringify(source.record).replaceAll('"numericProbe":null','"numericProbe":'+probeText);
    source.record=JSON.parse(source.payload_text);source.provenance.payload_fingerprint=f.trackedDigest(source.payload_text);
    Object.assign(f.db.artifactGenerations.get(source.generation_id),{payload_text:source.payload_text,payload:copy(source.record),payload_fingerprint:source.provenance.payload_fingerprint});
    output=f.schemaOutput(mode,source.record);
    const tokens=tokenTree(probeText),sourceProbe=at(tokenTree(source.payload_text),[root(),0,'numericProbe']);assert.deepEqual(sourceProbe,tokens);
    const checks=[];
    const check=(boundary,response,path,expectedExact)=>{
      const emitted=at(tokenTree(response.text),path),decoded=at(JSON.parse(response.text),path);
      const exact=JSON.stringify(emitted)===JSON.stringify(tokens);assert.equal(exact,expectedExact,boundary);
      assert.equal(decoded.pair[0],decoded.pair[1]);assert.equal(decoded.negative[0],decoded.negative[1]);
      const prefix=path.slice(0,-3),locations=[path,[...prefix,root(),0,child,1,'numericProbe'],
        mode==='relational_schema'?[...prefix,'tables',2,'columns',0,'references','numericProbe']
          :[...prefix,'collections',0,'fields',source.record.collections[0].fields.length-1,'relation','numericProbe']];
      const emittedTokensByLocation=locations.map(location=>({path:location,tokens:at(tokenTree(response.text),location)}));
      for(const location of emittedTokensByLocation)assert.equal(JSON.stringify(location.tokens)===JSON.stringify(tokens),expectedExact,boundary+' nested/link metadata');
      checks.push({boundary,scenarioId:`${mode}.${boundary}`,path,sourceTokens:tokens,emittedTokens:emitted,
        emittedTokensByLocation,exactSourceTokensOnWire:exact,ordinaryResponseJsonCollapsesDistinctValues:true});
    };
    const numericOptions={raw:true,compatibility:'exact_wire_tokens_preserved_lossless_client_parsing_required'};
    check('numeric_tracked_before',await get('numeric_tracked_before',numericOptions),[root(),0,'numericProbe'],true);
    const nkey=randomUUID(),np=await preview('numeric_preview',1,201,nkey,numericOptions);
    check('numeric_preview',np,['diff',domain(),'before',root(),0,'numericProbe'],true);
    check('numeric_preview_replay',await preview('numeric_preview_replay',1,201,nkey,numericOptions),['diff',domain(),'after',root(),0,'numericProbe'],true);
    const nr=await apply('numeric_apply',np,1,numericOptions);check('numeric_apply',nr,[domain(),root(),0,'numericProbe'],true);
    check('numeric_apply_replay',await apply('numeric_apply_replay',np,1,numericOptions),[domain(),root(),0,'numericProbe'],true);
    check('numeric_tracked_after',await get('numeric_tracked_after',numericOptions),[root(),0,'numericProbe'],true);
    const historyOptions={raw:true,compatibility:'wire_tokens_preserved_but_response_json_is_lossy'};
    check('numeric_history_adjacent',await capture('numeric_history_adjacent','GET','/diff?from=1&to=2',undefined,200,undefined,historyOptions),['diff',domain(),'after',root(),0,'numericProbe'],true);
    output={summary:'Canonical edit alongside exact numeric schema history'};
    const canonical=await capture('numeric_wide_canonical_preview','POST','/changes/preview',{
      instruction:'Clarify the product summary.',context:{activeView:'overview',selectedTarget:null},expectedBaseRevision:2},201,randomUUID());
    await apply('numeric_wide_canonical_apply',canonical,2);
    check('numeric_history_wide',await capture('numeric_history_wide','GET','/diff?from=1&to=3',undefined,200,undefined,historyOptions),[domain()+'Events',0,'diff','before',root(),0,'numericProbe'],true);
    f.seedTracked(mode,{[root()]:[],version:3});f.db.clock=new Date(+f.db.clock+3600000);
    const oldReceipt=await apply('numeric_apply_replay_after_revision_regeneration_expiry',np,1,numericOptions);
    check('numeric_apply_replay_after_revision_regeneration_expiry',oldReceipt,[domain(),root(),0,'numericProbe'],true);
    assert.deepEqual(oldReceipt.body,nr.body);
    const proposal=f.db.proposals.get(np.body.proposalId),stored=at(tokenTree(proposal.apply_receipt_text),[domain(),root(),0,'numericProbe']);
    assert.deepEqual(stored,tokens);
    captured.numericEvidence.push({artifactMode:mode,sourceTextFile:'db-schema-raw/numeric-source.json',
      sourceEvidence:'Synthetic exact artifact source and immutable capture; PostgreSQL JSONB normalization/roundtrip is unverified.',
      savedSourceProbeTokens:at(tokenTree(proposal.request_payload._schemaArtifact.recordText),[root(),0,'numericProbe']),
      simulatedStoredApplyReceiptTokens:stored,checks});
    // No private proposal evidence is exported, only this token-value probe.
  }
  // Mixed fixture uses actual schema commits and API/canonical commits, not
  // historical events manufactured from current heads.
  reset('relational_schema');let p=await preview('mixed_preview_relational');await apply('mixed_apply_relational',p);
  kind='document_schema';source=f.seedTracked(kind,{collections:[copy(f.schemaDocument.specialCollection),...copy(f.schemaDocument.generatedCollections)]});
  output=f.schemaOutput(kind,source.record);p=await preview('mixed_preview_document',2);await apply('mixed_apply_document',p,2);
  f.db.clock=new Date(+f.db.clock+86400000); // A new synthetic quota day for the third Preview.
  kind='api_contract';const endpoint={...f.ApiEndpointSchema.parse(f.apiEndpoint()),featureIds:[],entityIds:[]};f.seedTracked(kind,{endpoints:[endpoint]});
  output={operations:[f.apiUp({...endpoint,summary:'Mixed reviewed API endpoint'})]};
  p=await capture('mixed_preview_api','POST','/changes/preview',f.apiRequest(3),201,randomUUID());await apply('mixed_apply_api',p,3);
  kind='overview';output={summary:'Canonical summary in mixed schema history'};
  p=await capture('mixed_preview_canonical','POST','/changes/preview',{
    instruction:'Clarify the product summary.',context:{activeView:'overview',selectedTarget:null},expectedBaseRevision:4},201,randomUUID());
  await apply('mixed_apply_canonical',p,4);
  kind='relational_schema';const mixed=await capture('mixed_history_all','GET','/diff?from=1&to=5',undefined,200);
  assert.equal(mixed.body.diff.product.summary.length,1);
  assert.deepEqual(mixed.body.relationalSchemaEvents.map(event=>event.revision),[2]);
  assert.deepEqual(mixed.body.documentSchemaEvents.map(event=>event.revision),[3]);
  assert.deepEqual(mixed.body.apiContractEvents.map(event=>event.revision),[4]);

  const serialized=json(captured);
  for(const secret of ['_schemaArtifact','canonicalText','recordText','headToken','mappr_anon','"Cookie":','"set-cookie":','private-sentinel'])assert.equal(serialized.includes(secret),false,'Fixture leak: '+secret);
  assert.equal(new Set(captured.scenarios.map(s=>s.scenarioId)).size,captured.scenarios.length);
  const bundleUrl=new URL('db-schema-contract.json',base);
  if(write){mkdirSync(new URL('db-schema-raw/',base),{recursive:true});for(const[file,text]of rawTexts)writeFileSync(new URL(file,base),text);writeFileSync(bundleUrl,serialized);}
  const stored=parseSchemaJson(readFileSync(bundleUrl,'utf8'));
  if(!write)for(const historical of stored.scenarios){const current=captured.scenarios.find(item=>item.scenarioId===historical.scenarioId);reconcileReadmeR8DiffHeaders(historical.response,current.response,historical.request.path);}
  assert.deepEqual(normalize(stored),normalize(captured));
  for(const[file,text]of rawTexts){const existing=readFileSync(new URL(file,base),'utf8');assert.equal(normalize(existing),normalize(text));}
  console.log(`DB schema captured scenarios=${captured.scenarios.length}; raw files=${rawTexts.size}; numeric boundaries=${captured.numericEvidence.reduce((n,e)=>n+e.checks.length,0)}`);
  f.assertReleased();
}
