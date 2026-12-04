import assert from 'node:assert/strict';
import { randomUUID,createHmac,createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { digest,generatorVersion,ARTIFACT_POLICY } from '../../src/services/artifacts/registry.ts';
import { parseSchemaJson,schemaJsonEqual } from '../../src/services/schemaJson.ts';

const copy=structuredClone,has=(value,key)=>value!==null&&(Array.isArray(value)?value.includes(key):typeof value==='object'?Object.hasOwn(value,key):value===key);
const privateMarker=(v,p)=>has(v.change_metadata,'readmeEvent')||has(v.change_metadata?.diff,'readme')
  ||p?.request_payload?.context?.activeView==='readme'||p?.preview_response?.context?.activeView==='readme'||has(p?.apply_receipt,'readme');
const publicMarker=v=>['apiContractEvent','relationalSchemaEvent','documentSchemaEvent'].some(k=>has(v.change_metadata,k))
  ||['relationalSchema','documentSchema'].some(k=>has(v.change_metadata?.diff,k));
const utc6=value=>{const match=/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(?:Z|\+00(?::?00)?)$/.exec(value??'');return match?`${match[1]}T${match[2]}.${(match[3]??'').padEnd(6,'0')}Z`:value;};
// Fixed SELECT/JSONB simulation, not a native timestamp or transaction proof.
export async function readmeHistoryQuery(db,sql,args,tx){
  if(!/^\/\* (readme-history:|history:diff-owner|history:versions|history:diff \*)/.test(sql))return null;
  const state=tx?.readSnapshot??db,rows=items=>({rows:copy(items),rowCount:items.length});
  if(db.onHistoryQuery)await db.onHistoryQuery(sql,tx);
  if(db.historyFail&&sql.includes(db.historyFail.at))throw Object.assign(new Error('SYNTHETIC_PRIVATE_SQL_FAILURE'),db.historyFail.error??{});
  const map=state.maps.get(args[0]),history=[...state.history,...(tx?.history??[])].filter(v=>v.map_id===args[0]);
  const proposals=new Map([...state.proposals,...(tx?.proposals??[])]),generations=new Map([...state.artifactGenerations,...(tx?.generations??[])]);
  const recordText=g=>g.payload_text??db.tracked(tx,'readme').find(r=>r.generation_id===g.id)?.payload_text;
  const gen=g=>{if(!g)return null;const {payload_text,...v}=g;return{...v,payload:parseSchemaJson(recordText(g))};};
  const proposal=p=>{if(!p)return null;const v={...p};for(const key of ['request_payload','preview_response','apply_receipt']){if(p[key]!=null)v[key]=parseSchemaJson(p[key+'_text']??JSON.stringify(p[key]));delete v[key+'_text'];}return v;};
  if(sql.startsWith('/* history:diff-owner */')||sql.startsWith('/* readme-history:owner */'))return rows(map?.anon_id===args[1]?[{id:map.id}]:[]);
  if(sql.startsWith('/* history:versions */'))return rows(history.sort((a,b)=>b.version-a.version).map(v=>({...v,summary:privateMarker(v,proposals.get(v.proposal_id))?'README documentation updated':v.summary})));
  if(sql.startsWith('/* history:diff */'))return rows(history.filter(v=>v.version===args[1]||v.version===args[2]||(v.version>args[1]&&v.version<=args[2]&&publicMarker(v)))
    .sort((a,b)=>a.version-b.version).map(v=>{let metadata=null,decoded=null;if(publicMarker(v)){metadata=parseSchemaJson(v.change_metadata_text??JSON.stringify(v.change_metadata));decoded=copy(v.change_metadata);delete metadata.readmeEvent;delete decoded.readmeEvent;if(metadata.diff)delete metadata.diff.readme;if(decoded.diff)delete decoded.diff.readme;
      for(const value of [metadata,decoded])if(Array.isArray(value.operations))value.operations=value.operations.filter(op=>!(op?.op==='reaffirm_source'||op?.path==='readme'||typeof op?.path==='string'&&op.path.startsWith('readme.')));}
      // Preserve deliberately inconsistent driver/text vectors; projection is
      // not permission to repair corrupted public evidence in the SQL fixture.
      const text=metadata===null?null:JSON.stringify(metadata);return{...v,change_metadata:decoded,change_metadata_text:text};}));
  if(sql.startsWith('/* readme-history:source */'))return rows(map?[{canonical_text:JSON.stringify(map.data)}]:[]);
  if(sql.startsWith('/* readme-history:events */'))return rows(history.filter(v=>v.version>args[1]&&v.version<=args[2]&&(!args[3]||args[3].includes(v.version))&&privateMarker(v,proposals.get(v.proposal_id))).sort((a,b)=>a.version-b.version).map(v=>{
    const metadata=parseSchemaJson(v.change_metadata_text??JSON.stringify(v.change_metadata)),p=proposals.get(v.proposal_id),candidate=generations.get(metadata?.readmeEvent?.publication?.generationId),g=candidate?.map_id===args[0]&&candidate?.artifact_type==='readme'?candidate:null;
    const parentCandidate=g?generations.get(g.parent_id):null,parent=parentCandidate?.map_id===args[0]&&parentCandidate?.artifact_type==='readme'?parentCandidate:null;
    const pp=parent?[...proposals.values()].find(p=>p.map_id===parent.map_id&&p.state==='applied'&&p.applied_revision===parent.source_revision):null;
    return{map_id:args[0],version:v.version,proposal_id:v.proposal_id,summary:v.summary,source_text:JSON.stringify(v.data),previous_source_text:JSON.stringify(history.find(r=>r.version===v.version-1)?.data),
      metadata_text:JSON.stringify(metadata),proposal_text:JSON.stringify(proposal(p)),generation_text:JSON.stringify(gen(g)),payload_text:g?recordText(g):null,parent_text:JSON.stringify(gen(parent)),parent_payload_text:parent?recordText(parent):null,
      parent_source_text:JSON.stringify(history.find(v=>v.version===parent?.source_revision)?.data),parent_proposal_text:JSON.stringify(proposal(pp))};
  }));
  assert.match(sql,/g.map_id=\$1 AND g.artifact_type='readme'/);assert.match(sql,/g.payload::text AS payload_text/);assert.match(sql,/SS.US/);
  let list=[...generations.values()].filter(g=>g.map_id===args[0]&&g.artifact_type==='readme');
  if(/readme-history:(detail|boundary)/.test(sql))list=list.filter(g=>g.id===args[1]);
  else{list=list.filter(g=>args[1]===null||utc6(g.published_at)<args[1]||utc6(g.published_at)===args[1]&&g.id<args[2]);list.sort((a,b)=>utc6(b.published_at).localeCompare(utc6(a.published_at))||b.id.localeCompare(a.id));list=list.slice(0,args[3]);}
  const values=list.map(g=>{const parent=generations.get(g.parent_id),scoped=parent?.map_id===args[0]&&parent?.artifact_type==='readme'?parent:null;
    return{...g,payload_text:recordText(g),recorded_at:utc6(g.published_at),bound_revision:history.find(v=>v.version===g.source_revision)?.version??null,source_text:g.source_revision===null?null:JSON.stringify(history.find(v=>v.version===g.source_revision)?.data),
      parent_text:JSON.stringify(gen(scoped)),parent_payload_text:scoped?recordText(scoped):null,parent_source_text:scoped?JSON.stringify(history.find(v=>v.version===scoped.source_revision)?.data):null};});
  db.onHistoryRows?.(values,sql);return rows(values);
}

const rawSteps='[{"description":"  Setup café 🧭\\nline  ","command":null,"extension":{"integers":[9007199254740992,9007199254740993,-9007199254740993],"fraction":0.123456789012345678901,"exponent":1.234567890123456789e30,"relation":{"n":9007199254740993}},"__proto__":{"preserved":true}},{"description":"","command":""}]';
const sha=v=>createHash('sha256').update(v).digest('hex');
const captures=[];
export function registerReadmeHistoryTests(test,f){
  const db=()=>f.getDb();let aliases;
  const reset=()=>{f.reset();db().clock=new Date('2026-12-03T12:00:00Z');db().trackedArtifacts.set('readme',[]);aliases=new Map([[f.mapA,'10000000-0000-4000-8000-000000000001'],[f.mapB,'10000000-0000-4000-8000-000000000002'],[f.actor,'10000000-0000-4000-8000-000000000003'],[f.stranger,'10000000-0000-4000-8000-000000000004']]);};
  const normalize=text=>text.replace(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi,id=>{if(!aliases.has(id))aliases.set(id,`20000000-0000-4000-8000-${String(aliases.size+1).padStart(12,'0')}`);return aliases.get(id);});
  const normalizedCursor=token=>{try{const bytes=Buffer.from(token,'base64url'),text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);if(!text.includes(f.mapA)&&!text.includes(f.mapB))return token;
    return Buffer.from(normalize(text)).toString('base64url')+(token.match(/=+$/)?.[0]??'');}catch{return token;}};
  function seed(options={}){
    const mapId=options.mapId??f.mapA,map=db().maps.get(mapId),version=options.version??map.current_revision,id=randomUUID(),g=randomUUID();
    const record={id,map_id:mapId,version,overview:options.empty?'':'Original synthetic introduction\nUnicode café 🧭',getting_started:[],created_at:'2026-11-26 08:55:00.123456+01:00',updated_at:'2026-11-27T10:00:00.123Z',privateRoot:'SYNTHETIC_PRIVATE_ROOT'};
    const payload_text=JSON.stringify(record).replace('"getting_started":[]','"getting_started":'+(options.empty?'[]':rawSteps)),marker=options.old?'readme:s5a-1':generatorVersion('readme');
    const source=db().history.find(v=>v.map_id===mapId&&v.version===(options.sourceRevision??version));
    const provenance={id:g,map_id:mapId,artifact_type:options.kind??'readme',storage_key:String(version),origin:options.legacy?'legacy':options.origin??'generated',parent_id:null,
      source_revision:options.legacy?null:source.version,input_fingerprint:options.legacy?null:digest(JSON.stringify([ARTIFACT_POLICY,marker,JSON.stringify(source.data)])),generator_version:options.legacy?null:marker,
      dependency_policy:options.legacy?null:ARTIFACT_POLICY,payload_fingerprint:digest(payload_text),published_at:options.at??'2026-12-03T12:00:00.000001Z'};
    const row={record:JSON.parse(payload_text),payload_text,generation_id:g,provenance};db().artifactGenerations.set(g,{...provenance,payload:JSON.parse(payload_text),payload_text});
    if(options.attached!==false&&provenance.artifact_type==='readme')db().trackedArtifacts.set('readme',[row,...db().trackedArtifacts.get('readme').filter(r=>r.record.map_id!==mapId||r.record.version!==version)]);
    return row;
  }
  function advance(change=()=>{}){const map=db().maps.get(f.mapA);change(map.data);map.current_revision++;db().history.push({map_id:f.mapA,version:map.current_revision,data:copy(map.data),summary:'Synthetic canonical revision',created_at:db().clock});}
  const engine=(output={operations:[{op:'set_field',path:'readme.overview',value:'Reviewed synthetic introduction'}]})=>f.engine(async()=>output,{readmePreview:true,readmeDecisions:true});
  const previewBody=(reaffirm=false)=>({instruction:reaffirm?'Reaffirm the unchanged README against the current project sources.':'Update only README documentation',context:{activeView:'readme',selectedTarget:null},expectedBaseRevision:db().maps.get(f.mapA).current_revision,...(reaffirm?{readmeIntent:'reaffirm_source'}:{})});
  async function reviewed(e,reaffirm=false){const p=(await e.preview(f.mapA,f.actor,randomUUID(),previewBody(reaffirm))).response;return (await e.apply(f.mapA,f.actor,p.proposalId,{approved:true,expectedBaseRevision:p.baseRevision})).response;}
  function state(){return JSON.stringify({maps:[...db().maps],history:db().history,proposals:[...db().proposals],generations:[...db().artifactGenerations],rows:[...db().trackedArtifacts],usage:db().usage,attempts:[...db().daily.attempts],modelCalls:db().modelCalls});}
  async function http(t,e=engine()){
    const server=f.createApp({changesRouter:f.createChangesRouter({engine:e,assertAvailable:()=>{}})}).listen(0,'127.0.0.1');await once(server,'listening');t.after(async()=>{server.closeAllConnections();await new Promise(done=>server.close(done));});
    const preceding=[];
    return async(id,path='/readme/generations',{method='GET',actor=f.actor,body,key}={})=>{
      const headers={Origin:process.env.FRONTEND_ORIGIN};if(actor)headers.Cookie=`mappr_anon=${actor}.${createHmac('sha256',process.env.COOKIE_SECRET).update(actor).digest('hex')}`;
      if(body!==undefined)headers['Content-Type']='application/json';if(key)headers['Idempotency-Key']=key;
      const fullPath=`/maps/${f.mapA}${path}`,r=await fetch(`http://127.0.0.1:${server.address().port}${fullPath}`,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),text=await r.text(),responseHeaders={};
      for(const name of ['content-type','cache-control','vary','x-mappr-current-revision','x-mappr-artifact-generation','idempotency-replayed','retry-after'])if(r.headers.has(name))responseHeaders[name]=r.headers.get(name);
      let normalizedPath=normalize(fullPath).replace(/([?&]cursor=)([^&]+)/g,(_all,prefix,token)=>prefix+encodeURIComponent(normalizedCursor(decodeURIComponent(token))));
      let raw=normalize(text);if(text&&/json/.test(r.headers.get('content-type')??'')){const decoded=JSON.parse(raw);if(decoded.pagination?.nextCursor){const token=decoded.pagination.nextCursor;raw=raw.replace(token,normalizedCursor(token));}}
      const record={scenarioId:id,evidence:'actual Express handler capture over mocked SQL',fixtureVersion:1,request:{method,path:normalizedPath,session:actor===f.actor?'established_owner':actor?'established_non_owner':'new_unestablished_session',headers:{origin:headers.Origin,...(body===undefined?{}:{'content-type':'application/json'}),...(key?{'idempotency-key':normalize(key)}:{})},...(body===undefined?{}:{body:JSON.parse(normalize(JSON.stringify(body)))})},response:{status:r.status,headers:JSON.parse(normalize(JSON.stringify(responseHeaders))),bodyEncoding:method==='HEAD'?'empty_head':'raw_json_text',rawText:raw,rawTextSha256:sha(raw)},sequence:{reset:'Isolated synthetic map fixture reset at test start; no HTTP fixture-seeding endpoint exists.',setupSource:'tests/changes/readme-history-cases.mjs',testName:t.name,requestIndex:preceding.length+1,precedingScenarioIds:[...preceding],inspectionOnly:!path.startsWith('/changes/')},expectedCompatibility:r.status===200||r.status===201?'accept_declared_contract':'safe_failure'};
      assert.equal(captures.some(c=>c.scenarioId===id),false,'Unique capture scenario ID');captures.push(record);preceding.push(id);return{status:r.status,headers:r.headers,text,body:text&&/json/.test(r.headers.get('content-type')??'')?parseSchemaJson(text):text};
    };
  }
  const validHeaders=(r,detail=false)=>{assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'application/json; charset=utf-8');assert.equal(r.headers.get('cache-control'),'no-store');assert.match(r.headers.get('vary'),/Cookie/);assert.equal(r.headers.has('x-mappr-artifact-generation'),detail);};
  test('README R8 generated list/detail/HEAD allowlists and exact historical strings/numbers',async t=>{
    reset();const row=seed(),send=await http(t),before=state(),list=await send('generated.list');validHeaders(list);assert.equal(list.body.generations.length,1);assert.equal(list.body.selectedGenerationId,row.generation_id);
    const detail=await send('generated.detail',`/readme/generations/${row.generation_id}`);validHeaders(detail,true);const g=detail.body.generation;
    assert.equal(g.document.createdAt,'2026-11-26 08:55:00.123456+01:00');assert.equal(g.document.updatedAt,'2026-11-27T10:00:00.123Z');assert.equal(g.document.gettingStarted[0].__proto__.preserved,true);assert.equal({}.preserved,undefined);
    for(const value of ['9007199254740992','9007199254740993','-9007199254740993','0.123456789012345678901','1.234567890123456789e30'])assert.ok(detail.text.includes(value));
    assert.equal(detail.text.includes('SYNTHETIC_PRIVATE_ROOT'),false);assert.deepEqual(Object.keys(g.document).sort(),['mapId','version','overview','gettingStarted','createdAt','updatedAt'].sort());
    const head=await send('generated.detail.head',`/readme/generations/${row.generation_id}`,{method:'HEAD'});validHeaders(head,true);assert.equal(head.text,'');assert.equal(head.headers.get('x-mappr-artifact-generation'),row.generation_id);
    assert.equal((await send('generated.list.head','/readme/generations',{method:'HEAD'})).text,'');assert.equal(state(),before);f.assertReleased();
  });
  for(const mode of ['empty','generated_empty','old_generator','legacy','legacy_edit','fresh_older_source','fresh_unselected','stale_selected','A_B_A'])test('README R8 history '+mode,async t=>{
    reset();let first;if(mode!=='empty')first=seed({empty:mode==='generated_empty',old:mode==='old_generator',legacy:mode.startsWith('legacy')});
    if(mode==='legacy_edit'){db().artifactGenerations.get(first.generation_id).origin='legacy_edit';first.provenance.origin='legacy_edit';}
    if(mode==='fresh_older_source')advance();if(mode==='fresh_unselected')seed({at:'2026-12-03T12:00:00.000002Z'});
    if(mode==='stale_selected'||mode==='A_B_A')advance(s=>{s.product.summary='B';});if(mode==='A_B_A')advance(s=>{s.product.summary='Original summary';});
    const send=await http(t),before=state(),list=await send(mode+'.list');assert.equal(list.status,200);
    if(mode==='empty'){assert.deepEqual(list.body.generations,[]);assert.equal(list.body.selectedGenerationId,null);}else{
      const d=await send(mode+'.detail',`/readme/generations/${first.generation_id}`);assert.equal(d.status,200);const g=d.body.generation;
      if(mode.startsWith('legacy')){assert.equal(g.origin,'legacy_archive');for(const key of ['sourceRevision','sourceFingerprint','generatorVersion','publishedAt','proposalId','appliedRevision','reviewKind','reviewEvent'])assert.equal(g[key],null);}
      if(mode==='fresh_unselected'){assert.equal(g.selected,false);assert.equal(g.freshness.status,'fresh');}
      if(mode==='stale_selected'){assert.equal(g.selected,true);assert.equal(g.freshness.status,'stale');}
      if(mode==='fresh_older_source'||mode==='A_B_A')assert.equal(g.freshness.status,'fresh');
    }assert.equal(state(),before);f.assertReleased();
  });
  for(const intent of [false,true])test('README R8 actual '+(intent?'source_reaffirmation':'content_edit')+' linked reviewed history and public privacy',async t=>{
    reset();const base=seed();if(intent)advance(s=>{s.product.summary='B';});const e=engine(),r=await reviewed(e,intent),send=await http(t,e),before=state(),name=intent?'reaffirm':'content';
    const detail=await send(name+'.detail',`/readme/generations/${r.readme.generationId}`);assert.equal(detail.status,200);const g=detail.body.generation;assert.equal(g.reviewKind,intent?'source_reaffirmation':'content_edit');assert.equal(g.parentGenerationId,base.generation_id);assert.ok(schemaJsonEqual(g.reviewEvent.diff,r.diff.readme));
    assert.equal((await send(name+'.list')).status,200);
    const owner=await send(name+'.owner_adjacent',`/diff?from=${r.previousRevision}&to=${r.revision}`);assert.equal(owner.status,200);assert.equal(owner.body.readmeEvents.length,1);assert.ok(schemaJsonEqual(owner.body.diff.readme,r.diff.readme));assert.equal(owner.body.diff.hasChanges,true);
    const publicDiff=await send(name+'.public_adjacent',`/diff?from=${r.previousRevision}&to=${r.revision}`,{actor:f.stranger});assert.equal(publicDiff.status,200);assert.equal(publicDiff.body.diff.hasChanges,false);assert.equal(Object.hasOwn(publicDiff.body,'readmeEvents'),false);assert.equal(Object.hasOwn(publicDiff.body.diff,'readme'),false);
    const versions=await send(name+'.versions','/versions',{actor:null});assert.equal(versions.body.find(v=>v.version===r.revision).summary,'README documentation updated');assert.equal(state(),before);f.assertReleased();
  });
  test('README R8 first/later reviewed heads, ordered wider/reverse history and source reversion',async t=>{
    reset();seed();const e=engine(),first=await reviewed(e);advance(s=>{s.product.summary='B';});const second=await reviewed(e,true);advance(s=>{s.product.summary='Original summary';});const send=await http(t,e);
    const list=await send('mixed.list');assert.equal(list.status,200);assert.equal(list.body.selectedGenerationId,second.readme.generationId);assert.equal(list.body.protection.firstReviewedRevision,first.revision);
    const older=await send('mixed.older_fresh',`/readme/generations/${first.readme.generationId}`);assert.equal(older.body.generation.selected,false);assert.equal(older.body.generation.freshness.status,'fresh');
    const wide=await send('mixed.owner_wide',`/diff?from=1&to=${db().maps.get(f.mapA).current_revision}`);assert.equal(wide.status,200);assert.deepEqual(wide.body.readmeEvents.map(v=>v.revision),[first.revision,second.revision]);assert.equal(Object.hasOwn(wide.body.diff,'readme'),false);
    const reverse=await send('mixed.reverse',`/diff?from=${second.revision}&to=1`);assert.equal(reverse.status,200);assert.equal(Object.hasOwn(reverse.body,'readmeEvents'),false);f.assertReleased();
  });
  for(const [name,options,status]of [['missing_session',{actor:null},401],['other_owner',{actor:'other'},404]])test('README R8 security '+name,async t=>{
    reset();const row=seed(),send=await http(t),actor=options.actor==='other'?f.stranger:null;
    for(const [label,path]of [['list','/readme/generations?cursor=invalid'],['detail',`/readme/generations/${row.generation_id}`]]){const result=await send(name+'.'+label,path,{actor});assert.equal(result.status,status);assert.equal(Object.keys(result.body).length,1);assert.equal(result.headers.has('x-mappr-current-revision'),false);}
    f.assertReleased();
  });
  for(const kind of ['missing','foreign_map','wrong_kind'])test('README R8 concealed generation '+kind,async t=>{
    reset();seed();let id=randomUUID();if(kind==='foreign_map')id=seed({mapId:f.mapB,attached:false}).generation_id;if(kind==='wrong_kind')id=seed({kind:'adrs',attached:false}).generation_id;
    const result=await(await http(t))('probe.'+kind,`/readme/generations/${id}`);assert.equal(result.status,404);assert.deepEqual(result.body,{error:'not_found'});f.assertReleased();
  });
  for(const [name,path]of [['zero','?limit=0'],['padded','?limit=01'],['max','?limit=51'],['empty','?limit='],['repeated','?limit=1&limit=2'],['unknown','?extra=true'],['bad_cursor','?cursor=bad'],['empty_cursor','?cursor=']])test('README R8 invalid query '+name,async t=>{
    reset();seed();const result=await(await http(t))('query.'+name,'/readme/generations'+path);assert.equal(result.status,400);assert.deepEqual(result.body,{error:'invalid_request'});f.assertReleased();
  });
  test('README R8 microseconds, same timestamp UUID tie-break and cursor continuation',async t=>{
    reset();const a=seed({at:'2026-12-03 12:00:00.000001+00'}),b=seed({attached:false,at:'2026-12-03T12:00:00.000002Z'}),c=seed({attached:false,at:'2026-12-03T12:00:00.000002Z'}),send=await http(t);
    const first=await send('pagination.first','/readme/generations?limit=1');assert.equal(first.status,200);assert.equal(first.body.generations[0].generationId,[b.generation_id,c.generation_id].sort().at(-1));assert.equal(first.body.generations[0].recordedAt,'2026-12-03T12:00:00.000002Z');
    const second=await send('pagination.second','/readme/generations?limit=1&cursor='+encodeURIComponent(first.body.pagination.nextCursor));assert.equal(second.status,200);assert.equal(second.body.generations[0].recordedAt,'2026-12-03T12:00:00.000002Z');
    const third=await send('pagination.third','/readme/generations?limit=1&cursor='+encodeURIComponent(second.body.pagination.nextCursor));assert.equal(third.status,200);assert.equal(third.body.generations[0].generationId,a.generation_id);assert.equal(third.body.pagination.nextCursor,null);f.assertReleased();
  });
  for(const issue of ['missing_boundary','changed_time','wrong_map','duplicate_keys','unknown_key','padded_encoding'])test('README R8 cursor '+issue,async t=>{
    reset();const row=seed(),send=await http(t);let value={v:1,mapId:f.mapA,at:'2026-12-03T12:00:00.000001Z',generationId:row.generation_id};
    if(issue==='missing_boundary')value.generationId=randomUUID();if(issue==='changed_time')value.at='2026-12-03T12:00:00.000002Z';if(issue==='wrong_map')value.mapId=f.mapB;if(issue==='unknown_key')value.extra=true;
    let text=JSON.stringify(value);if(issue==='duplicate_keys')text=text.replace('"v":1','"v":1,"v":1');let token=Buffer.from(text).toString('base64url');if(issue==='padded_encoding')token+='=';
    const result=await send('cursor.'+issue,'/readme/generations?cursor='+encodeURIComponent(token));assert.equal(result.status,400);f.assertReleased();
  });
  for(const issue of ['payload_hash','source_hash','source_missing','map_mismatch','storage_version','known_step','document_time','recorded_time','parent_missing','parent_foreign'])test('README R8 malformed archive '+issue,async t=>{
    reset();const row=seed({attached:false}),g=db().artifactGenerations.get(row.generation_id);
    if(issue==='payload_hash')g.payload_fingerprint='f'.repeat(64);if(issue==='source_hash')g.input_fingerprint='f'.repeat(64);if(issue==='source_missing')g.source_revision=99;
    if(issue==='recorded_time')g.published_at='bad';if(issue==='parent_missing')g.parent_id=randomUUID();if(issue==='parent_foreign')g.parent_id=seed({mapId:f.mapB,attached:false}).generation_id;
    if(['map_mismatch','storage_version','known_step','document_time'].includes(issue)){const p=parseSchemaJson(g.payload_text);if(issue==='map_mismatch')p.map_id=f.mapB;if(issue==='storage_version')p.version=2;if(issue==='known_step')delete p.getting_started[0].command;if(issue==='document_time')p.created_at='2026-02-30T00:00:00Z';g.payload_text=JSON.stringify(p);g.payload=JSON.parse(g.payload_text);g.payload_fingerprint=digest(g.payload_text);}
    const result=await(await http(t))('archive.'+issue,`/readme/generations/${row.generation_id}`);assert.equal(result.status,500);assert.deepEqual(result.body,{error:'internal_error'});f.assertReleased();
  });
  for(const issue of ['missing_event','bad_delta','bad_receipt','bad_parent','bad_source_review'])test('README R8 private event corruption '+issue+' is concealed publicly',async t=>{
    reset();seed();advance(s=>{s.product.summary='B';});const e=engine(),r=await reviewed(e,true),v=db().history.find(v=>v.version===r.revision),p=db().proposals.get(r.proposalId);
    if(issue==='missing_event'){delete v.change_metadata.readmeEvent;v.change_metadata_text=JSON.stringify(v.change_metadata);}
    if(issue==='bad_delta'||issue==='bad_source_review'){const m=parseSchemaJson(v.change_metadata_text);if(issue==='bad_delta')m.readmeEvent.diff.after.overview='SYNTHETIC_PRIVATE_CORRUPTION';else m.readmeEvent.diff.sourceReview.reviewedRevision=99;v.change_metadata_text=JSON.stringify(m);v.change_metadata=JSON.parse(v.change_metadata_text);}
    if(issue==='bad_receipt'){const value=parseSchemaJson(p.apply_receipt_text);value.readme.gettingStarted=[];p.apply_receipt_text=JSON.stringify(value);p.apply_receipt=JSON.parse(p.apply_receipt_text);}
    if(issue==='bad_parent')db().artifactGenerations.get(r.readme.generationId).parent_id=randomUUID();
    const send=await http(t,e),path=`/diff?from=${r.previousRevision}&to=${r.revision}`,owner=await send('event.'+issue+'.owner',path);assert.equal(owner.status,500);assert.deepEqual(owner.body,{error:'internal_error'});
    const publicResult=await send('event.'+issue+'.public',path,{actor:f.stranger});assert.equal(publicResult.status,200);assert.equal(publicResult.body.diff.hasChanges,false);assert.equal(publicResult.text.includes('SYNTHETIC_PRIVATE'),false);f.assertReleased();
  });
  for(const issue of ['event_null','diff_null','proposal_only','mixed_marker','scalar_marker','array_marker'])test('README R8 public versions redacts '+issue,async t=>{
    reset();seed();const e=engine(),r=await reviewed(e),v=db().history.find(v=>v.version===r.revision);v.summary='SYNTHETIC_PRIVATE_SUMMARY';
    if(issue==='event_null')v.change_metadata={readmeEvent:null};if(issue==='diff_null')v.change_metadata={diff:{readme:null}};if(issue==='proposal_only')v.change_metadata={};if(issue==='mixed_marker')v.change_metadata={readmeEvent:'bad',other:'public canonical marker'};
    if(issue==='scalar_marker')v.change_metadata='readmeEvent';if(issue==='array_marker')v.change_metadata={diff:['readme']};
    v.change_metadata_text=JSON.stringify(v.change_metadata);const result=await(await http(t,e))('versions.'+issue,'/versions',{actor:null});assert.equal(result.status,200);assert.equal(result.body.find(v=>v.version===r.revision).summary,'README documentation updated');assert.equal(result.text.includes('SYNTHETIC_PRIVATE_SUMMARY'),false);f.assertReleased();
  });
  test('README R8 actual Preview/Apply/Reject captures provide R9 complete immutable protocol examples',async t=>{
    reset();seed();const e=engine({operations:[{op:'set_field',path:'readme.overview',value:'Reviewed synthetic introduction'},
      {op:'set_field',path:'readme.gettingStarted',value:[{description:'New suggested step',command:null},{description:'Changed mapped step',command:null}],sourceIndices:[null,0]}]}),send=await http(t,e),key=randomUUID(),body=previewBody(),p=await send('protocol.content.preview','/changes/preview',{method:'POST',body,key});assert.equal(p.status,201);
    const replay=await send('protocol.content.preview_replay','/changes/preview',{method:'POST',body,key});assert.equal(replay.text,p.text);
    const decision={approved:true,expectedBaseRevision:p.body.baseRevision},a=await send('protocol.content.apply',`/changes/${p.body.proposalId}/apply`,{method:'POST',body:decision});assert.equal(a.status,200);
    assert.equal((await send('protocol.content.apply_replay',`/changes/${p.body.proposalId}/apply`,{method:'POST',body:decision})).text,a.text);
    advance(s=>{s.product.summary='B';});const reaffirm=await send('protocol.reaffirm.preview','/changes/preview',{method:'POST',body:previewBody(true),key:randomUUID()});assert.equal(reaffirm.status,201);
    const reject={rejected:true,expectedBaseRevision:reaffirm.body.baseRevision},r=await send('protocol.reaffirm.reject',`/changes/${reaffirm.body.proposalId}/reject`,{method:'POST',body:reject});assert.equal(r.status,200);
    assert.equal((await send('protocol.reaffirm.reject_replay',`/changes/${reaffirm.body.proposalId}/reject`,{method:'POST',body:reject})).text,r.text);f.assertReleased();
  });
  test('README R8 mixed canonical/API/SQL/Mongo/README history preserves public information',async t=>{
    reset();const map=db().maps.get(f.mapA);map.data.dataModel.entities=[{id:'order',name:'Order',fields:[]}];db().history.find(v=>v.map_id===f.mapA).data=copy(map.data);seed();
    const readmeEngine=engine(),first=await reviewed(readmeEngine);
    const publish=async(view,output)=>{const e=f.engine(async()=>output),revision=db().maps.get(f.mapA).current_revision,body={instruction:'Update synthetic '+view,context:{activeView:view,selectedTarget:null},expectedBaseRevision:revision};
      const p=(await e.preview(f.mapA,f.actor,randomUUID(),body)).response;return(await e.apply(f.mapA,f.actor,p.proposalId,{approved:true,expectedBaseRevision:revision})).response;};
    const canonical=await publish('overview',{summary:'Public changed product summary'});
    f.seedTracked('api_contract',{endpoints:[]});await publish('api_contract',{operations:[{op:'upsert_item',collection:'apiContract.endpoints',value:{id:'health',method:'GET',path:'/health',summary:'Public health endpoint',featureIds:[],entityIds:[],access:'public',queryParams:[],bodyFields:[],successStatus:200,responseFields:[],errors:[]}}]});
    f.seedTracked('relational_schema',{tables:[]});await publish('relational_schema',{operations:[{op:'upsert_item',collection:'relationalSchema.tables',value:{entityId:'order',tableName:'orders',columns:[{name:'id',type:'uuid',nullable:false,primaryKey:true,references:null,enumValues:null}]}}]});
    f.seedTracked('document_schema',{collections:[]});await publish('document_schema',{operations:[{op:'upsert_item',collection:'documentSchema.collections',value:{entityId:'order',collectionName:'orders',fields:[{name:'id',type:'objectId',required:true,enumValues:null,relation:null}]}}]});
    const last=await reviewed(readmeEngine,true),send=await http(t,readmeEngine),path=`/diff?from=1&to=${last.revision}`;
    const owner=await send('all_views.owner',path);assert.equal(owner.status,200);assert.deepEqual(owner.body.readmeEvents.map(v=>v.revision),[first.revision,last.revision]);
    for(const key of ['apiContractEvents','relationalSchemaEvents','documentSchemaEvents'])assert.equal(owner.body[key].length,1);
    const publicResult=await send('all_views.public',path,{actor:f.stranger});assert.equal(publicResult.status,200);assert.equal(publicResult.body.diff.hasChanges,true);assert.equal(Object.hasOwn(publicResult.body,'readmeEvents'),false);
    for(const key of ['apiContractEvents','relationalSchemaEvents','documentSchemaEvents'])assert.ok(schemaJsonEqual(owner.body[key],publicResult.body[key]));
    const sqlVersion=db().history.find(v=>v.change_metadata?.relationalSchemaEvent),mixed=parseSchemaJson(sqlVersion.change_metadata_text);
    mixed.readmeEvent={private:'SYNTHETIC_PRIVATE_MIXED'};mixed.diff.readme={private:'SYNTHETIC_PRIVATE_MIXED'};mixed.operations.push({op:'reaffirm_source',path:'readme'});
    sqlVersion.change_metadata_text=JSON.stringify(mixed);sqlVersion.change_metadata=JSON.parse(sqlVersion.change_metadata_text);
    const filtered=await send('all_views.private_ops_public',path,{actor:f.stranger});assert.equal(filtered.status,200);assert.equal(filtered.text.includes('SYNTHETIC_PRIVATE_MIXED'),false);assert.ok(schemaJsonEqual(filtered.body.relationalSchemaEvents,publicResult.body.relationalSchemaEvents));
    const versions=await send('all_views.versions','/versions',{actor:null});assert.equal(versions.body.find(v=>v.version===canonical.revision).summary,canonical.summary);f.assertReleased();
  });
  for(const status of [400,401,404,500,503])test('README R8 error HEAD '+status+' has no body or success identities',async t=>{
    reset();const row=seed({attached:false});let path='/readme/generations',actor=f.actor;
    if(status===400)path+='?limit=0';if(status===401)actor=null;if(status===404)path+='/'+randomUUID();
    if(status===500){path+='/'+row.generation_id;db().artifactGenerations.get(row.generation_id).payload_fingerprint='f'.repeat(64);}
    if(status===503)db().schemaReady=false;
    const r=await(await http(t))('head.error.'+status,path,{method:'HEAD',actor});assert.equal(r.status,status);assert.equal(r.text,'');assert.equal(r.headers.has('x-mappr-current-revision'),false);assert.equal(r.headers.has('x-mappr-artifact-generation'),false);assert.equal(r.headers.get('cache-control'),'no-store');assert.match(r.headers.get('vary'),/Cookie/);f.assertReleased();
  });
  for(const issue of ['legacy_generator','legacy_source','unknown_origin','source_policy','parent_valid','non_owner_map','detail_query','invalid_path','max_limit'])test('README R8 origin/access conformance '+issue,async t=>{
    reset();const row=seed({legacy:issue.startsWith('legacy'),attached:false}),g=db().artifactGenerations.get(row.generation_id);let path='/readme/generations/'+row.generation_id,status=500;
    if(issue==='legacy_generator')g.generator_version='invented';if(issue==='legacy_source')g.source_revision=1;if(issue==='unknown_origin')g.origin='invented';if(issue==='source_policy')g.dependency_policy='different';
    if(issue==='parent_valid'){g.parent_id=seed({attached:false,at:'2026-12-03T11:59:00.000000Z'}).generation_id;status=200;}
    if(issue==='non_owner_map'){db().maps.get(f.mapA).anon_id=f.stranger;path+='?cursor=malformed';status=404;}
    if(issue==='detail_query'){path+='?limit=1';status=400;}if(issue==='invalid_path'){path='/readme/generations/not-a-uuid';status=400;}if(issue==='max_limit'){path='/readme/generations?limit=50';status=200;}
    const r=await(await http(t))('conformance.'+issue,path);assert.equal(r.status,status);f.assertReleased();
  });
  for(const issue of ['version','invalid_time','invalid_uuid','escaped_key','bad_utf8','repeat_cursor'])test('README R8 strict cursor '+issue,async t=>{
    reset();const row=seed(),value={v:1,mapId:f.mapA,at:'2026-12-03T12:00:00.000001Z',generationId:row.generation_id};if(issue==='version')value.v=2;if(issue==='invalid_time')value.at='2026-02-30T00:00:00.000001Z';if(issue==='invalid_uuid')value.generationId='bad';
    let text=JSON.stringify(value);if(issue==='escaped_key')text=text.replace('"v"','"\\u0076"');let token=Buffer.from(text).toString('base64url');if(issue==='bad_utf8')token=Buffer.from([255]).toString('base64url');
    const query='?cursor='+encodeURIComponent(token)+(issue==='repeat_cursor'?'&cursor='+encodeURIComponent(token):''),r=await(await http(t))('cursor.strict.'+issue,'/readme/generations'+query);assert.equal(r.status,400);f.assertReleased();
  });
  test('README R8 deleted/corrupted cursor boundaries and limit-plus-one records fail safely',async t=>{
    reset();const a=seed(),b=seed({attached:false,at:'2026-12-03T12:00:00.000002Z'}),send=await http(t);
    const first=await send('boundary.first','/readme/generations?limit=1'),token=first.body.pagination.nextCursor;
    db().artifactGenerations.get(b.generation_id).payload_fingerprint='0'.repeat(64);
    const bad=await send('boundary.corrupt','/readme/generations?cursor='+encodeURIComponent(token));assert.equal(bad.status,500);
    db().artifactGenerations.delete(b.generation_id);const gone=await send('boundary.deleted','/readme/generations?cursor='+encodeURIComponent(token));assert.equal(gone.status,400);
    db().artifactGenerations.get(a.generation_id).payload_fingerprint='0'.repeat(64);seed({attached:false,at:'2026-12-03T12:00:00.000003Z'});
    assert.equal((await send('boundary.limit_plus_one','/readme/generations?limit=1')).status,500);f.assertReleased();
  });
  test('README R8 read-only snapshot is coherent while live state changes and later pages are not frozen',async t=>{
    reset();seed();const send=await http(t);let changed=false;db().onHistoryQuery=sql=>{if(!changed&&sql.startsWith('/* readme-history:owner */')){changed=true;advance(s=>{s.product.summary='Concurrent B';});}};
    const first=await send('snapshot.original');assert.equal(first.status,200);assert.equal(first.body.currentRevision,1);assert.equal(first.headers.get('x-mappr-current-revision'),'1');assert.equal(first.body.generations[0].freshness.status,'fresh');
    db().onHistoryQuery=null;const next=await send('snapshot.next');assert.equal(next.status,200);assert.equal(next.body.currentRevision,2);assert.equal(next.body.generations[0].freshness.status,'stale');f.assertReleased();
  });
  for(const issue of ['missing_head','orphan_proposal','receipt_mismatch'])test('README R8 protected-head corruption '+issue+' is safe 503',async t=>{
    reset();seed();const e=engine(),r=await reviewed(e),p=db().proposals.get(r.proposalId);
    if(issue==='missing_head')db().trackedArtifacts.set('readme',[]);if(issue==='orphan_proposal')db().artifactGenerations.delete(r.readme.generationId);
    if(issue==='receipt_mismatch'){const value=parseSchemaJson(p.apply_receipt_text);value.protection.reviewHeadGenerationId=randomUUID();p.apply_receipt_text=JSON.stringify(value);p.apply_receipt=JSON.parse(p.apply_receipt_text);}
    const result=await(await http(t,e))('protection.'+issue);assert.equal(result.status,503);assert.deepEqual(result.body,{error:'artifact_safety_not_ready'});f.assertReleased();
  });
  test('README R8 only in-range owner events are validated and exact raw numeric meaning survives wide history',async t=>{
    reset();seed();const e=engine(),first=await reviewed(e);advance(s=>{s.product.summary='B';});const second=await reviewed(e,true),send=await http(t,e);
    const wide=await send('interval.full',`/diff?from=1&to=${second.revision}`);assert.equal(wide.status,200);assert.ok(wide.text.includes('9007199254740993'));const ordinary=JSON.parse(wide.text);assert.equal(ordinary.readmeEvents[0].diff.before.gettingStarted[0].extension.integers[0],ordinary.readmeEvents[0].diff.before.gettingStarted[0].extension.integers[1]);
    const outside=db().history.find(v=>v.version===first.revision),metadata=parseSchemaJson(outside.change_metadata_text);metadata.readmeEvent.diff.after.overview='SYNTHETIC_OUTSIDE_CORRUPTION';outside.change_metadata_text=JSON.stringify(metadata);outside.change_metadata=JSON.parse(outside.change_metadata_text);
    const bounded=await send('interval.only_second',`/diff?from=${second.previousRevision}&to=${second.revision}`);assert.equal(bounded.status,200);assert.equal(bounded.body.readmeEvents.length,1);assert.equal(bounded.body.readmeEvents[0].revision,second.revision);f.assertReleased();
  });
  test('README R8 infrastructure error and owner readiness never disclose diagnostics',async t=>{
    reset();seed();const send=await http(t);db().schemaReady=false;
    const owner=await send('errors.revision');assert.equal(owner.status,503);assert.deepEqual(owner.body,{error:'revision_not_ready'});
    const other=await send('errors.nonowner_before_readiness','/readme/generations',{actor:f.stranger});assert.equal(other.status,404);
    db().schemaReady=true;db().historyFail={at:'readme-history:list',error:{code:'42P01'}};const missing=await send('errors.safety');assert.equal(missing.status,503);assert.deepEqual(missing.body,{error:'artifact_safety_not_ready'});assert.equal(missing.text.includes('SYNTHETIC_PRIVATE_SQL_FAILURE'),false);f.assertReleased();
  });
  test('README R8 unarchived source-unknown row never gains a generation identity or archive on GET',async t=>{
    reset();const row=seed();db().artifactGenerations.delete(row.generation_id);row.generation_id=null;row.provenance=null;const before=state(),r=await(await http(t))('legacy.unarchived');
    assert.equal(r.status,200);assert.equal(r.body.selectedGenerationId,null);assert.deepEqual(r.body.generations,[]);assert.equal(state(),before);f.assertReleased();
  });
  test('README R8 protected selected generation can be outside the sorted history page',async t=>{
    reset();seed();const e=engine(),r=await reviewed(e);seed({attached:false,version:1,sourceRevision:1,at:'2026-12-03T13:00:00.000000Z'});
    const page=await(await http(t,e))('selection.outside_page','/readme/generations?limit=1');assert.equal(page.status,200);assert.equal(page.body.selectedGenerationId,r.readme.generationId);assert.equal(page.body.generations[0].selected,false);assert.equal(page.body.generations[0].freshness.status,'fresh');f.assertReleased();
  });
  test.after(()=>{
    if(!captures.length)return;const sorted=captures.sort((a,b)=>a.scenarioId.localeCompare(b.scenarioId)),rawBase=new URL('../fixtures/readme-r8-raw/',import.meta.url),bundlePath=new URL('../fixtures/readme-r8-contract.json',import.meta.url),manifestPath=new URL('../fixtures/readme-r8-manifest.json',import.meta.url);
    const bundle={fixtureVersion:1,contractVersion:1,stage:'README R8',nativeEvidence:false,sourceTransitionManifest:'readme-r8-source-transition.json',evidence:'Actual implemented Express captures with mocked SQL/provider boundaries. Synthetic UUID aliases and cursor UUID bytes only are normalized; numeric/prose/timestamp content is retained.',frontendRequirements:['Read response text with a scoped lossless JSON parser.','Owner/session/epoch-scoped private history and diffs; never install historical records as current.','No historical Markdown export. Production editing remains closed.'],scenarios:sorted.map(({response,...record})=>({...record,response:{...response,rawTextFile:'readme-r8-raw/'+record.scenarioId+'.txt'}}))};
    const text=JSON.stringify(bundle,null,2)+'\n',files=sorted.map(record=>({path:'tests/fixtures/readme-r8-raw/'+record.scenarioId+'.txt',bytes:Buffer.byteLength(record.response.rawText),sha256:record.response.rawTextSha256}));
    const manifest={fixtureVersion:1,stage:'README R8',nativeEvidence:false,producer:{node:process.versions.node,express:JSON.parse(readFileSync(new URL('../../node_modules/express/package.json',import.meta.url),'utf8')).version,sourceFile:'tests/changes/readme-history-cases.mjs',sourceSha256:sha(readFileSync(new URL(import.meta.url)))},scenarioCount:sorted.length,bundle:{path:'tests/fixtures/readme-r8-contract.json',bytes:Buffer.byteLength(text),sha256:sha(text)},files};
    if(process.env.MAPPR_README_R8_WRITE_FIXTURES==='1'){mkdirSync(rawBase,{recursive:true});for(const record of sorted)writeFileSync(new URL(record.scenarioId+'.txt',rawBase),record.response.rawText);writeFileSync(bundlePath,text);writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');}
    else {assert.equal(readFileSync(bundlePath,'utf8'),text,'Actual R8 route captures must match the transfer packet');assert.deepEqual(JSON.parse(readFileSync(manifestPath,'utf8')),manifest);for(const record of sorted)assert.equal(readFileSync(new URL(record.scenarioId+'.txt',rawBase),'utf8'),record.response.rawText);}
  });
}
