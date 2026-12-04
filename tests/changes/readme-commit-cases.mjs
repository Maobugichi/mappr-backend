import assert from 'node:assert/strict';
import { randomUUID,createHmac } from 'node:crypto';
import { once } from 'node:events';
import { digest,inputFingerprint,generatorVersion,ARTIFACT_POLICY } from '../../src/services/artifacts/registry.ts';
import { parseSchemaJson,schemaJsonEqual } from '../../src/services/schemaJson.ts';

// Models the fixed retained-evidence UNION over ACTUAL staged mock writes. It
// does not manufacture partners using the old future-R7 synthetic constructor.
export function readmeCommittedEvidence(db,tx,mapId){
  const base=tx?.readSnapshot??db;
  const result=structuredClone(base.readmeEvidence.get(mapId)??[]),generations=new Map([...base.artifactGenerations,...(tx?.generations??[])]);
  const proposals=new Map([...base.proposals,...(tx?.proposals??[])]),versions=[...base.history,...(tx?.history??[])].filter(v=>v.map_id===mapId);
  const recordText=g=>g.payload_text??db.tracked(tx,'readme').find(r=>r.generation_id===g.id)?.payload_text;
  const gen=g=>{if(!g)return null;const {payload_text,...row}=g;return{...row,payload:JSON.parse(recordText(g),(_k,v,c)=>typeof v==='number'?JSON.rawJSON(c.source):v)};};
  const json=text=>JSON.parse(text,(_k,v,c)=>typeof v==='number'?JSON.rawJSON(c.source):v);
  for(const g of generations.values())if(g.map_id===mapId&&g.artifact_type==='readme'&&g.origin==='review_edit'&&!result.some(r=>r.evidence_kind==='generation'&&r.evidence_id===g.id)){
    const parent=generations.get(g.parent_id),raw=recordText(g),value=json(raw);
    result.push({evidence_kind:'generation',evidence_id:g.id,evidence_text:JSON.stringify(gen(g)),payload_text:raw,
      source_text:JSON.stringify(versions.find(v=>v.version===g.source_revision)?.data),parent_text:JSON.stringify(gen(parent)),parent_payload_text:parent?recordText(parent):null,
      parent_source_text:JSON.stringify(versions.find(v=>v.version===parent?.source_revision)?.data),candidate_text:JSON.stringify({overview:value.overview,gettingStarted:value.getting_started})});
  }
  for(const p of proposals.values())if(p.map_id===mapId&&((p.state==='applied'&&p.request_payload?.context?.activeView==='readme')||p.apply_receipt?.readme)){
    const value={...p};for(const key of ['request_payload','preview_response','apply_receipt']){if(p[key]!=null)value[key]=json(p[key+'_text']??JSON.stringify(p[key]));delete value[key+'_text'];}
    result.push({evidence_kind:'proposal',evidence_id:p.id,evidence_text:JSON.stringify(value)});
  }
  for(const v of versions)if(v.change_metadata?.readmeEvent||v.change_metadata?.diff?.readme){
    result.push({evidence_kind:'version',evidence_id:String(v.version),evidence_text:JSON.stringify({map_id:mapId,version:v.version,proposal_id:v.proposal_id,summary:v.summary,
      change_metadata:json(v.change_metadata_text??JSON.stringify(v.change_metadata))}),payload_text:JSON.stringify(v.data),source_text:JSON.stringify(versions.find(p=>p.version===v.version-1)?.data)});
  }
  return result;
}

const rawSteps='[{"description":"Duplicate","command":null,"ext":{"large":9007199254740993,"pair":[9007199254740992,9007199254740993],"negative":-9007199254740993,"fraction":0.123456789012345678901,"exponent":1.234567890123456789e30},"__proto__":{"data":true}},{"description":"Duplicate","command":"","ext":{"large":9007199254740992}}]';
const copy=structuredClone,deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
export function registerReadmeCommitTests(test,f){
  const db=()=>f.getDb(),calls=[];
  function seed({empty=false,old=false}={}){
    f.reset();calls.length=0;const map=db().maps.get(f.mapA),id=randomUUID(),g=randomUUID();
    const record={id,map_id:f.mapA,version:1,overview:empty?'':'Saved prose',getting_started:[],created_at:db().clock.toISOString(),updated_at:db().clock.toISOString()};
    const raw=JSON.stringify(record).replace('"getting_started":[]','"getting_started":'+(empty?'[]':rawSteps)),marker=old?'readme:s5a-1':generatorVersion('readme');
    const provenance={id:g,map_id:f.mapA,artifact_type:'readme',storage_key:'1',origin:'generated',parent_id:null,source_revision:1,
      input_fingerprint:digest(JSON.stringify([ARTIFACT_POLICY,marker,JSON.stringify(map.data)])),generator_version:marker,dependency_policy:ARTIFACT_POLICY,payload_fingerprint:digest(raw),published_at:db().clock.toISOString()};
    const row={record:JSON.parse(raw),payload_text:raw,generation_id:g,provenance};
    db().trackedArtifacts.set('readme',[row]);db().artifactGenerations.set(g,{...provenance,payload:JSON.parse(raw),payload_text:raw});return row;
  }
  function advance(change=()=>{}){const map=db().maps.get(f.mapA);change(map.data);map.current_revision++;db().history.push({map_id:f.mapA,version:map.current_revision,data:copy(map.data),created_at:db().clock});}
  const op=value=>({op:'set_field',path:'readme.overview',value});
  const engine=(generate=async()=>({operations:[op('Reviewed prose')]}),options={})=>f.engine(generate,{readmePreview:true,readmeDecisions:true,
    admission:Object.fromEntries(['recover','assertConfigured','reserve','ready','failed'].map(name=>[name,async()=>{calls.push(name);}])),...options});
  const input=(intent=false)=>({instruction:intent?'Reaffirm the unchanged README against the current project sources.':'Review documentation',context:{activeView:'readme',selectedTarget:null},expectedBaseRevision:db().maps.get(f.mapA).current_revision,...(intent?{readmeIntent:'reaffirm_source'}:{})});
  const preview=(e,intent=false,key=randomUUID())=>e.preview(f.mapA,f.actor,key,input(intent));
  const apply=(e,p,body={approved:true,expectedBaseRevision:p.baseRevision})=>e.apply(f.mapA,f.actor,p.proposalId,body);
  const reject=(e,p)=>e.reject(f.mapA,f.actor,p.proposalId,{rejected:true,expectedBaseRevision:p.baseRevision});
  const rejects=(fn,code)=>assert.rejects(fn,error=>error.code===code);
  const persisted=()=>JSON.stringify({map:db().maps.get(f.mapA),history:db().history,artifacts:[...db().trackedArtifacts],generations:[...db().artifactGenerations],usage:db().usage});
  const editStored=(p,field,edit)=>{const value=parseSchemaJson(p[field+'_text']);edit(value);p[field+'_text']=JSON.stringify(value);p[field]=JSON.parse(p[field+'_text']);};
  async function http(t,e){const server=f.createApp({changesRouter:f.createChangesRouter({engine:e,assertAvailable:()=>{}})}).listen(0,'127.0.0.1');await once(server,'listening');
    t.after(async()=>{server.closeAllConnections();await new Promise(done=>server.close(done));});
    return async(path,body,{actor=f.actor,origin=process.env.FRONTEND_ORIGIN,method='POST'}={})=>{
      const headers={'Content-Type':'application/json',Origin:origin};if(actor)headers.Cookie=`mappr_anon=${actor}.${createHmac('sha256',process.env.COOKIE_SECRET).update(actor).digest('hex')}`;
      const r=await fetch(`http://127.0.0.1:${server.address().port}/maps/${f.mapA}${path}`,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),text=await r.text();
      return{status:r.status,headers:r.headers,text,body:/json/.test(r.headers.get('content-type')??'')?parseSchemaJson(text):text};
    };}
  for(const intent of [false,true])for(const shape of ['ordinary','empty','old generator'])test(`README R7 ${intent?'reaffirm':'content'} Apply ${shape} publishes complete linked evidence`,async()=>{
    const base=seed({empty:shape==='empty',old:shape==='old generator'});if(intent&&shape!=='old generator')advance(s=>{s.product.summary='Current source';});
    const e=engine(),p=(await preview(e,intent)).response,before=copy(db().maps.get(f.mapA).data),count=calls.length,usage=JSON.stringify(db().usage);
    const r=(await apply(e,p)).response,v=p.baseRevision+1;assert.equal(r.revision,v);assert.equal(r.version,v);assert.equal(r.readmeIntent,intent?'reaffirm_source':'edit_content');
    assert.ok(schemaJsonEqual(r.data,before));assert.deepEqual(db().maps.get(f.mapA).data,before);assert.equal(calls.length,count);assert.equal(JSON.stringify(db().usage),usage);
    assert.equal(r.readme.createdAt,new Date(base.record.created_at).toISOString());assert.equal(r.readme.updatedAt,r.appliedAt);assert.equal(r.protection.required,true);
    const h=db().history.find(v=>v.proposal_id===p.proposalId),g=db().artifactGenerations.get(r.readme.generationId),stored=db().proposals.get(p.proposalId);
    assert.equal(h.summary,'README documentation updated');assert.equal(g.origin,'review_edit');assert.equal(g.parent_id,base.generation_id);assert.equal(g.source_revision,v);
    assert.equal(h.change_metadata.readmeEvent.eventVersion,1);assert.equal(h.change_metadata.readmeEvent.publication.generationId,g.id);assert.equal(stored.state,'applied');
    assert.equal(r.diff.readme.sourceReaffirmed,intent);assert.ok(schemaJsonEqual(r.diff,p.diff));assert.ok(schemaJsonEqual(r.readme.gettingStarted,p.diff.readme.after.gettingStarted));
    if(intent){assert.ok(schemaJsonEqual(r.diff.readme.before,r.diff.readme.after));assert.deepEqual(r.diff.readme.changedFields,[]);}
    const {resolveArtifact}=await import('../../src/services/artifacts/provenance.ts');const client=await db().connect();
    try{const selected=await resolveArtifact(client,f.mapA,'readme',{system:before,revision:v});assert.equal(selected.row.generation_id,g.id);assert.equal(selected.metadata.status,'fresh');}finally{client.release();}
    f.assertReleased();
  });
  test('README R7 exact mapped reorder/insert/remove/update preserves reviewed raw nested numbers and prototypes',async()=>{
    seed();const operations=[op('Updated introduction'),{op:'set_field',path:'readme.gettingStarted',value:[{description:'Duplicate',command:''},{description:'Changed mapped',command:null},{description:'New',command:null}],sourceIndices:[1,0,null]}];
    const e=engine(async()=>({operations})),p=(await preview(e)).response,r=(await apply(e,p)).response;
    assert.ok(schemaJsonEqual(r.diff,p.diff));assert.equal(r.readme.gettingStarted[1].__proto__.data,true);assert.equal({}.data,undefined);
    const raw=db().proposals.get(p.proposalId).apply_receipt_text;for(const token of ['9007199254740992','9007199254740993','-9007199254740993','0.123456789012345678901','1.234567890123456789e30'])assert.ok(raw.includes(token));
    assert.equal(r.diff.readme.gettingStarted.positions.length,2);assert.equal(r.diff.readme.gettingStarted.changed.length,1);f.assertReleased();
  });
  for(const intent of [false,true])test(`README R7 ${intent?'reaffirm':'content'} original HTTP receipt replays after expiry/revision/head changes exactly`,async t=>{
    seed();if(intent)advance(s=>{s.product.summary='B';});const e=engine(),p=(await preview(e,intent)).response,send=await http(t,e),body={approved:true,expectedBaseRevision:p.baseRevision};
    const first=await send(`/changes/${p.proposalId}/apply`,body);assert.equal(first.status,200);assert.equal(first.headers.get('cache-control'),'no-store');assert.match(first.headers.get('vary'),/Cookie/);
    assert.ok(first.text.includes('9007199254740993'));assert.ok(first.text.includes('0.123456789012345678901'));assert.equal(first.text.includes('_readmeArtifact'),false);
    advance(s=>{s.product.summary='Later';});db().clock=new Date(+db().clock+1000000);db().trackedArtifacts.set('readme',[]);const before=persisted(),count=calls.length;
    const replay=await send(`/changes/${p.proposalId}/apply`,body);assert.equal(replay.status,200);assert.equal(replay.headers.get('idempotency-replayed'),'true');assert.equal(replay.text,first.text);
    assert.equal(persisted(),before);assert.equal(calls.length,count);f.assertReleased();
  });
  for(const intent of [false,true])test(`README R7 ${intent?'reaffirm':'content'} Reject/replay changes no publication or allowance`,async t=>{
    seed();if(intent)advance(s=>{s.product.summary='B';});const e=engine(),p=(await preview(e,intent)).response,send=await http(t,e),body={rejected:true,expectedBaseRevision:p.baseRevision},before=persisted(),count=calls.length;
    const first=await send(`/changes/${p.proposalId}/reject`,body);assert.equal(first.status,200);advance();db().clock=new Date(+db().clock+1000000);
    const replay=await send(`/changes/${p.proposalId}/reject`,body);assert.equal(replay.text,first.text);assert.equal(replay.headers.get('idempotency-replayed'),'true');assert.equal(calls.length,count);
    await rejects(()=>apply(e,p),'proposal_rejected');assert.equal(db().artifactGenerations.size,1);assert.equal(db().proposals.get(p.proposalId).state,'failed');
    assert.equal(JSON.parse(before).usage.length,db().usage.length);f.assertReleased();
  });
  for(const stage of ['readme-commit-project','readme-update','readme-snapshot','readme-insert','readme-provenance','readme-attach','readme-applied','commit'])for(const intent of [false,true])
    test(`README R7 ${intent?'reaffirm':'content'} rollback at ${stage} is complete`,async()=>{
      seed();if(intent)advance(s=>{s.product.summary='B';});const e=engine(),p=(await preview(e,intent)).response,before=persisted(),count=calls.length;db().failAt=stage;
      await assert.rejects(()=>apply(e,p));assert.equal(persisted(),before);assert.equal(db().proposals.get(p.proposalId).state,'ready');assert.equal(calls.length,count);f.assertReleased();
    });
  for(const field of ['request digest','context','intent','processor','policy','original source','record text','base identity','head token','slot token','protection','operations','candidate hash','diff','warnings','affected sections','summary','response identity','ready time','expiry'])
    test('README R7 independently rejects tampered '+field,async()=>{
      seed();const e=engine(),ready=(await preview(e)).response,p=db().proposals.get(ready.proposalId),before=persisted();
      const request=edit=>editStored(p,'request_payload',edit),response=edit=>editStored(p,'preview_response',edit);
      switch(field){case'request digest':p.request_digest='f'.repeat(64);break;case'context':request(r=>{r.context.selectedTarget={kind:'feature',id:'x'};});break;
        case'intent':request(r=>{r.readmeIntent='reaffirm_source';});break;case'processor':p.generator_id='readme-reaffirmation:deterministic-v1';break;
        case'policy':p.validation_policy.operations='forged';break;case'original source':request(r=>{r._readmeArtifact.sourceText+=' ';});break;
        case'record text':request(r=>{r._readmeArtifact.recordText+=' ';});break;case'base identity':response(r=>{r.baseArtifact.generationId=randomUUID();});break;
        case'head token':request(r=>{r._readmeArtifact.headToken='0'.repeat(64);});break;case'slot token':request(r=>{r._readmeArtifact.slotToken='wrong';});break;
        case'protection':request(r=>{r._readmeArtifact.protection.required=true;});break;case'operations':response(r=>{r.operations[0].value='Forged candidate';});break;
        case'candidate hash':p.candidate_fingerprint='0'.repeat(64);break;case'diff':response(r=>{r.diff.readme.after.overview='forged';});break;
        case'warnings':response(r=>{r.warnings=[];});break;case'affected sections':response(r=>{r.affectedSections=['architecture'];});break;
        case'summary':response(r=>{r.summary='private untrusted summary';});break;case'response identity':response(r=>{r.proposalId=randomUUID();});break;
        case'ready time':p.ready_at=new Date(+p.ready_at+1);break;case'expiry':p.expires_at=new Date(+p.expires_at+1);break;}
      await rejects(()=>apply(e,ready),'proposal_obsolete');assert.equal(persisted(),before);f.assertReleased();
    });
  for(const mode of ['revision','equal JSON revision','A B A','same-slot head','cross-slot head','target slot'])test('README R7 current-state protection '+mode,async()=>{
    const original=seed();if(mode==='cross-slot head')advance();const e=engine(),p=(await preview(e)).response;
    if(mode==='revision')advance(s=>{s.product.summary='Changed';});else if(mode==='equal JSON revision')advance();else if(mode==='A B A'){const summary=db().maps.get(f.mapA).data.product.summary;advance(s=>{s.product.summary='B';});advance(s=>{s.product.summary=summary;});}
    else if(mode==='target slot'){const row=copy(original);row.record.id=randomUUID();row.record.version=p.baseRevision+1;row.payload_text=JSON.stringify(row.record);row.provenance=null;row.generation_id=null;db().trackedArtifacts.get('readme').push(row);}
    else{const row=copy(original);row.generation_id=randomUUID();row.provenance.id=row.generation_id;db().trackedArtifacts.set('readme',[row]);}
    const before=persisted();await rejects(()=>apply(e,p),mode==='target slot'?'artifact_conflict':mode.includes('head')?'artifact_conflict':'revision_conflict');assert.equal(persisted(),before);f.assertReleased();
  });
  for(const corrupt of ['generation','parent','proposal','receipt','event','source','attachment'])test('README R7 final staged '+corrupt+' corruption rolls back',async()=>{
    seed();const e=engine(),p=(await preview(e)).response,before=persisted();db().onReadmeEvidence=(rows)=>{
      if(!rows.some(r=>r.evidence_kind==='generation'))return;
      if(['generation','proposal','event'].includes(corrupt)){const kind=corrupt==='event'?'version':corrupt;rows.splice(rows.findIndex(r=>r.evidence_kind===kind),1);}
      else if(corrupt==='parent')rows.find(r=>r.evidence_kind==='generation').parent_text=null;
      else if(corrupt==='source')rows.find(r=>r.evidence_kind==='generation').source_text+=' ';
      else if(corrupt==='receipt'){const r=rows.find(r=>r.evidence_kind==='proposal'),value=parseSchemaJson(r.evidence_text);value.apply_receipt.readme.overview='Tampered';r.evidence_text=JSON.stringify(value);}
      else if(corrupt==='attachment'){const r=rows.find(r=>r.evidence_kind==='generation'),value=parseSchemaJson(r.evidence_text);value.payload_fingerprint='f'.repeat(64);r.evidence_text=JSON.stringify(value);}
    };
    await rejects(()=>apply(e,p),'temporarily_unavailable');assert.equal(persisted(),before);assert.equal(db().proposals.get(p.proposalId).state,'ready');f.assertReleased();
  });
  test('README R7 sticky head survives stale source reversion and later reviewed publication',async()=>{
    seed();const e=engine(),first=(await apply(e,(await preview(e)).response)).response;advance(s=>{s.product.summary='B';});
    const second=(await apply(e,(await preview(e,true)).response)).response;assert.equal(second.protection.firstReviewedRevision,first.revision);
    advance(s=>{s.product.summary='Original summary';});const {resolveArtifact}=await import('../../src/services/artifacts/provenance.ts'),client=await db().connect();
    try{const selected=await resolveArtifact(client,f.mapA,'readme',{system:db().maps.get(f.mapA).data,revision:db().maps.get(f.mapA).current_revision});assert.equal(selected.row.generation_id,second.readme.generationId);assert.equal(selected.metadata.status,'stale');}finally{client.release();}f.assertReleased();
  });
  for(const variant of ['duplicate Apply','Apply Reject','Reject Apply','distinct proposals'])test('README R7 controlled race '+variant,{timeout:15000},async()=>{
    seed();const e=engine(),p=(await preview(e)).response,q=variant==='distinct proposals'?(await preview(e)).response:p;
    if(variant==='Reject Apply'){const outcomes=await Promise.allSettled([reject(e,p),apply(e,p)]);assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);assert.equal(db().maps.get(f.mapA).current_revision,1);}
    else{const enter=deferred(),release=deferred(),wait=deferred();db().onReadmeUpdate=async()=>{enter.resolve();await release.promise;};db().onWait=id=>{if(id===f.mapA)wait.resolve();};
      const first=apply(e,p);await enter.promise;const next=(variant==='Apply Reject'?reject(e,p):apply(e,q)).then(value=>({value}),error=>({error}));await wait.promise;release.resolve();
      const result=await first,other=await next;assert.equal(result.response.status,'applied');if(variant==='duplicate Apply'){assert.equal(other.value.replayed,true);assert.ok(schemaJsonEqual(other.value.response,result.response));}else assert.ok(other.error);
      assert.equal(db().maps.get(f.mapA).current_revision,2);assert.equal(db().artifactGenerations.size,2);
    }f.assertReleased();
  });
  for(const intent of [false,true])test(`README R7 ${intent?'reaffirm':'content'} lost Apply COMMIT acknowledgment recovers original receipt`,async()=>{
    seed();if(intent)advance(s=>{s.product.summary='B';});const e=engine(),p=(await preview(e,intent)).response;db().uncertainCommit=true;
    await assert.rejects(()=>apply(e,p));assert.equal(db().proposals.get(p.proposalId).state,'applied');const before=persisted();
    const r=await apply(e,p);assert.equal(r.replayed,true);assert.equal(persisted(),before);assert.equal(r.response.revision,p.baseRevision+1);f.assertReleased();
  });
  test('README R7 legacy POST is denied before allowance/provider after first actual reviewed Apply',async t=>{
    seed();const e=engine(),p=(await preview(e)).response;await apply(e,p);const send=await http(t,e),before=persisted(),count=calls.length;
    const denied=await send('/readme',{});assert.equal(denied.status,409);assert.deepEqual(denied.body,{error:'readme_review_required',message:'Review a README replacement before publishing it.'});assert.equal(persisted(),before);assert.equal(calls.length,count);f.assertReleased();
  });
  for(const winner of ['review','generation'])test('README R7 actual generator versus reviewed Apply '+winner+' wins',{timeout:15000},async()=>{
    const base=seed(),{captureArtifactSource,publishArtifact}=await import('../../src/services/artifacts/provenance.ts');
    const source=await captureArtifactSource(f.mapA,f.actor,'readme'),e=engine(),p=(await preview(e)).response;
    const enter=deferred(),release=deferred(),wait=deferred();db().onWait=id=>{if(id===f.mapA)wait.resolve();};
    const write=async client=>{if(winner==='generation'){enter.resolve();await release.promise;}await client.query('/* fixture:readme-generate */ SELECT 1',[f.mapA,source.revision,JSON.stringify({overview:'Regenerated',gettingStarted:[]}),base.payload_text,db().clock]);return{};};
    if(winner==='review'){
      db().onReadmeUpdate=async()=>{enter.resolve();await release.promise;};const reviewed=apply(e,p);await enter.promise;
      const generation=publishArtifact(source,f.actor,write).then(value=>({value}),error=>({error}));await wait.promise;release.resolve();await reviewed;assert.equal((await generation).error.code,'readme_review_required');
    }else{
      const generated=publishArtifact(source,f.actor,write);await enter.promise;const reviewed=apply(e,p).then(value=>({value}),error=>({error}));await wait.promise;release.resolve();await generated;assert.equal((await reviewed).error.code,'artifact_conflict');
    }f.assertReleased();
  });
  for(const method of ['apply','reject'])test('README R7 '+method+' session/owner/Origin and strict decision bodies',async t=>{
    seed();const e=engine(),p=(await preview(e)).response,send=await http(t,e),body={[method==='apply'?'approved':'rejected']:true,expectedBaseRevision:p.baseRevision};
    for(const [options,status]of[[{actor:null},401],[{actor:f.stranger},404],[{origin:'https://other.invalid'},403]])assert.equal((await send(`/changes/${p.proposalId}/${method}`,body,options)).status,status);
    for(const extra of [{operations:[]},{sourceFingerprint:'x'},{content:'x'},JSON.parse('{"__proto__":{"unexpected":true}}')])assert.equal((await send(`/changes/${p.proposalId}/${method}`,{...body,...extra})).status,400);
    assert.equal((await send(`/changes/${p.proposalId}/${method}`,{...body,expectedBaseRevision:2})).status,409);assert.equal(db().proposals.get(p.proposalId).state,'ready');f.assertReleased();
  });
  for(const intent of [false,true])test('README R7 expired '+(intent?'reaffirm':'content')+' Apply cannot publish',async()=>{
    seed();if(intent)advance(s=>{s.product.summary='B';});const e=engine(),p=(await preview(e,intent)).response,before=persisted();db().clock=new Date(+db().clock+900000);
    await rejects(()=>apply(e,p),'proposal_expired');await rejects(()=>apply(e,p),'proposal_expired');assert.equal(persisted(),before);assert.equal(db().proposals.get(p.proposalId).state,'expired');f.assertReleased();
  });
  test('README R7 receipt corruption fails safely without current-head reconstruction',async()=>{
    seed();const e=engine(),p=(await preview(e)).response;await apply(e,p);const row=db().proposals.get(p.proposalId);
    editStored(row,'apply_receipt',r=>{r.diff.readme.after.gettingStarted[0].ext.large=9007199254740992;});const before=persisted();await rejects(()=>apply(e,p),'proposal_obsolete');assert.equal(persisted(),before);f.assertReleased();
  });
  for(const [name,value,sourceIndices]of[
    ['remove one',[{description:'Duplicate',command:null}],[0]],['remove all',[],[]],
    ['null to empty',[{description:'Duplicate',command:''},{description:'Duplicate',command:''}],[0,1]],
    ['reorder only',[{description:'Duplicate',command:''},{description:'Duplicate',command:null}],[1,0]],
    ['new only',[{description:'',command:null}],[null]],
  ])test('README R7 setup publication '+name,async()=>{
    seed();const e=engine(async()=>({operations:[{op:'set_field',path:'readme.gettingStarted',value,sourceIndices}]})),p=(await preview(e)).response;
    const receipt=(await apply(e,p)).response;assert.ok(schemaJsonEqual(receipt.diff,p.diff));assert.ok(schemaJsonEqual(receipt.readme.gettingStarted,p.diff.readme.after.gettingStarted));f.assertReleased();
  });
  for(const intent of [false,true])test('README R7 original '+(intent?'deterministic':'AI')+' ready Preview replays after actual Apply',async()=>{
    seed();if(intent)advance(s=>{s.product.summary='B';});const e=engine(),key=randomUUID(),body=input(intent),first=await e.preview(f.mapA,f.actor,key,body);
    await apply(e,first.response);const before=persisted(),count=calls.length;const replay=await e.preview(f.mapA,f.actor,key,body);
    assert.equal(replay.replayed,true);assert.ok(schemaJsonEqual(replay.response,first.response));assert.equal(persisted(),before);
    assert.equal(calls.filter(x=>x==='ready').length,intent?0:1);if(intent)assert.equal(calls.length,count);f.assertReleased();
  });
  test('README R7 terminal decisions do not consume or refund deterministic request capacity',async()=>{
    seed();advance(s=>{s.product.summary='B';});const e=engine(),proposals=[];for(let i=0;i<5;i++)proposals.push((await preview(e,true)).response);
    await apply(e,proposals[0]);await reject(e,proposals[1]);advance(s=>{s.product.summary='C';});
    await rejects(()=>preview(e,true),'attempt_limit_exceeded');assert.equal(db().proposals.size,5);assert.deepEqual(calls,[]);f.assertReleased();
  });
  for(const field of ['extra root','protection','source','identity','canonical data','private freshness','null freshness'])test('README R7 saved receipt rejects '+field+' tampering',async()=>{
    seed();const e=engine(),p=(await preview(e)).response;await apply(e,p);const row=db().proposals.get(p.proposalId),before=persisted();
    editStored(row,'apply_receipt',r=>{
      if(field==='extra root')r.privatePrompt='Do not expose';if(field==='protection')r.protection.firstReviewedRevision=1;
      if(field==='source')r.readme.sourceFingerprint='f'.repeat(64);if(field==='identity')r.proposalId=randomUUID();
      if(field==='canonical data')r.data.product.summary='Not approved';if(field==='private freshness')r.artifactFreshness.readme.secret='Do not expose';
      if(field==='null freshness')r.artifactFreshness.readme.sourceRevision=null;
    });await rejects(()=>apply(e,p),'proposal_obsolete');assert.equal(persisted(),before);f.assertReleased();
  });
  test('README R7 tampered rejection and failure details cannot leak private data',async t=>{
    seed();const e=engine(),p=(await preview(e)).response;await reject(e,p);const row=db().proposals.get(p.proposalId);row.terminal_error.details.secret='private-error-sentinel';
    const send=await http(t,e);for(const method of ['apply','reject']){const r=await send(`/changes/${p.proposalId}/${method}`,{[method==='apply'?'approved':'rejected']:true,expectedBaseRevision:p.baseRevision});assert.equal(r.body.error,'proposal_obsolete');assert.equal(r.text.includes('private-error-sentinel'),false);}f.assertReleased();
  });
  test('README R7 current tracked GET/export and owner stale inspection use the actual protected publication',async t=>{
    seed();const e=engine(),receipt=(await apply(e,(await preview(e)).response)).response,send=await http(t,e);
    const tracked=await send('/readme?freshness=tracked',undefined,{method:'GET'});assert.equal(tracked.status,200);assert.equal(tracked.body.generationId,receipt.readme.generationId);assert.ok(tracked.text.includes('9007199254740993'));
    const markdown=await send('/readme/markdown',undefined,{method:'GET'});assert.equal(markdown.status,200);assert.match(markdown.text,/Reviewed prose/);
    advance(s=>{s.product.summary='B';});const stale=await send('/readme/markdown',undefined,{method:'GET'});assert.equal(stale.status,409);
    const inspection=await send('/readme?freshness=tracked&includeStale=true',undefined,{method:'GET'});assert.equal(inspection.status,200);assert.equal(inspection.body.generationId,receipt.readme.generationId);assert.equal(inspection.body.inspectionOnly,true);f.assertReleased();
  });
  test('README R7 record timestamp comes from the locked map SQL value, not a Date parameter',async()=>{
    seed();const e=engine(),p=(await preview(e)).response;await apply(e,p);
    const sql=db().queries.find(s=>s.startsWith('/* readme:review-insert */'));assert.match(sql,/m.updated_at FROM public.maps m/);assert.doesNotMatch(sql,/clock_timestamp\(\)/);f.assertReleased();
  });
}
