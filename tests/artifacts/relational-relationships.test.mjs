import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderRelationalSchema, RelationalRelationshipError } from '../../src/services/relationalRender.ts';
import { RelationalNameError, relationalNamePlan } from '../../src/services/relationalNames.ts';

const fixture = JSON.parse(readFileSync(new URL('../fixtures/relational-r2.json', import.meta.url), 'utf8'));
const joins = JSON.parse(readFileSync(new URL('../fixtures/relational-r1.json', import.meta.url), 'utf8')).tables;
const dialects = ['postgres','mysql','sqlite'];
const col = (name='id', extra={}) => ({name,type:'uuid',nullable:false,primaryKey:true,references:null,enumValues:null,...extra});
const table = (tableName, columns=[col()]) => ({entityId:tableName,tableName,columns});
const ref = (name,target,key='id',extra={}) => col(name,{primaryKey:false,nullable:true,references:{table:target,column:key},...extra});
const words = (token,value) => token?.kind==='word' && token.value===value;

// Independent SQL-subset lexer: quoted identifiers/strings containing keywords,
// newlines, commas or semicolons are data, never declaration-counting tokens.
function lex(sql) {
  const result=[];
  for(let i=0;i<sql.length;) {
    const c=sql[i]; if(/\s/u.test(c)){i++;continue;}
    if(c==='"'||c==='`'||c==="'") {
      let value='',closed=false;i++;
      while(i<sql.length){const x=sql[i++];if(x===c){if(sql[i]===c){value+=c;i++;}else{closed=true;break;}}else value+=x;}
      assert.ok(closed,'unterminated quoted SQL token');result.push({kind:c==="'"?'string':'identifier',value});continue;
    }
    const match=sql.slice(i).match(/^[A-Za-z_][A-Za-z_0-9]*/);
    if(match){result.push({kind:'word',value:match[0].toUpperCase()});i+=match[0].length;}
    else{result.push({kind:'punctuation',value:c});i++;}
  }
  return result;
}
function parts(tokens) {
  const result=[];let level=0,current=[];
  for(const token of tokens){
    if(token.kind==='punctuation'&&token.value===','&&level===0){result.push(current);current=[];continue;}
    if(token.kind==='punctuation'&&token.value==='(')level++;
    if(token.kind==='punctuation'&&token.value===')')level--;
    current.push(token);
  }
  if(current.length)result.push(current);return result;
}
function identifiers(tokens,open) {
  assert.equal(tokens[open].value,'(');const values=[];let i=open+1;
  for(;!(tokens[i]?.kind==='punctuation'&&tokens[i]?.value===')');i++){assert.ok(tokens[i]);if(tokens[i].kind==='identifier')values.push(tokens[i].value);}
  return {values,end:i};
}
// Parse the complete frozen byte-membership expression, including every operand.
// This checks emitted structure/bytes, not native engine coercion/enforcement.
function byteCheck(tokens) {
  let i=0;
  const take=(kind,value)=>{const token=tokens[i++];assert.equal(token?.kind,kind);if(value!==undefined)assert.equal(token.value,value);return token.value;};
  const p=value=>take('punctuation',value),w=value=>take('word',value),s=value=>take('string',value);
  w('CHECK');p('(');
  const postgres=words(tokens[i],'PG_CATALOG');
  if(postgres){w('PG_CATALOG');p('.');w('CONVERT_TO');p('(');}else{w('CAST');p('(');}
  const column=take('identifier');
  if(postgres){p(',');s('UTF8');}else{w('AS');assert.ok(['BINARY','BLOB'].includes(take('word')));}
  p(')');w('IN');p('(');
  const values=[];
  do {
    if(values.length)p(',');
    if(postgres){w('PG_CATALOG');p('.');w('DECODE');p('(');}else w('X');
    const hex=s();assert.match(hex,/^(?:[0-9a-f]{2})*$/);
    const value=Buffer.from(hex,'hex').toString('utf8');assert.equal(Buffer.from(value,'utf8').toString('hex'),hex);
    values.push(value);
    if(postgres){p(',');s('hex');p(')');}
  }while(tokens[i]?.value===',');
  p(')');p(')');assert.equal(i,tokens.length);
  return {column,values};
}
function declarations(sql) {
  const statements=[];let current=[];
  for(const token of lex(sql)){if(token.kind==='punctuation'&&token.value===';'){statements.push(current);current=[];}else current.push(token);}
  assert.equal(current.length,0);
  const found={pk:[],fk:[],check:[],index:[],created:new Map(),alterPositions:[]};
  function parse(tableName,tokens,phase,position) {
    const at=value=>tokens.findIndex(token=>words(token,value));
    const symbol=at('CONSTRAINT')<0?null:tokens[at('CONSTRAINT')+1].value;
    if(at('PRIMARY')>=0)found.pk.push({table:tableName,columns:identifiers(tokens,at('PRIMARY')+2).values,symbol});
    if(at('FOREIGN')>=0){const source=identifiers(tokens,at('FOREIGN')+2),target=at('REFERENCES');
      found.fk.push({table:tableName,columns:source.values,target:tokens[target+1].value,
        targetColumns:identifiers(tokens,target+2).values,symbol,phase,position});}
    if(at('CHECK')>=0)found.check.push({table:tableName,...byteCheck(tokens.slice(at('CHECK'))),symbol});
    if(at('INDEX')>=0)found.index.push({table:tableName,columns:identifiers(tokens,at('INDEX')+2).values,symbol:tokens[at('INDEX')+1].value});
  }
  statements.forEach((tokens,position)=>{
    assert.ok(words(tokens[1],'TABLE'));
    if(words(tokens[0],'CREATE')){
      const tableName=tokens[2].value;assert.ok(!found.created.has(tableName));found.created.set(tableName,position);
      assert.equal(tokens[3].value,'(');
      let close=3,depth=0;
      do {const token=tokens[close++];assert.ok(token);if(token.kind==='punctuation'){if(token.value==='(')depth++;if(token.value===')')depth--;}}while(depth);
      const tail=tokens.slice(close);
      if(tail.length)assert.deepEqual(tail,lex('ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin'));
      for(const definition of parts(tokens.slice(4,close-1)))parse(tableName,definition,'inline',position);
    }else{assert.ok(words(tokens[0],'ALTER'));assert.ok(words(tokens[3],'ADD'));
      found.alterPositions.push(position);parse(tokens[2].value,tokens.slice(4),'alter',position);}
  });
  return found;
}
const normalized = entries => entries.map(entry=>JSON.stringify(entry)).sort();
function verify(sql,tables,dialect,deferred=0) {
  const actual=declarations(sql),name=relationalNamePlan(tables),expected={pk:[],fk:[],check:[],index:[]};
  for(const t of tables){
    const primary=t.columns.filter(c=>c.primaryKey).map(c=>c.name);
    if(primary.length)expected.pk.push({table:t.tableName,columns:primary,symbol:dialect==='mysql'?null:name(['pk',t.tableName,primary])});
    for(const c of t.columns){
      if(c.type==='enum'&&c.enumValues?.length)expected.check.push({table:t.tableName,column:c.name,values:c.enumValues,symbol:name(['ck_enum',t.tableName,c.name,c.enumValues])});
      if(!c.references)continue;const r=c.references;
      expected.fk.push({table:t.tableName,columns:[c.name],target:r.table,targetColumns:[r.column],symbol:name(['fk',t.tableName,c.name,r.table,r.column])});
      if(dialect==='mysql'&&primary[0]!==c.name)expected.index.push({table:t.tableName,columns:[c.name],symbol:name(['ix_fk',t.tableName,c.name])});
    }
  }
  assert.equal(actual.created.size,tables.length);
  for(const kind of ['pk','check','index'])assert.deepEqual(normalized(actual[kind]),normalized(expected[kind]),`${kind} complete identities`);
  assert.deepEqual(normalized(actual.fk.map(({phase,position,...item})=>item)),normalized(expected.fk),'every modeled FK exactly once');
  assert.equal(new Set(actual.fk.map(f=>JSON.stringify([f.table,f.columns]))).size,expected.fk.length);
  assert.equal(actual.pk.flatMap(p=>p.columns).length,tables.flatMap(t=>t.columns).filter(c=>c.primaryKey).length,'all composite PK members');
  assert.equal(actual.alterPositions.length,dialect==='sqlite'?0:deferred);
  for(const fk of actual.fk){
    if(fk.table===fk.target)assert.equal(fk.phase,'inline','valid self-FKs remain inline');
    if(fk.phase==='alter')assert.ok(fk.position>Math.max(...actual.created.values()),'all ALTERs follow all CREATEs');
    else if(dialect!=='sqlite'&&fk.table!==fk.target)assert.ok(actual.created.get(fk.target)<actual.created.get(fk.table),'inline target exists first');
  }
  assert.doesNotMatch(sql,/omitted \(circular reference|-- NOTE:|PRAGMA foreign_keys|foreign_key_checks/);
  return actual;
}
function fromGraph(graph) {
  return graph.tables.map(t=>table(t.name,[col(t.key??'id'),
    ...(t.enum?[col('status',{type:'enum',primaryKey:false,enumValues:['PRIMARY KEY','FOREIGN KEY',"it's ok"]})]:[]),
    ...t.refs.map(r=>ref(r.name,r.target,graph.tables.find(target=>target.name===r.target).key??'id'))]));
}
for(const dialect of dialects)for(const graph of fixture.graphs)test(`${dialect}: ${graph.name} preserves complete PK/FK/CHECK declarations`,()=>{
  const tables=fromGraph(graph),before=structuredClone(tables),sql=renderRelationalSchema(tables,dialect);
  const actual=verify(sql,tables,dialect,graph.deferred);
  assert.equal(renderRelationalSchema([...tables].reverse(),dialect),sql);
  assert.equal(renderRelationalSchema([...tables.slice(1),tables[0]],dialect),sql);
  assert.deepEqual(tables,before);
  if(dialect==='sqlite'&&graph.deferred)assert.ok(actual.fk.some(f=>actual.created.get(f.table)<actual.created.get(f.target)),'forward SQLite FKs remain declared');
});

for(const dialect of dialects)test(`${dialect}: composite source joins retain PK order, independent scalar FKs and raw extension metadata`,()=>{
  const tables=structuredClone(joins),join=tables.find(t=>t.tableName==='users_projects');
  join.columns.reverse();join.columns[0].references.onDelete='CASCADE';join.columns[0].unknown={array:[2,1]};
  const before=structuredClone(tables),sql=renderRelationalSchema(tables,dialect);verify(sql,tables,dialect);
  assert.deepEqual(tables,before);assert.doesNotMatch(sql,/ON DELETE|CASCADE|UNIQUE/);
});

for(const dialect of dialects)test(`${dialect}: self-reference is inline even when its table participates in a multitable SCC`,()=>{
  const tables=[table('a',[col(),ref('b_id','b'),ref('parent_id','a')]),table('b',[col(),ref('a_id','a')])];
  const actual=verify(renderRelationalSchema(tables,dialect),tables,dialect,2);
  assert.equal(actual.fk.find(f=>f.table==='a'&&f.columns[0]==='parent_id').phase,'inline');
});

for(const dialect of dialects)test(`${dialect}: generated empty artifact and unreferenced legacy table do not acquire invented keys`,()=>{
  verify(renderRelationalSchema([],dialect),[],dialect);
  const tables=[table('legacy',[col('label',{type:'string',primaryKey:false})])];
  verify(renderRelationalSchema(tables,dialect),tables,dialect);
});

const invalid=[
  ['same-column self-reference',[table('a',[col('id',{references:{table:'a',column:'id'}})])],'invalid_reference'],
  ['non-PK target with read-only uniqueness',[table('a',[col(),ref('b_id','b','other')]),table('b',[col(),col('other',{primaryKey:false,unique:true})])],'invalid_reference'],
  ['scalar-to-composite target',[table('a',[col(),ref('b_id','b')]),table('b',[col(),col('other')])],'unsupported_composite_reference'],
  ['incompatible declared types',[table('a',[col(),ref('b_id','b','id',{type:'integer'})]),table('b')],'invalid_reference'],
  ['text key requires missing prefix capability',[table('a',[col(),ref('b_id','b','id',{type:'text'})]),table('b',[col('id',{type:'text'})])],'unsupported_key_type'],
  ['json key requires missing expression capability',[table('a',[col(),ref('b_id','b','id',{type:'json'})]),table('b',[col('id',{type:'json'})])],'unsupported_key_type'],
  ['dangling target table',[table('a',[col(),ref('missing','absent')])],'invalid_reference'],
  ['dangling target column',[table('a',[col(),ref('missing','b','absent')]),table('b')],'invalid_reference'],
];
for(const dialect of dialects)for(const [label,tables,expected] of invalid)test(`${dialect}: reject ${label} without changing payload`,()=>{
  const before=structuredClone(tables);
  assert.throws(()=>renderRelationalSchema(tables,dialect),e=>(e instanceof RelationalRelationshipError||e instanceof RelationalNameError)&&e.code===expected);
  assert.deepEqual(tables,before);
});

for(const dialect of dialects)test(`${dialect}: enum reference domain equality is set-based; byte CHECKs retain each original domain order`,()=>{
  const tables=[table('a',[col(),ref('state','b','state',{type:'enum',enumValues:['pending','active']})]),
    table('b',[col('state',{type:'enum',enumValues:['active','pending']})])];
  verify(renderRelationalSchema(tables,dialect),tables,dialect);
  for(const bad of [['pending'],['active','active'],null,[],['active','different'],['active','\ud800']]){
    const candidate=structuredClone(tables);candidate[0].columns[1].enumValues=bad;
    assert.throws(()=>renderRelationalSchema(candidate,dialect),e=>e instanceof RelationalRelationshipError&&e.code==='invalid_reference');
  }
});
