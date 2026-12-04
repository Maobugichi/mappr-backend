import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { mock } from 'node:test';
import { DOCUMENT_COLLECTION_MAX_BYTES, DocumentRenderError, renderDocumentSchema } from '../../src/services/documentRender.ts';

const fixture=JSON.parse(readFileSync(new URL('../fixtures/document-r4.json',import.meta.url),'utf8'));
const field=(name='label',extra={})=>({name,type:'string',required:false,enumValues:null,relation:null,...extra});
const collection=(collectionName='records',fields=[field()],entityId=collectionName)=>({entityId,collectionName,fields});
const ref=(name='target',targetEntityId='target',type='objectId')=>field(name,{type,relation:{kind:'reference',targetEntityId}});

// Consume the ENTIRE generated wrapper as a fixed grammar, decoding JSON string
// literals and their JSON text. Never eval, runInContext or execute the script.
const jsonString='"(?:[^"\\\\\u0000-\u001f]|\\\\(?:["\\\\/bfnrt]|u[0-9a-fA-F]{4}))*"';
function readScript(script) {
  assert.doesNotMatch(script,/[\u2028\u2029]/,'line separators must be escaped in JavaScript source');
  const statement=new RegExp(`db\\.createCollection\\((${jsonString}), \\{\\n  validator: JSON\\.parse\\((${jsonString})\\)\\n\\}\\);`,'y');
  const result=[];let at=0;
  while(at<script.length){
    statement.lastIndex=at;const match=statement.exec(script);assert.ok(match,`only the accepted wrapper at offset ${at}`);
    const name=JSON.parse(match[1]),text=JSON.parse(match[2]),validator=JSON.parse(text);
    assert.equal(typeof name,'string');assert.deepEqual(Object.keys(validator),['$jsonSchema']);
    result.push({name,validator:validator.$jsonSchema,text});at=statement.lastIndex;
    if(at<script.length){assert.equal(script.slice(at,at+2),'\n\n');at+=2;}
  }
  return result;
}
function exported(collections) {return readScript(renderDocumentSchema(collections));}
function denied(collections,code,path) {
  const before=structuredClone(collections);
  assert.throws(()=>renderDocumentSchema(collections),error=>{
    assert.ok(error instanceof DocumentRenderError);assert.equal(error.code,code);
    assert.equal(error.message,'The document schema cannot be exported faithfully.');
    if(path)assert.deepEqual(error.path,path);return true;
  });
  assert.deepEqual(collections,before);
}

for(const ids of [[],['id'],['_id'],['id','_id']]) {
  const names=[...ids,'label'];
  for(let flags=0;flags<2**names.length;flags++)for(const reverse of [false,true]) {
    test(`identity ${JSON.stringify(ids)} required-mask ${flags}, reverse ${reverse}`,()=>{
      const fields=names.map((name,index)=>field(name,{type:name==='_id'||(name==='id'&&ids.length===1)?'objectId':'string',required:Boolean(flags&(1<<index)),raw:{ordered:[2,1]}}));
      if(reverse)fields.reverse();
      const input=[collection('records',fields)],before=structuredClone(input),[{validator}]=exported(input);
      const expectedKeys=fields.map(f=>f.name==='id'&&!ids.includes('_id')?'_id':f.name);
      assert.deepEqual(Object.keys(validator.properties),expectedKeys);
      assert.deepEqual(validator.required??[],fields.filter(f=>f.required).map(f=>f.name==='id'&&!ids.includes('_id')?'_id':f.name));
      fields.forEach((f,index)=>assert.deepEqual(validator.properties[expectedKeys[index]],{bsonType:fixture.bsonTypes[f.type]}));
      assert.equal(Object.hasOwn(validator,'additionalProperties'),false,'no invented identity/strictness rule');
      assert.deepEqual(input,before);
    });
  }
}

test('special property names survive both serialization boundaries as own properties with no prototype changes',()=>{
  const input=[structuredClone(fixture.specialCollection)],before=structuredClone(input);
  const prototype=Object.getOwnPropertyDescriptors(Object.prototype),[{validator}]=exported(input);
  assert.deepEqual(Object.getOwnPropertyDescriptors(Object.prototype),prototype);
  assert.equal(Object.getPrototypeOf(validator.properties),Object.prototype,'JSON.parse gives an ordinary, unmodified prototype');
  assert.deepEqual(Object.keys(validator.properties),input[0].fields.map(f=>f.name));
  for(const name of ['__proto__','constructor','prototype','hasOwnProperty'])assert.ok(Object.hasOwn(validator.properties,name));
  assert.deepEqual(validator.properties.__proto__,{bsonType:'object'});
  assert.deepEqual(validator.properties.prototype,{bsonType:'string',enum:['','__proto__','constructor']});
  assert.deepEqual(validator.required,['__proto__','prototype','cost$usd','id']);
  assert.deepEqual(input,before);assert.equal(Object.getPrototypeOf(input[0].extension),Object.prototype);
  assert.ok(Object.hasOwn(input[0].extension,'__proto__'));
});

test('every declared BSON type is retained, including legacy custom scalar/object identity types',()=>{
  const fields=Object.keys(fixture.bsonTypes).map(type=>field(type,{type,enumValues:type==='enum'?fixture.labels:null}));
  const [{validator}]=exported([collection('types',fields)]);
  for(const f of fields){assert.equal(validator.properties[f.name].bsonType,fixture.bsonTypes[f.type]);
    assert.deepEqual(validator.properties[f.name],{bsonType:fixture.bsonTypes[f.type],...(f.type==='enum'?{enum:fixture.labels}:{})});}
  for(const name of ['id','_id'])for(const type of Object.keys(fixture.bsonTypes).filter(type=>type!=='array')){
    const [{validator:custom}]=exported([collection('legacy',[field(name,{type,enumValues:type==='enum'?['legacy']:null})])]);
    assert.equal(custom.properties._id.bsonType,fixture.bsonTypes[type]);assert.equal(custom.required,undefined);
  }
});

test('JSON transport preserves script-looking strings, delimiters, Unicode and control characters as data',()=>{
  const attack='" ); db.dropDatabase(); // \\ \n\t \u2028\u2029 </script> 😀';
  const name='logs.\"\\\n\u2028\u2029';
  const c=collection(name,[field(attack,{type:'enum',required:true,enumValues:[...fixture.labels,attack,'\u0001\r\n\t']})]);
  // Field dots are independently invalid for $jsonSchema. Use a permitted
  // injection-looking name while retaining the full attack in its enum values.
  c.fields[0].name='" ); dropDatabase(); // \\ \n\t\u2028\u2029 😀';
  const script=renderDocumentSchema([c]),[{name:actualName,validator}]=readScript(script);
  assert.equal(actualName,name);assert.deepEqual(validator.properties[c.fields[0].name].enum,c.fields[0].enumValues);
  assert.deepEqual(validator.required,[c.fields[0].name]);
  assert.ok(script.includes('JSON.parse('));assert.ok(script.includes('\\u2028'));assert.ok(script.includes('\\u2029'));
});

test('generated-empty artifacts and collections without fields do not acquire identity or required fields',()=>{
  assert.equal(renderDocumentSchema([]),'');assert.deepEqual(readScript(''),[]);
  assert.deepEqual(exported([collection('empty',[])])[0].validator,{bsonType:'object',properties:{}});
});

test('namespace arithmetic reserves the complete accepted database budget',()=>{
  assert.equal(DOCUMENT_COLLECTION_MAX_BYTES,191);
  assert.equal(63+1+DOCUMENT_COLLECTION_MAX_BYTES,255);
  for(const name of ['a'.repeat(191),'é'.repeat(95)+'x','😀'.repeat(47)+'abc']){
    assert.equal(Buffer.byteLength(name,'utf8'),191);assert.equal(exported([collection(name)])[0].name,name);
    denied([collection(name+'x')],'invalid_identifier',['collections',0,'collectionName']);
  }
});
for(const name of ['audit.logs','123 starts here','system','System.logs','users.System.logs','é','e\u0301','😀','__proto__','hasOwnProperty','a"\\b','a\n\tb']) {
  test(`permitted collection name ${JSON.stringify(name)} stays literal`,()=>assert.equal(exported([collection(name)])[0].name,name));
}
for(const name of ['', 'system.logs','a.system.logs','$users','a$b','x\0y','\ud800','x\udfff']) {
  test(`invalid collection name ${JSON.stringify(name)} fails before script output`,()=>denied([collection(name)],'invalid_identifier',['collections',0,'collectionName']));
}
for(const name of ['cost$usd','a b','😀','constructor','prototype','__proto__','hasOwnProperty','a'.repeat(256),'é'.repeat(300),'x\n\t']) {
  test(`permitted field ${JSON.stringify(name.slice(0,20))} has no SQL/standalone byte ceiling`,()=>{
    assert.deepEqual(Object.keys(exported([collection('records',[field(name)])])[0].validator.properties),[name]);
  });
}
for(const name of ['', '$value','x.y','a\0b','\ud800','x\udfff']) {
  test(`unsupported validator field ${JSON.stringify(name)} is rejected rather than rewritten`,()=>denied([collection('records',[field(name)])],'invalid_identifier',['collections',0,'fields',0,'name']));
}

test('names use exact case-sensitive equality without Unicode normalization or SQL folding',()=>{
  const names=['Paid','paid','é','e\u0301','K','K'];
  assert.equal(exported(names.map(name=>collection(name))).length,names.length);
  assert.deepEqual(Object.keys(exported([collection('names',names.map(name=>field(name)))])[0].validator.properties),names);
});
for(const name of ['id','_id','__proto__','constructor','same'])test(`duplicate raw field ${name} never becomes last-writer wins`,()=>{
  denied([collection('records',[field(name),field(name,{type:'integer',required:true})])],'duplicate_identifier',['collections',0,'fields',1,'name']);
});
test('duplicate collection names fail even with different entity IDs',()=>denied([collection('same',[],'a'),collection('same',[],'b')],'duplicate_identifier',['collections',1,'collectionName']));

for(const [label,fields,valid] of [
  ['implicit identity',[],true],['raw id ObjectId',[field('id',{type:'objectId'})],true],
  ['literal _id ObjectId',[field('_id',{type:'objectId'})],true],
  ['both, literal identity wins',[field('id'),field('_id',{type:'objectId'})],true],
  ['both, ordinary id cannot disguise custom identity',[field('id',{type:'objectId'}),field('_id')],false],
  ['custom raw identity',[field('id')],false],['custom literal identity',[field('_id',{type:'integer'})],false],
])for(const reverse of [false,true])test(`reference target ${label}, reverse ${reverse}`,()=>{
  const target=collection('targets',reverse?[...fields].reverse():fields,'target');
  const source=collection('sources',[ref(),ref('targets','target','array')],'source');
  if(!valid){denied([target,source],'invalid_reference');return;}
  const input=[target,source],before=structuredClone(input),[, {validator}]=exported(input);
  assert.deepEqual(validator.properties.target,{bsonType:'objectId',description:"References target's _id (single ObjectId)."});
  assert.deepEqual(validator.properties.targets,{bsonType:'array',description:"References target's _id (array of ObjectIds).",items:{bsonType:'objectId'}});
  assert.deepEqual(input,before);assert.equal(validator.required,undefined);
});

test('relationships preserve metadata and describe rather than enforce references/embedded shapes',()=>{
  const relation={kind:'embed',targetEntityId:'not_emitted',extension:{order:[3,1]}};
  const input=[collection('records',[field('object',{type:'object',relation}),field('objects',{type:'array',required:true,relation})])];
  const before=structuredClone(input),[{validator}]=exported(input);
  assert.deepEqual(validator.properties.object,{bsonType:'object',description:'Embeds not_emitted (single embedded document) — shape not enforced here.'});
  assert.deepEqual(validator.properties.objects,{bsonType:'array',description:'Embeds not_emitted (array of embedded documents) — shape not enforced here.'});
  assert.deepEqual(validator.required,['objects']);assert.deepEqual(input,before);
});
test('reference descriptors safely transport target IDs containing JavaScript-looking text',()=>{
  const id='" ); throw new Error(); // \u2028\u2029';
  const [, {validator}]=exported([collection('target',[],id),collection('source',[ref('target',id)])]);
  assert.equal(validator.properties.target.description,`References ${id}'s _id (single ObjectId).`);
});
for(const [label,input] of [
  ['missing target',[collection('source',[ref()])]],
  ['ambiguous target',[collection('a',[],'target'),collection('b',[],'target'),collection('source',[ref()])]],
  ['case mismatch',[collection('a',[],'Target'),collection('source',[ref()])]],
  ['invalid reference type',[collection('a',[],'target'),collection('source',[ref('target','target','string')])]],
  ['invalid embed type',[collection('source',[field('embedded',{relation:{kind:'embed',targetEntityId:'entity'}})])]],
  ['empty target',[collection('source',[ref('target','')])]],
])test(`unsupported relation ${label} fails rather than producing a misleading descriptor`,()=>denied(input,'invalid_reference'));

test('array-valued effective identities fail while an ordinary raw id array survives with literal _id',()=>{
  for(const name of ['id','_id'])denied([collection('records',[field(name,{type:'array'})])],'invalid_schema');
  assert.equal(exported([collection('records',[field('id',{type:'array'}),field('_id',{type:'objectId'})])])[0].validator.properties.id.bsonType,'array');
});

test('Mongo enum domains retain complete ordered labels without importing the SQL scalar limit',()=>{
  const values=[...fixture.labels,'😀'.repeat(256),'x'.repeat(1000)];
  assert.deepEqual(exported([collection('records',[field('status',{type:'enum',enumValues:values})])])[0].validator.properties.status.enum,values);
});
for(const [label,value,code] of [
  ['empty',[],'invalid_enum'],['null',null,'invalid_enum'],['duplicate',['a','a'],'invalid_enum'],
  ['duplicate empty',['',''],'invalid_enum'],['malformed',['\ud800'],'unrepresentable_literal'],['NUL',['\0'],'unrepresentable_literal'],
  ['wrong type',[1],'invalid_schema'],['missing',undefined,'invalid_schema'],
])test(`invalid enum ${label} cannot silently become an unrestricted string`,()=>denied([collection('records',[field('status',{type:'enum',enumValues:value})])],code));
test('non-enum arrays do not gain invented restrictions',()=>{
  denied([collection('records',[field('label',{enumValues:['x']})])],'invalid_enum');
  assert.deepEqual(exported([collection()])[0].validator.properties.label,{bsonType:'string'});
});
test('malformed declared schema fails safely without projecting away unknown raw extensions',()=>{
  for(const input of [null,{},[collection('records',[field('x',{type:'__proto__'})])],[collection('records',[field('x',{required:'true'})])]])denied(input,'invalid_schema');
});

test('existing mocked generation synthesis produces valid many-to-many reference exports without changing generator behavior',async()=>{
  let calls=0;
  mock.module(new URL('../../src/services/aiClient.ts',import.meta.url).href,{namedExports:{
    AIGenerationError:class extends Error{},generateStructured:async()=>{calls++;return {collections:structuredClone(fixture.generatedCollections)};},
  }});
  const {generateDocumentSchema}=await import('../../src/services/documentSchema.ts');
  const system={dataModel:{entities:[{id:'user',name:'User',fields:[]},{id:'team',name:'Team',fields:[]}],relations:[{from:'user',to:'team',type:'many-to-many'}]}};
  const result=await generateDocumentSchema(system),before=structuredClone(result),output=exported(result);
  assert.equal(calls,1);assert.equal(output.length,2);
  assert.deepEqual(output[0].validator.properties.team_ids,{bsonType:'array',description:"References team's _id (array of ObjectIds).",items:{bsonType:'objectId'}});
  assert.deepEqual(output[1].validator.properties.user_ids,{bsonType:'array',description:"References user's _id (array of ObjectIds).",items:{bsonType:'objectId'}});
  assert.deepEqual(output[0].validator.required,['_id']);assert.equal(output[1].validator.required,undefined);
  assert.deepEqual(result,before);
});
