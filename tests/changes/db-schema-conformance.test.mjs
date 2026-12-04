import assert from 'node:assert/strict';
import { readmeR8TransferEntry } from '../fixtures/readme-r8-source-transition.mjs';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync,writeFileSync } from 'node:fs';
import { mysqlNameKey,mysqlEncodedFilename,validateSqlIdentifier,quoteSqlIdentifier,allocateConstraintNames,constraintSymbol,MYSQL_IDENTIFIER_PROVENANCE } from '../../src/services/relationalNames.ts';
import { MYSQL_IDENTIFIER_DATA } from '../../src/services/reference/mysql-8.4.0-identifiers.ts';
import { renderRelationalSchema } from '../../src/services/relationalRender.ts';
import { renderDocumentSchema,collectionToValidator,documentIdentityField } from '../../src/services/documentRender.ts';
import { validateRelationalSchemaEditingBase,validateDocumentSchemaEditingBase } from '../../src/services/changes/dbSchema.ts';

const fixtureUrl=name=>new URL('../fixtures/'+name,import.meta.url),read=name=>JSON.parse(readFileSync(fixtureUrl(name),'utf8'));
const copy=value=>structuredClone(value),hash=value=>createHash('sha256').update(value).digest('hex');
const c=(name,type='uuid',extra={})=>({name,type,nullable:false,primaryKey:true,references:null,enumValues:null,...extra});
const table=(name,columns)=>({entityId:name,tableName:name,columns});
const field=(name,type='string',required=false,extra={})=>({name,type,required,enumValues:null,relation:null,...extra});
const collection=fields=>({entityId:'audit',collectionName:'audit.logs',fields});
const snapshot=(name,value)=>{
  const url=fixtureUrl(name);if(process.env.MAPPR_DB_SCHEMA_WRITE_FIXTURES==='true')writeFileSync(url,JSON.stringify(value,null,2)+'\n');
  assert.deepEqual(JSON.parse(readFileSync(url,'utf8')),JSON.parse(JSON.stringify(value)));
};

test('DB schema conformance fixture records executable pure-policy results and pinned transfer checksums',()=>{
  const names=read('relational-r1.json'),enums=read('relational-r3.json'),doc=read('document-r4.json'),canonical=read('db-schema-r7.json');
  const bundle={fixtureVersion:1,evidence:'Actual pure backend validator/renderer outputs. No native SQL/Mongo execution; not HTTP captures.',
    profiles:{postgres:'UTF-8 PostgreSQL 17',mysql:'MySQL 8.4 InnoDB DYNAMIC/16KiB, Linux case-sensitive filesystem, lower_case_table_names=0, utf8mb4_0900_bin',
      sqlite:'SQLite UTF-8; FK enforcement is a consumer connection setting',mongo:'MongoDB 8.0/FCV8.0 unsharded, mongosh2.3+, 1–63-byte ordinary user database name; namespace<=255 bytes'},
    cases:[]};
  const run=(id,artifactMode,input,work)=>{
    let expected;try{expected={accepted:true,result:work()??null};}catch(error){expected={accepted:false,code:error.code,path:error.path??null};if(!error.code)throw error;}
    bundle.cases.push({scenarioId:id,artifactMode,input,expected});return expected;
  };
  for(const vector of names.caseVectors)run('sql.case.'+bundle.cases.length,'relational_schema',vector,()=>({leftKey:mysqlNameKey(vector.left),rightKey:mysqlNameKey(vector.right),collides:mysqlNameKey(vector.left)===mysqlNameKey(vector.right)}));
  for(const vector of names.filenameVectors)run('sql.filename.'+bundle.cases.length,'relational_schema',{name:vector.name},()=>mysqlEncodedFilename(vector.name));
  for(const name of ['select','a.b','a"b','a`b','x; DROP TABLE y;--','é'.repeat(31)+'a','é'.repeat(32),'😀','a '.trimEnd()+' ','sqlite_internal','?'.repeat(50)+'a','?'.repeat(50)+'ab']){
    run('sql.name.'+bundle.cases.length,'relational_schema',{name,scope:'table'},()=>{validateSqlIdentifier(name,'table');return Object.fromEntries(['postgres','mysql','sqlite'].map(d=>[d,quoteSqlIdentifier(name,d)]));});
  }
  const tuples=[['pk','users',['id']],['fk','users','project_id','projects','id'],['ck_enum','users','status',['Paid','paid']],['pk','projects',['id']]];
  run('sql.constraint.standard','relational_schema',{tuples},()=>Object.fromEntries(allocateConstraintNames(tuples,[])));
  const fixed=()=> 'a'.repeat(64),reserved=constraintSymbol(tuples[0],fixed);
  run('sql.constraint.forced_collision','relational_schema',{tuples,reserved,syntheticDigest:'a'.repeat(64)},()=>Object.fromEntries(allocateConstraintNames(tuples,[reserved],fixed)));
  assert.deepEqual([...allocateConstraintNames(tuples,[],fixed)],[...allocateConstraintNames([...tuples].reverse(),[],fixed)]);
  for(const dialect of ['postgres','mysql','sqlite'])run('sql.generated_join.'+dialect,'relational_schema',{tables:names.tables,dialect},()=>renderRelationalSchema(names.tables,dialect));
  const cyclic=[table('a',[c('id'),c('b_id','uuid',{primaryKey:false,references:{table:'b',column:'id'}})]),table('b',[c('id'),c('a_id','uuid',{primaryKey:false,references:{table:'a',column:'id'}})])];
  for(const dialect of ['postgres','mysql','sqlite'])run('sql.cycle.'+dialect,'relational_schema',{tables:cyclic,dialect},()=>renderRelationalSchema(cyclic,dialect));
  const enumTable=[table('labels',[c('id'),c('status','enum',{primaryKey:false,enumValues:enums.labels.map(label=>label.value)})])];
  for(const dialect of ['postgres','mysql','sqlite'])run('sql.enum.'+dialect,'relational_schema',{tables:enumTable,dialect,utf8Labels:enums.labels},()=>renderRelationalSchema(enumTable,dialect));
  for(const[caseName,types]of [['3072_bytes',['string','string','string','integer','integer','integer']],['3073_bytes',['string','string','string','integer','integer','integer','boolean']],
    ['16_parts',Array(16).fill('integer')],['17_parts',Array(17).fill('integer')],['composite_uuid',['uuid','uuid']]]){
    const tables=[table('key_budget',types.map((type,i)=>c('part_'+i,type)))];
    const result=run('sql.key.'+caseName,'relational_schema',{tables,declaredMySqlBytes:types.reduce((n,type)=>n+canonical.keyBytes[type],0)},()=>validateRelationalSchemaEditingBase(canonical.system,{tables}));
    assert.equal(result.accepted,!['3073_bytes','17_parts'].includes(caseName));
  }
  for(const count of [64,65]){
    const tables=[table('target',[c('id')]),table('child',[c('id'),...Array.from({length:count},(_,i)=>c('ref_'+i,'uuid',{primaryKey:false,references:{table:'target',column:'id'}}))])];
    const result=run('sql.supporting_indexes.'+count,'relational_schema',{tables},()=>validateRelationalSchemaEditingBase(canonical.system,{tables}));assert.equal(result.accepted,count===64);
  }
  const compositeTarget=[table('parent',[c('a'),c('b')]),table('child',[c('id'),c('ref','uuid',{primaryKey:false,references:{table:'parent',column:'a'}})])];
  run('sql.unsupported_scalar_to_composite_target','relational_schema',{tables:compositeTarget},()=>validateRelationalSchemaEditingBase(canonical.system,{tables:compositeTarget}));
  for(const identity of [[],['id'],['_id'],['id','_id']])for(const reversed of [false,true])for(const required of [false,true]){
    const fields=identity.map(name=>field(name,name==='id'&&identity.length===2?'string':'objectId',required));
    if(reversed)fields.reverse();const item=collection(fields);
    run('mongo.identity.'+bundle.cases.length,'document_schema',{collections:[item]},()=>{const script=renderDocumentSchema([item]);return{effectiveIdentity:documentIdentityField(item)?.name??null,validator:collectionToValidator(item),script};});
  }
  const special=copy(doc.specialCollection);
  special.fields.push(field('members','array',false,{relation:{kind:'reference',targetEntityId:'team'}}),field('embedded','object',true,{relation:{kind:'embed',targetEntityId:'other'}}));
  const specialCollections=[special,...copy(doc.generatedCollections)];
  run('mongo.special_properties_refs_embeds','document_schema',{collections:specialCollections},()=>({script:renderDocumentSchema(specialCollections),validators:specialCollections.map(collectionToValidator),editEligible:validateDocumentSchemaEditingBase(canonical.system,{collections:specialCollections})}));
  for(const name of ['x'.repeat(191),'x'.repeat(192),'😀'.repeat(47)+'abc','normal.collection','bad$name','system.x']){
    const item={...collection([]),collectionName:name};run('mongo.collection_name.'+bundle.cases.length,'document_schema',{collections:[item],namespaceBytes:63+1+Buffer.byteLength(name)},()=>renderDocumentSchema([item]));
  }
  for(const name of ['__proto__','constructor','prototype','hasOwnProperty','cost$usd','a.b','$leading','名称']){
    const item=collection([field(name)]);run('mongo.field_name.'+bundle.cases.length,'document_schema',{collections:[item]},()=>({script:renderDocumentSchema([item]),validator:collectionToValidator(item)}));
  }
  const legacy=collection([field('id','string',true)]);
  run('mongo.legacy_custom_id_export','document_schema',{collections:[legacy]},()=>renderDocumentSchema([legacy]));
  run('mongo.legacy_custom_id_edit','document_schema',{collections:[legacy]},()=>validateDocumentSchemaEditingBase(canonical.system,{collections:[legacy]}));
  assert.equal({}.polluted,undefined);snapshot('db-schema-conformance.json',bundle);

  const files=['MAPPR_DB_SCHEMA_RECONCILED_CONTRACT.md','FRONTEND_DB_SCHEMA_FINAL_POLICY_ACK.md','BACKEND_DB_SCHEMA_R4_MONGO_EXPORT.md',
    'BACKEND_DB_SCHEMA_R5_EXPORT_BOUNDARY.md','BACKEND_DB_SCHEMA_R7_EDIT_VALIDATION.md','BACKEND_DB_SCHEMA_R8_ARTIFACT_PREVIEW.md',
    'BACKEND_DB_SCHEMA_R9_ARTIFACT_COMMIT.md','BACKEND_DB_SCHEMA_R10_MIXED_HISTORY.md',
    'src/services/reference/mysql-8.4.0-identifiers.ts','scripts/extract-mysql-identifier-reference.mjs','src/services/relationalNames.ts',
    'src/services/documentRender.ts','src/schema/documentSchema.ts','src/schema/relationalSchema.ts','src/services/relationalRender.ts','src/services/relationalEnums.ts',
    'src/services/changes/dbSchema.ts','src/services/schemaJson.ts','src/services/changes/dbSchemaCommit.ts','src/services/changes/artifacts.ts',
    'src/services/changes/engine.ts','src/middleware/artifactReads.ts','src/services/schemaHistory.ts',
    'src/services/artifacts/schemaExport.ts','tests/artifacts/document-render.test.mjs','tests/artifacts/relational-names.test.mjs',
    'tests/artifacts/relational-relationships.test.mjs','tests/artifacts/relational-enums.test.mjs',
    ...['relational-r1.json','relational-r2.json','relational-r3.json','document-r4.json','db-schema-r7.json'].map(name=>'tests/fixtures/'+name)];
  const manifest={fixtureVersion:2,mysqlReference:{...MYSQL_IDENTIFIER_PROVENANCE,actualDataSha256:hash(JSON.stringify(MYSQL_IDENTIFIER_DATA))},
    transferInstructions:'Transfer the listed files retaining their relative paths and license/provenance. Exact-byte hashes refer to this workspace; normalized-LF hashes identify line-ending-only changes. Reference data digest is semantic and must match exactly.',
    nativeEvidence:false,files:files.map(path=>{const bytes=readFileSync(new URL('../../'+path,import.meta.url));return{path,bytes:bytes.length,sha256:hash(bytes),normalizedLfSha256:hash(bytes.toString('utf8').replaceAll('\r\n','\n'))};})};
  assert.equal(manifest.mysqlReference.actualDataSha256,MYSQL_IDENTIFIER_PROVENANCE.dataSha256);
  const historicalManifest=read('db-schema-reference-manifest.json');
  assert.deepEqual(manifest,{...historicalManifest,files:historicalManifest.files.map(readmeR8TransferEntry)});
  console.log(`DB schema conformance cases=${bundle.cases.length}; transfer files=${files.length}`);
});
