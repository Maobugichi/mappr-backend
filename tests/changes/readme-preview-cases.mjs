import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import { once } from 'node:events';
import { digest, inputFingerprint, generatorVersion, ARTIFACT_POLICY } from '../../src/services/artifacts/registry.ts';
import { cloneSchemaJson, parseSchemaJson, schemaJsonEqual } from '../../src/services/schemaJson.ts';
import { createReadmeProvider } from '../../src/services/changes/provider.ts';
import { README_REAFFIRM_INSTRUCTION, README_REAFFIRM_PROCESSOR, README_CONTENT_PROCESSOR, parseReadmePreviewRequest } from '../../src/services/changes/readmePreviewPolicy.ts';
import { assertChangesAvailable } from '../../src/services/changes/availability.ts';
import { stageReadmeReview } from '../fixtures/readme-review-evidence.mjs';

const copy=v=>structuredClone(v),deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
const overview=value=>({op:'set_field',path:'readme.overview',value});
const rawSteps='[{"description":"Duplicate","command":null,"privateExtra":{"n":9007199254740993,"negative":-9007199254740993,"decimal":0.123456789012345678901,"exponent":1.234567890123456789e30},"__proto__":{"literal":true}},{"description":"Duplicate","command":"","privateExtra":{"n":9007199254740992}}]';
export function registerReadmePreviewTests(test,f){
  const db=()=>f.getDb(),calls=[];
  function seed(mapId=f.mapA,{steps=rawSteps,old=false}={}){
    const map=db().maps.get(mapId),version=map.current_revision,id=randomUUID(),generation_id=randomUUID();
    const record={id,map_id:mapId,version,overview:'Saved intro',getting_started:[],created_at:db().clock.toISOString(),updated_at:db().clock.toISOString()};
    const payload_text=JSON.stringify(record).replace('"getting_started":[]','"getting_started":'+steps),marker=old?'readme:s5a-1':generatorVersion('readme');
    const provenance={id:generation_id,map_id:mapId,artifact_type:'readme',storage_key:String(version),origin:'generated',parent_id:null,source_revision:version,
      generator_version:marker,dependency_policy:ARTIFACT_POLICY,input_fingerprint:digest(JSON.stringify([ARTIFACT_POLICY,marker,JSON.stringify(map.data)])),payload_fingerprint:digest(payload_text),published_at:db().clock.toISOString()};
    const row={record:JSON.parse(payload_text),payload_text,generation_id,provenance};
    db().trackedArtifacts.set('readme',[row,...(db().trackedArtifacts.get('readme')??[]).filter(r=>r.record.map_id!==mapId||r.record.version!==version)]);
    db().artifactGenerations.set(generation_id,{...provenance,payload:JSON.parse(payload_text)});return row;
  }
  function advance(mapId=f.mapA,change=()=>{}){const map=db().maps.get(mapId);change(map.data);map.current_revision++;db().history.push({map_id:mapId,version:map.current_revision,data:copy(map.data),created_at:db().clock});}
  function fresh(options={}){f.reset();calls.length=0;return seed(f.mapA,options);}
  function stale(){const row=fresh();advance(f.mapA,s=>{s.product.summary='Changed current summary';});return row;}
  function request(mapId=f.mapA,reaffirm=false){return{instruction:reaffirm?README_REAFFIRM_INSTRUCTION:'Shorten the introduction.',context:{activeView:'readme',selectedTarget:null},expectedBaseRevision:db().maps.get(mapId).current_revision,...(reaffirm?{readmeIntent:'reaffirm_source'}:{})};}
  function ledger(){return{recover:async()=>{calls.push('recover');},assertConfigured(){calls.push('configured');},reserve:async()=>{calls.push('reserve');},ready:async()=>{calls.push('ready');},failed:async()=>{calls.push('failed');}};}
  function engine(generate=async()=>({operations:[overview('Changed intro')]}),options={}){return f.engine(generate,{readmePreview:true,admission:ledger(),...options});}
  const preview=(e,input=request(),key=randomUUID(),mapId=f.mapA,actor=f.actor)=>e.preview(mapId,actor,key,input);
  const rejects=(fn,code)=>assert.rejects(fn,error=>error.code===code);
  function state(){return JSON.stringify({maps:db().maps.size,canonical:[...db().maps],history:db().history,artifacts:[...db().trackedArtifacts],generations:[...db().artifactGenerations],usage:db().usage});}
  function committedReview(){
    const rows=db().trackedArtifacts.get('readme'),base=rows.find(r=>r.record.map_id===f.mapA);
    const records=new Map(rows.filter(r=>r.record.map_id===f.mapA).map(r=>[r.record.id,{kind:'readme',row:{...r.record,generation_id:r.generation_id}}]));
    const evidence=db().readmeEvidence.get(f.mapA)??[];
    const adapter={map:db().maps.get(f.mapA),records,generations:db().artifactGenerations,rawReadmeTexts:new Map(),readmeEvidence:evidence,
      get history(){return db().history.filter(r=>r.map_id===f.mapA);},change(edit){advance(f.mapA,edit);},now(){return db().clock;}};
    const staged=stageReadmeReview(adapter,base),{payload,...provenance}=staged.g;
    const row={record:{...staged.row},generation_id:staged.g.id,payload_text:adapter.rawReadmeTexts.get(staged.row.id),provenance};delete row.record.generation_id;
    db().trackedArtifacts.set('readme',[row,...rows]);db().readmeEvidence.set(f.mapA,evidence);return{staged,row};
  }
  async function http(t,e,available=()=>{}){
    const router=f.createChangesRouter({engine:e,assertAvailable:available}),server=f.createApp({changesRouter:router}).listen(0,'127.0.0.1');await once(server,'listening');
    t.after(async()=>{server.closeAllConnections();await new Promise(done=>server.close(done));});
    return async(body=request(),{key=randomUUID(),actor=f.actor,origin=process.env.FRONTEND_ORIGIN,path='/changes/preview',mapId=f.mapA}={})=>{
      const headers={'Content-Type':'application/json',Origin:origin};if(key!==null)headers['Idempotency-Key']=key;
      if(actor)headers.Cookie=`mappr_anon=${actor}.${createHmac('sha256',process.env.COOKIE_SECRET).update(actor).digest('hex')}`;
      const res=await fetch(`http://127.0.0.1:${server.address().port}/maps/${mapId}${path}`,{method:'POST',headers,body:JSON.stringify(body)});
      const text=await res.text();return{status:res.status,headers:res.headers,text,body:JSON.parse(text)};
    };
  }
  test('README R6 default application engine stays unavailable and no Apply or Reject is introduced',async()=>{
    fresh();await rejects(()=>preview(f.engine()),'feature_disabled');assert.equal(db().proposals.size,0);
    const e=engine(),ready=await preview(e),p=ready.response;
    for(const method of ['apply','reject'])await rejects(()=>e[method](f.mapA,f.actor,p.proposalId,{[method==='apply'?'approved':'rejected']:true,expectedBaseRevision:p.baseRevision}),'unsupported_scope');
    assert.equal(db().proposals.get(p.proposalId).state,'ready');f.assertReleased();
  });
  for(const mode of ['fresh','source_changed','generator_changed','empty'])test(`README R6 content Preview supports verified ${mode} base and immutable ready replay`,async()=>{
    if(mode==='source_changed')stale();else fresh({old:mode==='generator_changed',steps:mode==='empty'?'[]':rawSteps});
    const e=engine(),input=request(),key=randomUUID(),before=state(),p=await preview(e,input,key);
    assert.equal(p.response.status,'ready');assert.equal(p.response.readmeIntent,'edit_content');assert.equal(p.response.baseArtifact.sourceRevision,1);
    assert.equal(p.response.diff.readme.after.overview,'Changed intro');assert.equal(p.response.diff.readme.sourceReaffirmed,false);assert.equal(state(),before);
    assert.equal(db().proposals.get(p.response.proposalId).generator_id,README_CONTENT_PROCESSOR);
    advance();seed();db().clock=new Date(+db().clock+1000000);const again=await preview(e,input,key);
    assert.ok(schemaJsonEqual(again.response,p.response));assert.equal(again.replayed,true);assert.equal(db().modelCalls,1);
    assert.equal(calls.filter(x=>x==='reserve').length,1);assert.equal(calls.filter(x=>x==='ready').length,1);f.assertReleased();
  });
  test('README R6 setup reorder and two-field changes retain exact numbers and metadata on actual HTTP/replay',async t=>{
    fresh();const e=engine(async(_base,_instruction,_signal,_context,payload)=>{
      assert.deepEqual(Object.keys(payload.gettingStarted[0]),['description','command']);assert.equal(JSON.stringify(payload).includes('privateExtra'),false);
      return{operations:[{op:'set_field',path:'readme.gettingStarted',sourceIndices:[1,0,null],value:[{description:'Second changed',command:null},{description:'Duplicate',command:null},{description:'New',command:''}]},overview('New intro')]};
    });const send=await http(t,e),key=randomUUID(),input=request(),first=await send(input,{key}),replay=await send(input,{key});
    assert.equal(first.status,201);assert.equal(replay.status,201);assert.equal(replay.headers.get('idempotency-replayed'),'true');assert.equal(first.text,replay.text);
    assert.ok(first.text.includes('9007199254740993'));assert.ok(first.text.includes('0.123456789012345678901'));assert.ok(first.text.includes('1.234567890123456789e30'));
    assert.equal(first.body.diff.readme.gettingStarted.positions.length,2);assert.equal(first.body.diff.readme.gettingStarted.added.length,1);
    assert.equal(first.body.diff.readme.after.gettingStarted[1].__proto__.literal,true);assert.equal({}.literal,undefined);
    assert.equal(first.headers.get('cache-control'),'no-store');assert.match(first.headers.get('vary'),/Cookie/);assert.equal(first.text.includes('_readmeArtifact'),false);f.assertReleased();
  });
  test('README R6 actual provider prompt uses exact approved source projection and known steps with indices only',async()=>{
    fresh();let config;const generate=createReadmeProvider({structured:async value=>{config=value;return{operations:[overview('Provider intro')]};}});
    const p=await preview(engine(generate));assert.equal(p.response.diff.readme.after.overview,'Provider intro');
    const prompt=config.buildPrompt(),json=JSON.parse(prompt.slice(prompt.indexOf('\n')+1));
    assert.deepEqual(Object.keys(json.currentSystem),['meta','product','features','techStack','architecture','developmentPlan']);
    assert.deepEqual(json.currentSystem.product,{summary:db().maps.get(f.mapA).data.product.summary});
    assert.equal(json.currentReadme.gettingStarted[0].sourceIndex,0);assert.equal(prompt.includes('privateExtra'),false);assert.equal(prompt.includes('9007199254740993'),false);
    assert.match(prompt,/not operationally verified/);assert.equal(config.groqSchemaName,'readme_change');assert.equal(config.redactErrors,true);
    assert.equal(config.zodSchema.safeParse({operations:[overview('x')],summary:'No'}).success,false);f.assertReleased();
  });
  for(const[name,edit,code]of[
    ['extra root',r=>{r.operations=[];},'invalid_request'],['extra context',r=>{r.context.extra=true;},'invalid_request'],
    ['selected target',r=>{r.context.selectedTarget={kind:'feature',id:'f'};},'unsupported_scope'],['explicit edit intent',r=>{r.readmeIntent='edit_content';},'invalid_request'],
    ['unknown intent',r=>{r.readmeIntent='other';},'invalid_request'],['intent outside README',r=>{r.context.activeView='overview';r.readmeIntent='reaffirm_source';},'invalid_request'],
    ['wrong revision',r=>{r.expectedBaseRevision=0;},'invalid_request'],['stale client revision',r=>{r.expectedBaseRevision=7;},'revision_conflict'],
    ['wrong reaffirm instruction',r=>{r.readmeIntent='reaffirm_source';r.instruction='Do it';},'invalid_request'],
    ['own proto root',r=>{Object.defineProperty(r,'__proto__',{value:{bad:true},enumerable:true});},'invalid_request'],
  ])test('README R6 request validation '+name,async()=>{fresh();const input=request();edit(input);await rejects(()=>preview(engine(),input),code);assert.equal(db().proposals.size,0);assert.equal(db().modelCalls,0);f.assertReleased();});
  for(const [name,edit,expected]of[['missing',()=>db().trackedArtifacts.set('readme',[]),'artifact_not_ready'],
    ['legacy',row=>{row.provenance=null;row.generation_id=null;},'artifact_not_ready'],['bad hash',row=>{row.provenance.payload_fingerprint='0'.repeat(64);},'invalid_base_artifact'],
    ['bad source',row=>{row.provenance.input_fingerprint='0'.repeat(64);},'invalid_base_artifact'],['missing command',row=>{delete row.record.getting_started[0].command;row.payload_text=JSON.stringify(row.record);row.provenance.payload_fingerprint=digest(row.payload_text);},'invalid_base_artifact']])
    test('README R6 base rejects '+name,async()=>{const row=fresh();edit(row);await rejects(()=>preview(engine()),expected);assert.equal(db().proposals.size,0);assert.equal(db().modelCalls,0);f.assertReleased();});
  for(const [name,result,code]of[['no-op',{operations:[overview('Saved intro')]},'no_changes'],['extra root',{operations:[overview('x')],summary:'x'},'change_not_valid'],
    ['wrong artifact',{operations:[{op:'remove_item',collection:'apiContract.endpoints',key:'x'}]},'change_not_valid'],
    ['redundant',{operations:[overview('Saved intro'),{op:'set_field',path:'readme.gettingStarted',value:[],sourceIndices:[]}]},'change_not_valid'],
    ['proto value',{operations:[{op:'set_field',path:'readme.gettingStarted',value:[JSON.parse('{"description":"x","command":null,"__proto__":{}}')],sourceIndices:[0]}]},'change_not_valid']])
    test('README R6 provider rejects '+name,async()=>{fresh();const e=engine(async()=>result),key=randomUUID();await rejects(()=>preview(e,request(),key),code);await rejects(()=>preview(e,request(),key),code);assert.equal(db().modelCalls,1);assert.equal(calls.filter(x=>x==='failed').length,1);assert.equal(db().proposals.size,1);f.assertReleased();});
  for(const mode of ['revision','equal revision','head','slot','source reversion'])test('README R6 readiness CAS '+mode,async()=>{
    fresh();if(mode==='slot')advance();
    const enter=deferred(),release=deferred(),e=engine(async()=>{enter.resolve();await release.promise;return{operations:[overview('x')]};});
    const input=request(),pending=preview(e,input).then(value=>({value}),error=>({error}));await enter.promise;
    if(mode==='revision')advance(f.mapA,s=>{s.product.summary='changed';});else if(mode==='equal revision')advance();else if(mode==='source reversion'){advance(f.mapA,s=>{s.product.summary='B';});advance(f.mapA,s=>{s.product.summary='Original summary';});}
    else if(mode==='slot'){const current=seed();current.provenance.input_fingerprint='f'.repeat(64);}
    else seed();release.resolve();const result=await pending;assert.ok(result.error);assert.ok(['revision_conflict','artifact_conflict'].includes(result.error.code));assert.equal(calls.includes('ready'),false);assert.equal(calls.filter(x=>x==='failed').length,1);f.assertReleased();
  });
  test('README R6 same-revision supporting regeneration is not a prose conflict',async()=>{
    fresh();const e=engine(async()=>{db().artifacts.adrs={present:true};return{operations:[overview('x')]};});assert.equal((await preview(e)).response.status,'ready');f.assertReleased();
  });
  for(const reason of ['source_changed','generator_changed'])test('README R6 deterministic '+reason+' has zero AI accounting and original replay',async()=>{
    if(reason==='source_changed')stale();else fresh({old:true});const e=engine(),input=request(f.mapA,true),key=randomUUID(),before=state();
    const p=await preview(e,input,key);assert.equal(p.response.readmeIntent,'reaffirm_source');assert.deepEqual(p.response.operations,[{op:'reaffirm_source',path:'readme'}]);
    assert.ok(schemaJsonEqual(p.response.diff.readme.before,p.response.diff.readme.after));assert.deepEqual(p.response.diff.readme.changedFields,[]);
    assert.equal(p.response.diff.readme.sourceReview.staleReason,reason);assert.equal(p.response.diff.readme.sourceReview.reviewedRevision,input.expectedBaseRevision);
    assert.equal(p.response.summary,'Reaffirm the README source without changing its content.');assert.ok(p.response.warnings.some(w=>w.message.includes('No AI was called')));
    assert.equal(db().proposals.get(p.response.proposalId).generator_id,README_REAFFIRM_PROCESSOR);assert.equal(state(),before);
    assert.equal(db().modelCalls,0);assert.deepEqual(calls,[]);assert.equal(db().daily.attempts.size,0);
    db().clock=new Date(+db().clock+1000000);advance();seed();assert.ok(schemaJsonEqual((await preview(e,input,key)).response,p.response));assert.deepEqual(calls,[]);f.assertReleased();
  });
  test('README R6 deterministic fresh no_changes and AI no-op never silently reaffirm',async()=>{
    fresh();await rejects(()=>preview(engine(),request(f.mapA,true)),'no_changes');assert.equal(db().proposals.size,0);assert.deepEqual(calls,[]);
    stale();await rejects(()=>preview(engine(async()=>({operations:[overview('Saved intro')]}))),'no_changes');assert.equal(db().proposals.values().next().value.generator_id,README_CONTENT_PROCESSOR);f.assertReleased();
  });
  test('README R6 protected stale reviewed head remains the editing base and missing partners fail closed',async()=>{
    fresh();const {staged}=committedReview();advance(f.mapA,s=>{s.product.summary='B';});
    const p=await preview(engine(),request(f.mapA,true));assert.equal(p.response.baseArtifact.generationId,staged.g.id);assert.equal(p.response.protection.required,true);
    db().readmeEvidence.get(f.mapA).pop();await rejects(()=>preview(engine(),request(f.mapA,true)),'temporarily_unavailable');f.assertReleased();
  });
  test('README R6 deterministic caps use exactly five per map with a scoped safe HTTP 429 and idempotent replay',async t=>{
    stale();const e=engine(),send=await http(t,e),input=request(f.mapA,true),keys=Array.from({length:5},()=>randomUUID());let first;
    for(const key of keys){const r=await send(input,{key});assert.equal(r.status,201);first??=r;}
    const denied=await send(input);assert.equal(denied.status,429);assert.equal(denied.body.error,'attempt_limit_exceeded');assert.equal(denied.body.message,'Too many README source-review requests. Try again later.');
    assert.equal(denied.body.retry,'none');assert.deepEqual(denied.body.details,{});assert.equal(denied.headers.get('retry-after'),null);
    const replay=await send(input,{key:keys[0]});assert.equal(replay.status,201);assert.equal(replay.text,first.text);assert.equal(db().proposals.size,5);
    assert.equal(db().modelCalls,0);assert.deepEqual(calls,[]);f.assertReleased();
  });
  test('README R6 actor cap is twenty across maps without unrelated-map locks',async()=>{
    stale();const e=engine(),maps=[f.mapA];for(let i=0;i<4;i++){const id=randomUUID(),source=copy(db().maps.get(f.mapB));source.id=id;db().maps.set(id,source);db().history.push({map_id:id,version:1,data:copy(source.data)});seed(id);advance(id,s=>{s.product.summary='B';});maps.push(id);}
    for(const map of maps.slice(0,4))for(let i=0;i<5;i++)await preview(e,request(map,true),randomUUID(),map);
    await rejects(()=>preview(e,request(maps[4],true),randomUUID(),maps[4]),'attempt_limit_exceeded');assert.equal(db().proposals.size,20);assert.equal(db().modelCalls,0);f.assertReleased();
  });
  test('README R6 rolling interval excludes exactly now-60s and terminal states do not refund within it',async()=>{
    stale();const e=engine(),input=request(f.mapA,true);for(let i=0;i<5;i++)await preview(e,input);
    // Do not forge an orphan committed Apply signal: the real R3 evidence UNION
    // must reject that. R7 separately exercises caps after actual Apply/Reject.
    const statuses=['ready','failed','failed','expired','conflicted'];[...db().proposals.values()].forEach((p,i)=>{p.state=statuses[i];});
    db().clock=new Date(+db().clock+59999);await rejects(()=>preview(e,input),'attempt_limit_exceeded');
    db().clock=new Date(+db().clock+1);assert.equal((await preview(e,input)).response.status,'ready');assert.equal(db().proposals.size,6);assert.deepEqual(calls,[]);f.assertReleased();
  });
  for(const stage of ['readme-project','readme-count','readme-insert','commit'])test('README R6 deterministic '+stage+' failure rolls back without accounting',async()=>{
    stale();const input=request(f.mapA,true),e=engine();db().failAt=stage;await assert.rejects(()=>preview(e,input));assert.equal(db().proposals.size,0);assert.deepEqual(calls,[]);assert.equal(db().daily.attempts.size,0);assert.equal(db().modelCalls,0);f.assertReleased();
  });
  test('README R6 lost deterministic COMMIT acknowledgment recovers original ready with the same key',async()=>{
    stale();const e=engine(),key=randomUUID(),input=request(f.mapA,true);db().uncertainCommit=true;
    await assert.rejects(()=>preview(e,input,key));assert.equal(db().proposals.size,1);const p=[...db().proposals.values()][0];
    const replay=await preview(e,input,key);assert.equal(replay.replayed,true);assert.ok(schemaJsonEqual(replay.response,parseSchemaJson(p.preview_response_text)));assert.deepEqual(calls,[]);f.assertReleased();
  });
  test('README R6 concurrent same-key deterministic requests commit once; distinct keys obey cap',async()=>{
    stale();const e=engine(),input=request(f.mapA,true),key=randomUUID();const same=await Promise.all([preview(e,input,key),preview(e,input,key)]);
    assert.equal(db().proposals.size,1);assert.deepEqual(same.map(x=>x.replayed).sort(),[false,true]);
    const many=await Promise.allSettled(Array.from({length:5},()=>preview(e,input)));assert.equal(many.filter(x=>x.status==='fulfilled').length,4);assert.equal(db().proposals.size,5);assert.deepEqual(calls,[]);f.assertReleased();
  });
  test('README R6 AI and deterministic requests coexist at one base without cross-ledger settlement',async()=>{
    stale();const enter=deferred(),release=deferred(),e=engine(async()=>{enter.resolve();await release.promise;return{operations:[overview('x')]};});
    const pending=preview(e).then(value=>({value}),error=>({error}));await enter.promise;
    const deterministic=await preview(e,request(f.mapA,true));assert.equal(deterministic.response.baseRevision,2);assert.equal(calls.filter(x=>x==='ready').length,0);
    release.resolve();assert.equal((await pending).value.response.status,'ready');assert.equal(calls.filter(x=>x==='reserve').length,1);assert.equal(calls.filter(x=>x==='ready').length,1);f.assertReleased();
  });
  test('README R6 actual AI admission charges ready once, preserves failed/no-op cleanup and never charges deterministic',async t=>{
    fresh();const {e}=f.allowance(t,async()=>({operations:[overview('x')]}),{readmePreview:true});const key=randomUUID(),input=request();
    await preview(e,input,key);await preview(e,input,key);assert.equal(db().usage.length,1);assert.equal(db().daily.attempts.size,1);
    advance(f.mapA,s=>{s.product.summary='B';});await preview(e,request(f.mapA,true));assert.equal(db().usage.length,1);assert.equal(db().daily.attempts.size,1);f.assertReleased();
  });
  for(const forgery of ['processor','intent','source','candidate','diff','extra response'])test('README R6 persisted '+forgery+' tampering cannot replay or gain free accounting',async()=>{
    stale();const e=engine(),input=request(f.mapA,true),key=randomUUID(),ready=await preview(e,input,key),p=db().proposals.get(ready.response.proposalId);
    if(forgery==='processor')p.generator_id=README_CONTENT_PROCESSOR;
    if(forgery==='intent'){delete p.request_payload.readmeIntent;p.request_payload_text=JSON.stringify(p.request_payload);}
    if(forgery==='source'){p.request_payload._readmeArtifact.recordText+=' ';p.request_payload_text=JSON.stringify(p.request_payload);}
    if(forgery==='candidate')p.candidate_fingerprint='f'.repeat(64);
    if(forgery==='diff'){p.preview_response.diff.readme.after.overview='Forgery';p.preview_response_text=JSON.stringify(p.preview_response);}
    if(forgery==='extra response'){p.preview_response.privatePrompt='Do not expose';p.preview_response_text=JSON.stringify(p.preview_response);}
    await rejects(()=>preview(e,input,key),'proposal_obsolete');assert.equal(db().modelCalls,0);assert.deepEqual(calls,[]);f.assertReleased();
  });
  test('README R6 HTTP authorization, idempotency identities and existing availability gates remain mandatory',async t=>{
    stale();const e=engine(),send=await http(t,e),input=request(f.mapA,true);
    for(const [options,status]of[[{actor:null},401],[{actor:f.stranger},404],[{origin:'https://untrusted.test'},403],[{key:null},400],[{key:'wrong'},400]])assert.equal((await send(input,options)).status,status);
    const gated=await http(t,e,assertChangesAvailable);assert.equal((await gated(input)).status,503);assert.equal(db().proposals.size,0);assert.deepEqual(calls,[]);
    const key=randomUUID();await send(input,{key});const changed=await send({...input,readmeIntent:undefined,instruction:'Normal content'},{key});assert.equal(changed.status,409);assert.equal(changed.body.error,'idempotency_key_reused');f.assertReleased();
  });
  test('README R6 concurrent cross-map reaffirmations serialize only on the scoped actor lock',async()=>{
    stale();seed(f.mapB);advance(f.mapB,s=>{s.product.summary='Other B';});const enter=deferred(),waited=deferred(),release=deferred();let count=0;
    db().onReadmeCount=async()=>{if(++count===1){enter.resolve();await release.promise;}};
    db().onWait=id=>{if(id==='readme-reaffirm:'+f.actor)waited.resolve();};
    const e=engine(),first=preview(e,request(f.mapA,true));await enter.promise;
    const second=preview(e,request(f.mapB,true),randomUUID(),f.mapB);await waited.promise;
    assert.equal(db().modelCalls,0);assert.deepEqual(calls,[]);release.resolve();const responses=await Promise.all([first,second]);
    assert.equal(responses.length,2);assert.equal(db().proposals.size,2);f.assertReleased();
  });
  test('README R6 deterministic admission transports the PostgreSQL clock text without a Date round trip',async()=>{
    stale();db().readmeClockText='2026-11-10T12:00:00.000123Z';const ready=await preview(engine(),request(f.mapA,true));
    const p=db().proposals.get(ready.response.proposalId);assert.equal(p.admitted_text,db().readmeClockText);
    const sql=db().queries.find(sql=>sql.startsWith('/* readme:reaffirm-count */'));
    assert.match(sql,/clock_timestamp\(\)/);assert.match(sql,/admitted_at>boundary.at-interval '60 seconds'/);assert.match(sql,/admitted_at<=boundary.at/);
    const insert=db().queries.find(sql=>sql.startsWith('/* readme:ready-insert */'));assert.match(insert,/\$9::timestamptz\+interval '180 seconds'/);assert.match(insert,/\$9::timestamptz\+interval '900 seconds'/);f.assertReleased();
  });
  test('README R6 deterministic Preview works with an unconfigured AI ledger and never calls its methods',async()=>{
    stale();const blocked=Object.fromEntries(['recover','assertConfigured','reserve','ready','failed'].map(name=>[name,()=>{throw new Error('AI ledger forbidden: '+name);} ]));
    assert.equal((await preview(engine(undefined,{admission:blocked}),request(f.mapA,true))).response.status,'ready');assert.equal(db().modelCalls,0);f.assertReleased();
  });
  test('README R6 exhausted actual global AI capacity blocks content but not deterministic source review',async t=>{
    stale();const {e}=f.allowance(t,async()=>({operations:[overview('x')]}),{readmePreview:true});
    for(let i=0;i<200;i++)db().usage.push({actorId:f.stranger,createdAt:db().clock});
    assert.equal((await preview(e,request(f.mapA,true))).response.status,'ready');assert.equal(db().usage.length,200);assert.equal(db().daily.attempts.size,0);
    await rejects(()=>preview(e,request()),'capacity_exceeded');assert.equal(db().modelCalls,0);assert.equal(db().proposals.size,1);f.assertReleased();
  });
  test('README R6 real AI no-op releases its hold without successful usage',async t=>{
    fresh();const {e}=f.allowance(t,async()=>({operations:[overview('Saved intro')]}),{readmePreview:true});
    await rejects(()=>preview(e),'no_changes');assert.equal(db().usage.length,0);assert.equal([...db().daily.attempts.values()][0].state,'failed');f.assertReleased();
  });
  test('README R6 provider failure is sanitized and settles one failed AI attempt',async t=>{
    fresh();const e=engine(async()=>{throw new Error('private-provider-sentinel');}),send=await http(t,e);
    const failed=await send();assert.equal(failed.status,502);assert.equal(failed.body.error,'change_generation_failed');assert.equal(failed.text.includes('private-provider-sentinel'),false);
    assert.equal(calls.filter(x=>x==='failed').length,1);assert.equal(calls.includes('ready'),false);f.assertReleased();
  });
  test('README R6 provider deadline fails safely without a held connection or successful settlement',async()=>{
    fresh();await rejects(()=>preview(engine(async()=>new Promise(()=>{}),{generationTimeoutMs:5})),'generation_timeout');
    assert.equal(calls.filter(x=>x==='failed').length,1);assert.equal(calls.includes('ready'),false);f.assertReleased();
  });
  test('README R6 uncertain AI ready COMMIT replays saved data without new AI or settlement',async()=>{
    fresh();const e=engine(async()=>{db().uncertainCommit=true;return{operations:[overview('x')]};}),key=randomUUID(),input=request();
    await rejects(()=>preview(e,input,key),'internal_error');const p=[...db().proposals.values()][0];assert.equal(p.state,'ready');
    const replay=await preview(e,input,key);assert.equal(replay.replayed,true);assert.ok(schemaJsonEqual(replay.response,parseSchemaJson(p.preview_response_text)));
    assert.equal(db().modelCalls,1);assert.equal(calls.filter(x=>x==='ready').length,1);f.assertReleased();
  });
  test('README R6 failed ready transaction preserves generating evidence until original timeout recovery',async()=>{
    fresh();const e=engine(async()=>{db().failAt='readme-ready';return{operations:[overview('x')]};}),key=randomUUID(),input=request();
    await rejects(()=>preview(e,input,key),'internal_error');assert.equal([...db().proposals.values()][0].state,'generating');
    await rejects(()=>preview(e,input,key),'preview_in_progress');db().clock=new Date(+db().clock+181000);
    await rejects(()=>preview(e,input,key),'generation_timeout');assert.equal(db().modelCalls,1);assert.equal(calls.filter(x=>x==='failed').length,1);f.assertReleased();
  });
  test('README R6 original ready survives synthetic terminal-state changes without recapture or expiry extension',async()=>{
    stale();const e=engine(),input=request(f.mapA,true),key=randomUUID(),ready=await preview(e,input,key),p=db().proposals.get(ready.response.proposalId);
    for(const status of ['applied','rejected','failed','expired','conflicted']){p.state=status;const replay=await preview(e,input,key);assert.ok(schemaJsonEqual(replay.response,ready.response));}
    assert.equal(db().modelCalls,0);assert.deepEqual(calls,[]);f.assertReleased();
  });
  test('README R6 a forged content proposal cannot use the deterministic processor identity',async()=>{
    fresh();const e=engine(),input=request(),key=randomUUID(),ready=await preview(e,input,key),p=db().proposals.get(ready.response.proposalId);
    p.generator_id=README_REAFFIRM_PROCESSOR;await rejects(()=>preview(e,input,key),'proposal_obsolete');assert.equal(db().modelCalls,1);assert.equal(calls.filter(x=>x==='reserve').length,1);f.assertReleased();
  });
  test('README R6 unsupported active view, path UUID and cross-project probing cannot create a proposal',async t=>{
    stale();const send=await http(t,engine());
    assert.equal((await send({...request(),context:{activeView:'unknown',selectedTarget:null}})).status,422);
    // Existing owner middleware deliberately conceals invalid path IDs as 404.
    assert.equal((await send(request(),{mapId:'invalid'})).status,404);
    await rejects(()=>engine().preview('invalid',f.actor,randomUUID(),request()),'invalid_request');
    assert.equal((await send(request(),{mapId:randomUUID()})).status,404);assert.equal(db().proposals.size,0);assert.equal(db().modelCalls,0);f.assertReleased();
  });
}
