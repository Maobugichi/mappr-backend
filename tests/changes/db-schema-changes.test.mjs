import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { readFileSync } from 'node:fs';
import * as policy from '../../src/services/changes/dbSchema.ts';
import { renderRelationalSchema } from '../../src/services/relationalRender.ts';
import { renderDocumentSchema, collectionToValidator, documentIdentityField } from '../../src/services/documentRender.ts';
import { computeSystemDiff } from '../../src/services/diff.ts';
import { resolvePreviewHandler, resolveChangeHandler } from '../../src/services/changes/overview.ts';

const read=name=>JSON.parse(readFileSync(new URL(`../fixtures/${name}`,import.meta.url),'utf8'));
const fixture=read('db-schema-r7.json'),system=fixture.system,copy=value=>structuredClone(value);
const metadata=()=>copy(fixture.metadata);
const col=(name='id',extra={})=>({name,type:'uuid',nullable:false,primaryKey:true,references:null,enumValues:null,...extra});
const table=(entityId='new',tableName=entityId,columns=[col()])=>({entityId,tableName,columns});
const field=(name='label',extra={})=>({name,type:'string',required:false,enumValues:null,relation:null,...extra});
const collection=(entityId='new',collectionName=entityId,fields=[])=>({entityId,collectionName,fields});
const upSql=value=>({op:'upsert_item',collection:'relationalSchema.tables',value});
const upDoc=value=>({op:'upsert_item',collection:'documentSchema.collections',value});
const removeSql=key=>({op:'remove_item',collection:'relationalSchema.tables',key});
const removeDoc=key=>({op:'remove_item',collection:'documentSchema.collections',key});
const proposeSql=(base,operations,canonical=system,context)=>policy.relationalSchemaCandidate(canonical,base,{operations},context);
const proposeDoc=(base,operations,canonical=system,context)=>policy.documentSchemaCandidate(canonical,base,{operations},context);
const denied=(work,code='change_not_valid')=>assert.throws(work,error=>{assert.equal(error.code,code);assert.equal(error.details && Object.keys(error.details).length,0);return true;});
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
function sqlBase(){
  const tables=read('relational-r1.json').tables;
  tables[0].metadata=metadata();tables[0].columns[0].metadata=metadata();
  tables[2].columns[0].references.metadata=metadata();tables[2].columns[0].metadata=metadata();
  return {tables};
}
function docBase(){return {collections:[copy(read('document-r4.json').specialCollection),...copy(read('document-r4.json').generatedCollections)]};}
function knownSql(row){return {entityId:row.entityId,tableName:row.tableName,columns:row.columns.map(c=>({name:c.name,type:c.type,nullable:c.nullable,primaryKey:c.primaryKey,
  references:c.references?{table:c.references.table,column:c.references.column}:null,enumValues:copy(c.enumValues)}))};}
function knownDoc(row){return {entityId:row.entityId,collectionName:row.collectionName,fields:row.fields.map(f=>({name:f.name,type:f.type,required:f.required,enumValues:copy(f.enumValues),
  relation:f.relation?{kind:f.relation.kind,targetEntityId:f.relation.targetEntityId}:null}))};}

test('relational upsert produces exact full/nested deltas while preserving opaque join keys and raw metadata',()=>{
  const base=sqlBase(),before=copy(base),canonical=copy(system),user=knownSql(base.tables[0]);
  user.tableName='accounts';user.columns[1].enumValues=['active',"it's pending",'Paid','paid'];
  const join=knownSql(base.tables[2]);join.columns[0].references.table='accounts';
  const result=proposeSql(freeze(base),[upSql(user),upSql(join)],freeze(canonical));
  assert.deepEqual(base,before);assert.deepEqual(canonical,system);
  assert.deepEqual(result.affectedSections,['relationalSchema']);assert.equal(result.diff.hasChanges,true);
  assert.deepEqual(result.diff.relationalSchema.before,before);assert.deepEqual(result.diff.relationalSchema.after,result.candidate);
  assert.deepEqual(result.candidate.tables[0].metadata,fixture.metadata);assert.deepEqual(result.candidate.tables[0].columns[0].metadata,fixture.metadata);
  const changes=result.diff.relationalSchema.tables.changed;assert.deepEqual(changes.map(c=>c.after.entityId),['USER','users_projects']);
  assert.deepEqual(changes[0].changedFields,['tableName','columns']);assert.deepEqual(changes[0].columns.changed[0].changedFields,['enumValues']);
  assert.deepEqual(changes[1].columns.changed[0].changedFields,['references']);
  assert.deepEqual(changes[1].columns.changed[0].before.references.metadata,fixture.metadata);
  assert.deepEqual(changes[1].columns.changed[0].after.references,{table:'accounts',column:'id'});
  assert.match(result.warnings.join(' '),/opaque.*unverified/);assert.doesNotMatch(result.warnings.join(' '),/bound to|associated with Unrelated/);
  assert.equal(result.candidate.tables[2].entityId,'users_projects');
  for(const dialect of ['postgres','mysql','sqlite'])assert.ok(renderRelationalSchema(result.candidate.tables,dialect));
  const {relationalSchema,...empty}=result.diff;assert.deepEqual(empty,{...computeSystemDiff(system,system),hasChanges:true});
  assert.deepEqual(policy.validateRelationalSchemaDiff(system,base,result.diff),result.diff);
});
test('same relational reference tuple preserves all nested extensions; retargeting drops only prior relationship extras',()=>{
  const base=sqlBase(),join=knownSql(base.tables[2]);join.columns[0].primaryKey=false;
  const same=proposeSql(base,[upSql(join)]);
  assert.deepEqual(same.candidate.tables[2].columns[0].references.metadata,fixture.metadata);
  assert.deepEqual(same.diff.relationalSchema.tables.changed[0].columns.changed[0].changedFields,['primaryKey']);
  join.columns[0].references.table='projects';const retarget=proposeSql(base,[upSql(join)]);
  assert.deepEqual(retarget.candidate.tables[2].columns[0].references,{table:'projects',column:'id'});
  assert.deepEqual(retarget.candidate.tables[2].columns[0].metadata,fixture.metadata);
});
test('stable survivor/column/PK order is retained and new columns append; normalized operations replay identically',()=>{
  const base=sqlBase(),join=knownSql(base.tables[2]);join.columns.reverse();join.columns.unshift(col('note',{primaryKey:false,type:'string'}));
  const result=proposeSql(base,[upSql(join)]);
  assert.deepEqual(result.candidate.tables[2].columns.map(c=>c.name),['user_id','project_id','note']);
  assert.deepEqual(result.operations[0].value.columns.map(c=>c.name),['user_id','project_id','note']);
  assert.deepEqual(proposeSql(base,result.operations).candidate,result.candidate);
  assert.equal(result.candidate.tables[2].columns.filter(c=>c.primaryKey).map(c=>c.name).join(','),'user_id,project_id');
});
for(const kind of ['relational','document'])test(`${kind} additions/removals and valid generated-empty bases use exact identities`,()=>{
  const sql=kind==='relational',empty=sql?{tables:[]}:{collections:[]},propose=sql?proposeSql:proposeDoc,up=sql?upSql:upDoc,remove=sql?removeSql:removeDoc;
  const root=sql?'tables':'collections',domain=sql?'relationalSchema':'documentSchema';
  const value=sql?table():collection('new','new',[field()]);const result=propose(empty,[up(value)]);
  assert.deepEqual(result.diff[domain][root].added,[value]);assert.deepEqual(result.candidate[root],[value]);
  const removed=propose(result.candidate,[remove('new')]);assert.deepEqual(removed.diff[domain][root].removed,[value]);assert.deepEqual(removed.candidate,empty);
  denied(()=>propose(empty,[remove('missing')]));
});
test('new tables require unique unused canonical keys; existing keys are opaque regardless of spelling',()=>{
  const base=sqlBase(),opaque=knownSql(base.tables[2]);opaque.tableName='renamed_join';
  assert.equal(proposeSql(base,[upSql(opaque)]).candidate.tables[2].entityId,'users_projects');
  assert.equal(proposeSql({tables:[table('no_canonical_id')]},[upSql(table('no_canonical_id','renamed'))]).candidate.tables[0].tableName,'renamed');
  denied(()=>proposeSql({tables:[]},[upSql(table('synthetic_new'))]));
  denied(()=>proposeSql({tables:[]},[upSql(table('NEW'))]));
  const ambiguous=copy(system);ambiguous.dataModel.entities.push(copy(ambiguous.dataModel.entities.find(e=>e.id==='new')));
  denied(()=>proposeSql({tables:[]},[upSql(table())],ambiguous));
  denied(()=>proposeSql(base,[removeSql('users_projects'),upSql(opaque)]));
});
test('container and field renames are explicit remove/add without inferred metadata transfer or hidden reference cleanup',()=>{
  const base=sqlBase(),user=knownSql(base.tables[0]);user.tableName='accounts';
  denied(()=>proposeSql(base,[upSql(user)]));
  denied(()=>proposeSql(base,[removeSql('USER')]));
  const simple={tables:[table('USER','users',[col(),col('old',{type:'string',primaryKey:false,metadata:metadata()})])]};
  const next=knownSql(simple.tables[0]);next.columns[1].name='renamed';
  const result=proposeSql(simple,[upSql(next)]),delta=result.diff.relationalSchema.tables.changed[0].columns;
  assert.deepEqual(delta.added,[next.columns[1]]);assert.deepEqual(delta.removed,[simple.tables[0].columns[1]]);assert.deepEqual(delta.changed,[]);
  assert.equal(result.candidate.tables[0].columns[1].metadata,undefined);
  const renamed=proposeSql(simple,[removeSql('USER'),upSql(table('new','renamed'))]);assert.equal(renamed.candidate.tables[0].metadata,undefined);
});

for(const [label,make] of [
  ['duplicate table IDs',()=>({tables:[table('same','a'),table('same','b')]})],
  ['blank ID',()=>({tables:[table(' ')]})],['name collision',()=>({tables:[table('a','A'),table('b','a')]})],
  ['duplicate columns',()=>({tables:[table('a','a',[col('id'),col('ID')])]})],
  ['missing PK',()=>({tables:[table('a','a',[col('id',{primaryKey:false})])]})],
  ['empty table',()=>({tables:[table('a','a',[])]})],['nullable PK',()=>({tables:[table('a','a',[col('id',{nullable:true})])]})],
  ['unsupported key',()=>({tables:[table('a','a',[col('id',{type:'text'})])]})],
  ['empty enum',()=>({tables:[table('a','a',[col('id',{type:'enum',enumValues:[]})])]})],
  ['NUL enum',()=>({tables:[table('a','a',[col('id',{type:'enum',enumValues:['\0']})])]})],
])test(`readable relational legacy base ${label} is rejected without repair`,()=>{
  const base=make(),before=copy(base);denied(()=>policy.validateRelationalSchemaEditingBase(system,base),'invalid_base_artifact');assert.deepEqual(base,before);
});
for(const [label,sourceType,targetColumns,reference] of [
  ['non-PK','uuid',[col(),col('other',{primaryKey:false,unique:true})],{table:'parent',column:'other'}],
  ['composite target','uuid',[col(),col('part')],{table:'parent',column:'id'}],
  ['wrong type','integer',[col()],{table:'parent',column:'id'}],
  ['dangling column','uuid',[col()],{table:'parent',column:'absent'}],
  ['same-column self','uuid',[col()],{table:'child',column:'id'}],
])test(`unsupported FK ${label} fails as an editing base`,()=>{
  const base={tables:[table('child','child',[col('id',{type:sourceType,references:reference})]),table('parent','parent',targetColumns)]};
  denied(()=>policy.validateRelationalSchemaEditingBase(system,base),'invalid_base_artifact');
});
test('compatible SQL enums compare as exact sets for FKs while diffs retain label order and changes',()=>{
  const domain=['Paid','paid','é','e\u0301','x ',''];
  const base={tables:[table('parent','parent',[col('id',{type:'enum',enumValues:domain})]),table('child','child',[col('id',{type:'enum',enumValues:[...domain].reverse(),references:{table:'parent',column:'id'}})])]};
  assert.deepEqual(policy.validateRelationalSchemaEditingBase(system,base),base);
  const next=knownSql(base.tables[0]);next.columns[0].enumValues.reverse();
  const result=proposeSql(base,[upSql(next)]);assert.deepEqual(result.diff.relationalSchema.tables.changed[0].columns.changed[0].changedFields,['enumValues']);
  const bad=copy(base);bad.tables[1].columns[0].enumValues=['paid'];denied(()=>policy.validateRelationalSchemaEditingBase(system,bad),'invalid_base_artifact');
});
test('supported cycles, self-references and composite generated joins retain all declarations',()=>{
  const a=table('a','a',[col(),col('b_id',{primaryKey:false,references:{table:'b',column:'id'}}),col('parent_id',{primaryKey:false,nullable:true,references:{table:'a',column:'id'}})]);
  const b=table('b','b',[col(),col('a_id',{primaryKey:false,references:{table:'a',column:'id'}})]);
  const base={tables:[a,b]};assert.deepEqual(policy.validateRelationalSchemaEditingBase(system,base),base);
  for(const dialect of ['postgres','mysql','sqlite'])assert.equal((renderRelationalSchema(base.tables,dialect).match(/ FOREIGN KEY /g)??[]).length,3);
  assert.deepEqual(policy.validateRelationalSchemaEditingBase(system,sqlBase()),sqlBase());
});
for(const [label,columns,valid] of [
  ['3072',[col('s1',{type:'string'}),col('s2',{type:'string'}),col('s3',{type:'string'}),col('b',{type:'bigint'}),col('i',{type:'integer'})],true],
  ['3073',[col('s1',{type:'string'}),col('s2',{type:'string'}),col('s3',{type:'string'}),col('b',{type:'bigint'}),col('d',{type:'datetime'})],false],
  ['4080',Array.from({length:4},(_,i)=>col(`s${i}`,{type:'string'})),false],
  ['16 parts',Array.from({length:16},(_,i)=>col(`i${i}`,{type:'integer'})),true],
  ['17 parts',Array.from({length:17},(_,i)=>col(`i${i}`,{type:'integer'})),false],
  ['short enum full declared width',Array.from({length:4},(_,i)=>col(`e${i}`,{type:'enum',enumValues:['x']})),false],
])test(`MySQL declared-index boundary ${label} retains complete values/constraints`,()=>{
  const base={tables:[table('opaque','keys',columns)]},before=copy(base);
  if(valid)assert.deepEqual(policy.validateRelationalSchemaEditingBase(system,base),base);else denied(()=>policy.validateRelationalSchemaEditingBase(system,base),'invalid_base_artifact');assert.deepEqual(base,before);
});
for(const [type,bytes] of Object.entries(fixture.keyBytes))test(`frozen MySQL ${type} charge ${bytes} is compatible with its rendered key type`,()=>{
  const base={tables:[table('opaque','keys',[col('id',{type,enumValues:type==='enum'?['x']:null})])]};
  assert.deepEqual(policy.validateRelationalSchemaEditingBase(system,base),base);
});
for(const indexes of [64,65])test(`MySQL ${indexes} required FK indexes observe the frozen per-table count`,()=>{
  const base={tables:[table('parent','parent'),table('join','links',[col(),...Array.from({length:indexes},(_,i)=>col(`ref${i}`,{primaryKey:false,references:{table:'parent',column:'id'}}))])]};
  if(indexes===64)assert.deepEqual(policy.validateRelationalSchemaEditingBase(system,base),base);else denied(()=>policy.validateRelationalSchemaEditingBase(system,base),'invalid_base_artifact');
});
test('the leading PK supplies scalar FK support; secondary declarations do not double-count PK bytes',()=>{
  const base={tables:[table('parent','parent',[col('id',{type:'string'})]),table('join','links',[
    col('leading',{type:'string',references:{table:'parent',column:'id'}}),col('second',{type:'string'}),col('third',{type:'string'}),
    ...Array.from({length:64},(_,i)=>col(`r${i}`,{type:'string',primaryKey:false,references:{table:'parent',column:'id'}}))])]};
  assert.deepEqual(policy.validateRelationalSchemaEditingBase(system,base),base);
});

test('document edits preserve raw special-property metadata and produce complete required/enum/relation deltas',()=>{
  const base=docBase(),before=copy(base),value=knownDoc(base.collections[0]);value.collectionName='audit.archive';
  value.fields.find(f=>f.name==='constructor').required=true;value.fields.find(f=>f.name==='prototype').enumValues.push('Paid');
  const result=proposeDoc(freeze(base),[upDoc(value)],freeze(copy(system))),change=result.diff.documentSchema.collections.changed[0];
  assert.deepEqual(base,before);assert.deepEqual(result.affectedSections,['documentSchema']);
  assert.deepEqual(change.changedFields,['collectionName','fields']);assert.deepEqual(change.fields.changed.map(f=>f.changedFields),[['required'],['enumValues']]);
  assert.deepEqual(change.before,base.collections[0]);assert.deepEqual(change.after,result.candidate.collections[0]);
  assert.deepEqual(result.candidate.collections[0].extension,base.collections[0].extension);
  assert.ok(Object.hasOwn(result.candidate.collections[0].extension,'__proto__'));
  assert.equal(Object.getPrototypeOf(result.candidate.collections[0].extension),Object.prototype);
  assert.match(renderDocumentSchema(result.candidate.collections),/JSON\.parse/);
  assert.deepEqual(policy.validateDocumentSchemaDiff(system,base,result.diff),result.diff);
});
for(const ids of [[],['id'],['_id'],['id','_id']])for(const required of [false,true])for(const reverse of [false,true])test(`document identity ${JSON.stringify(ids)} required ${required}, reversed ${reverse}`,()=>{
  const fields=ids.map(name=>field(name,{type:name==='id'&&ids.length===2?'string':'objectId',required}));if(reverse)fields.reverse();
  const base={collections:[collection('user','users',fields)]},value=knownDoc(base.collections[0]);value.fields.push(field('note',{required}));
  const result=proposeDoc(base,[upDoc(value)]),validator=collectionToValidator(result.candidate.collections[0]);
  assert.deepEqual(result.candidate.collections[0].fields.map(f=>f.name),[...fields.map(f=>f.name),'note']);
  const identity=documentIdentityField(result.candidate.collections[0]);assert.equal(identity?.name,ids.includes('_id')?'_id':ids[0]);
  assert.equal(identity?.required,ids.length?required:undefined);
  assert.deepEqual(validator.required??[],required?[...fields.map(f=>f.name==='id'&&!ids.includes('_id')?'_id':f.name),'note']:[]);
});
for(const type of ['string','integer','object','enum'])test(`custom document ${type} identity remains readable/exportable but edit-ineligible`,()=>{
  const base={collections:[collection('user','users',[field('id',{type,enumValues:type==='enum'?['x']:null})])]};
  assert.ok(renderDocumentSchema(base.collections));denied(()=>policy.validateDocumentSchemaEditingBase(system,base),'invalid_base_artifact');
});
test('canonical-bound document keys and embed targets resolve exactly and reject ambiguous/absent IDs',()=>{
  for(const id of ['missing','USER_wrong_case',' '])denied(()=>policy.validateDocumentSchemaEditingBase(system,{collections:[collection(id)]}),'invalid_base_artifact');
  const ambiguous=copy(system);ambiguous.dataModel.entities.push(copy(ambiguous.dataModel.entities.find(e=>e.id==='user')));
  denied(()=>policy.validateDocumentSchemaEditingBase(ambiguous,{collections:[collection('user')]}),'invalid_base_artifact');
  const base={collections:[collection('user','users',[field('embedded',{type:'object',relation:{kind:'embed',targetEntityId:'team'}})])]};
  assert.deepEqual(policy.validateDocumentSchemaEditingBase(system,base),base,'embed has no emitted target requirement');
  base.collections[0].fields[0].relation.targetEntityId='absent';denied(()=>policy.validateDocumentSchemaEditingBase(system,base),'invalid_base_artifact');
});
test('document retargeting replaces relation extras, preserves field extras, and exposes complete relationship changes',()=>{
  const base={collections:[collection('user','users',[field('ref',{type:'objectId',relation:{kind:'reference',targetEntityId:'team',metadata:metadata()},metadata:metadata()})]),collection('team','teams'),collection('other','others')]};
  const value=knownDoc(base.collections[0]);value.fields[0].required=true;
  const same=proposeDoc(base,[upDoc(value)]);assert.deepEqual(same.candidate.collections[0].fields[0].relation.metadata,fixture.metadata);
  value.fields[0].relation.targetEntityId='other';const result=proposeDoc(base,[upDoc(value)]),change=result.diff.documentSchema.collections.changed[0].fields.changed[0];
  assert.deepEqual(change.changedFields,['required','relation']);assert.deepEqual(change.before.relation.metadata,fixture.metadata);
  assert.deepEqual(change.after.relation,{kind:'reference',targetEntityId:'other'});assert.deepEqual(change.after.metadata,fixture.metadata);
  assert.match(result.warnings.join(' '),/do not enforce live target existence/);
  denied(()=>proposeDoc(base,[removeDoc('team')]));
});
test('document relation kind retargeting is replacement and never invents nested runtime shapes',()=>{
  const base={collections:[collection('user','users',[field('target',{type:'array',relation:{kind:'reference',targetEntityId:'team',extra:'old'}})]),collection('team','teams')]};
  const value=knownDoc(base.collections[0]);value.fields[0].relation.kind='embed';
  const result=proposeDoc(base,[upDoc(value)]),after=result.candidate.collections[0].fields[0];assert.deepEqual(after.relation,{kind:'embed',targetEntityId:'team'});
  assert.equal(collectionToValidator(result.candidate.collections[0]).properties.target.items,undefined);
});
test('known whole BSON validator capacity is checked without inventing a per-label SQL bound',()=>{
  const valid={collections:[collection('user','users',[field('state',{type:'enum',enumValues:['😀'.repeat(256),'x'.repeat(1000)]})])]};
  assert.deepEqual(policy.validateDocumentSchemaEditingBase(system,valid),valid);
  const oversized={collections:[collection('user','users',[field('state',{type:'enum',enumValues:['x'.repeat(16*1024*1024)]})])]};
  denied(()=>policy.validateDocumentSchemaEditingBase(system,oversized),'invalid_base_artifact');
});

for(const [kind,names,valid] of [
  ['sql',['é'.repeat(31)+'x'],true],['sql',['a'.repeat(64)],false],['sql',['K','K'],false],['sql',['e','é'],true],['sql',['?'.repeat(63)],false],
  ['doc',['😀'.repeat(47)+'abc'],true],['doc',['😀'.repeat(48)],false],['doc',['a.b'],true],['doc',['a$b'],false],['doc',['system.logs'],false],['doc',['Paid','paid'],true],
])test(`${kind} frozen naming boundary ${JSON.stringify(names.map(n=>n.slice(0,10)))} valid=${valid}`,()=>{
  const canonical=copy(system);names.forEach((_,i)=>canonical.dataModel.entities.push({id:`name${i}`,name:'Name',fields:[]}));
  const base=kind==='sql'?{tables:names.map((name,i)=>table(`name${i}`,name))}:{collections:names.map((name,i)=>collection(`name${i}`,name))};
  const validate=kind==='sql'?policy.validateRelationalSchemaEditingBase:policy.validateDocumentSchemaEditingBase;
  if(valid)assert.deepEqual(validate(canonical,base),base);else denied(()=>validate(canonical,base),'invalid_base_artifact');
});
for(const [name,valid] of [['__proto__',true],['constructor',true],['cost$usd',true],['😀'.repeat(100),true],['hasOwnProperty',true],['field.dot',false],['$field',false],['\ud800',false]])test(`document raw field naming ${JSON.stringify(name.slice(0,12))} eligibility ${valid}`,()=>{
  const base={collections:[collection('user','users',[field(name)])]};
  if(valid)assert.deepEqual(policy.validateDocumentSchemaEditingBase(system,base),base);else denied(()=>policy.validateDocumentSchemaEditingBase(system,base),'invalid_base_artifact');
});

for(const mode of ['sql','doc']) {
  const sql=mode==='sql',candidate=sql?proposeSql:proposeDoc,up=sql?upSql:upDoc,remove=sql?removeSql:removeDoc;
  const root=sql?'tables':'collections',domain=sql?'relationalSchema':'documentSchema',child=sql?'columns':'fields';
  const base=sql?{tables:[table('USER','users',[col(),col('label',{primaryKey:false,type:'string',metadata:metadata()})])]}:{collections:[collection('user','users',[field('label',{metadata:metadata()}),field('other')])]};
  const known=sql?knownSql:knownDoc;
  test(`${mode} reorder-only proposals are rejected while surviving item order and enum/raw-array semantics are retained`,()=>{
    const value=known(base[root][0]);value[child].reverse();denied(()=>candidate(base,[up(value)]),'no_changes');
    const equal=sql?policy.relationalSchemasSemanticallyEqual:policy.documentSchemasSemanticallyEqual;
    const reordered=copy(base);reordered[root][0][child].reverse();assert.equal(equal(system,base,reordered),true);
    const modified=known(base[root][0]);modified[child][1][sql?'nullable':'required']=true;
    const result=candidate(base,[up(modified)]);assert.deepEqual(result.candidate[root][0][child].map(f=>f.name),base[root][0][child].map(f=>f.name));
  });
  for(const [label,operations] of [
    ['empty',[]],['missing removal',[remove('absent')]],['double upsert',[up(known(base[root][0])),up(known(base[root][0]))]],
    ['remove/readd',[remove(base[root][0].entityId),up(known(base[root][0]))]],
    ['cross-artifact',[sql?upDoc(collection()):upSql(table())]],['canonical',[{op:'replace_list',path:'dataModel.entities',value:[]}]],
    ['nested index operation',[{op:'set_field',path:`${domain}.${root}[0].${child}[0].type`,value:'string'}]],
  ])test(`${mode} rejects invalid operation ${label} without mutating inputs`,()=>{
    const before=copy(base);denied(()=>candidate(base,operations));assert.deepEqual(base,before);
  });
  test(`${mode} operation schema rejects unsupported fields at every nesting boundary`,()=>{
    for(const mutate of [v=>v.extension='AI injection',v=>v[child][0].default='AI injection',v=>v[child][0][sql?'references':'relation']=sql?{table:'users',column:'id',onDelete:'CASCADE'}:{kind:'embed',targetEntityId:'user',nested:{}}]){
      const value=known(base[root][0]);mutate(value);denied(()=>candidate(base,[up(value)]));
    }
    denied(()=>candidate(base,{operations:[]}));
  });
  test(`${mode} server-owned full diff validates and rejects forged membership, snapshots, metadata and changedFields`,()=>{
    const value=known(base[root][0]);value[child][1][sql?'nullable':'required']=true;
    const result=candidate(base,[up(value)]),validate=sql?policy.validateRelationalSchemaDiff:policy.validateDocumentSchemaDiff;
    assert.deepEqual(validate(system,base,result.diff),result.diff);
    for(const mutate of [
      d=>d[domain][root].changed[0].changedFields=[],d=>d[domain][root].changed[0][child].changed=[],
      d=>d[domain].before[root][0][child][1].type='bigint',d=>d[domain][root].added.push(copy(d[domain].after[root][0])),
      d=>d[domain][root].changed[0][child].changed[0].changedFields.push('name'),
      d=>d[domain].after[root][0][child][0].newRaw='hidden injection',d=>d.hasChanges=false,d=>d.documentSchema??= {fake:true},
    ]){
      const changed=copy(result.diff);mutate(changed);
      // documentSchema already exists in the document mode, so use the other scope.
      if(!sql && JSON.stringify(changed)===JSON.stringify(result.diff))changed.relationalSchema={fake:true};
      denied(()=>validate(system,base,changed));
    }
    const next=copy(result.diff);next[domain].before[root][0][child].reverse();next[domain].after[root][0][child].reverse();
    assert.ok(validate(system,base,next),'only agreed keyed collection ordering is ignored');
  });
  test(`${mode} metadata loss or arbitrary raw array reordering is rejected rather than hidden in semantic equality`,()=>{
    const current=copy(base),next=copy(base);next[root][0][child][sql?1:0].metadata.rawArray.reverse();
    const build=sql?policy.buildRelationalSchemaDelta:policy.buildDocumentSchemaDelta;denied(()=>build(system,current,next));
    const altered=copy(base);delete altered[root][0][child][sql?1:0].metadata;
    denied(()=>build(system,current,altered));
  });
  test(`${mode} unsupported context is rejected and canonical commit dispatch stays unsupported`,()=>{
    const value=known(base[root][0]);value[child][1][sql?'nullable':'required']=true;
    for(const context of [{activeView:sql?'database':'api_contract',selectedTarget:null},{activeView:sql?'relational_schema':'document_schema',selectedTarget:{kind:'entity',id:'user'}}])denied(()=>candidate(base,[up(value)],system,context),'unsupported_scope');
    const context={activeView:sql?'relational_schema':'document_schema',selectedTarget:null};
    assert.equal(resolvePreviewHandler(context).artifactType,context.activeView);
    assert.throws(()=>resolveChangeHandler(context),e=>e.code==='unsupported_scope');
  });
}
test('existing generation-produced joins are validated without re-running grounding or synthesis',()=>{
  const base=sqlBase();assert.deepEqual(policy.validateRelationalSchemaEditingBase(system,base),base);
  const before=copy(base),join=knownSql(base.tables[2]);join.columns.push(col('audit',{primaryKey:false,type:'boolean'}));
  proposeSql(base,[upSql(join)]);assert.deepEqual(base,before);
});
