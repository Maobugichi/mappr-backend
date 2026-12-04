import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderRelationalSchema, RelationalRelationshipError } from '../../src/services/relationalRender.ts';
import { RelationalEnumError, validateSqlEnumDomain } from '../../src/services/relationalEnums.ts';
import { quoteSqlIdentifier, relationalNamePlan } from '../../src/services/relationalNames.ts';

const fixture = JSON.parse(readFileSync(new URL('../fixtures/relational-r3.json',import.meta.url),'utf8'));
const dialects = ['postgres','mysql','sqlite'];
const col = (name='state',extra={}) => ({name,type:'enum',nullable:true,primaryKey:false,references:null,enumValues:['pending','active'],...extra});
const table = (tableName='orders',columns=[col()]) => ({entityId:tableName,tableName,columns});
const key = (name='id',extra={}) => col(name,{type:'uuid',nullable:false,primaryKey:true,enumValues:null,...extra});

// Read a COMPLETE emitted CHECK grammar, then decode its binary operands.
// No SQL is executed: modeled byte comparison is not native collation/coercion.
function readCheck(sql,tables,t,c,dialect) {
  const name=relationalNamePlan(tables)(['ck_enum',t.tableName,c.name,c.enumValues]);
  const q=value=>quoteSqlIdentifier(value,dialect);
  const lhs=dialect==='postgres'?`pg_catalog.convert_to(${q(c.name)},'UTF8')`:`CAST(${q(c.name)} AS ${dialect==='mysql'?'BINARY':'BLOB'})`;
  const operand=dialect==='postgres'?"pg_catalog\\.decode\\('([0-9a-f]*)','hex'\\)":"X'([0-9a-f]*)'";
  const prefix=`CONSTRAINT ${q(name)} CHECK (${lhs} IN (`;
  const start=sql.indexOf(prefix);assert.ok(start>=0,'named CHECK with exact column byte conversion');
  assert.equal(sql.indexOf(prefix,start+1),-1,'CHECK declared exactly once');
  const body=sql.slice(start+prefix.length),pattern=new RegExp(`^(?:${operand})(?:, ${operand})*\\)\\)`);
  const full=body.match(pattern);assert.ok(full,'complete nonempty binary operand list');
  assert.match(body.slice(full[0].length),/^(?:,\n|\n\))/,'no additional injected CHECK expression');
  const hexes=[...full[0].slice(0,-2).matchAll(new RegExp(operand,'g'))].map(match=>match[1]);
  const bytes=hexes.map(hex=>{assert.match(hex,/^(?:[0-9a-f]{2})*$/);return Buffer.from(hex,'hex');});
  const values=bytes.map(value=>{const text=value.toString('utf8');assert.deepEqual(Buffer.from(text,'utf8'),value);return text;});
  return {hexes,values,contains:value=>value===null?null:bytes.some(bytes=>bytes.equals(Buffer.from(value,'utf8')))};
}

for(const dialect of dialects) {
  test(`${dialect}: all fixture label bytes and original domain order survive complete CHECK encoding`,()=>{
    const c=col('st`a"te\n.value',{enumValues:fixture.labels.map(item=>item.value),raw:{order:[2,1]}});
    const tables=[table('or`d"ers',[key(),c])],before=structuredClone(tables);
    const sql=renderRelationalSchema(tables,dialect),check=readCheck(sql,tables,tables[0],c,dialect);
    assert.deepEqual(check.hexes,fixture.labels.map(item=>item.hex));
    assert.deepEqual(check.values,c.enumValues);
    for(const value of c.enumValues)assert.equal(check.contains(value),true);
    assert.equal(check.contains('not in domain'),false);assert.equal(check.contains(null),null);
    assert.deepEqual(tables,before);assert.equal((sql.match(/ CHECK /g)??[]).length,1);
    assert.doesNotMatch(sql,/CREATE TYPE| AS ENUM|\benum\(/i);
  });

  for(const [allowed,other] of [['Paid','paid'],['e','é'],['é','e\u0301'],['x','x '],['',' ']]) {
    test(`${dialect}: byte membership distinguishes ${JSON.stringify(allowed)} from ${JSON.stringify(other)}`,()=>{
      const c=col('state',{enumValues:[allowed]}),tables=[table('orders',[c])];
      const check=readCheck(renderRelationalSchema(tables,dialect),tables,tables[0],c,dialect);
      assert.equal(check.contains(allowed),true);assert.equal(check.contains(other),false);
    });
  }

  test(`${dialect}: labels that look like SQL cannot escape a binary operand`,()=>{
    const attack="'); DROP TABLE orders; -- \\\n\t\"`";
    const c=col('state',{enumValues:[attack]}),tables=[table('orders',[c])],sql=renderRelationalSchema(tables,dialect);
    assert.deepEqual(readCheck(sql,tables,tables[0],c,dialect).values,[attack]);
    assert.doesNotMatch(sql,/DROP TABLE|--/);assert.equal(sql.split(';').length,2);
  });

  for(const scalar of ['a','é','😀'])test(`${dialect}: 255 ${scalar} scalars accepted, 256 rejected without truncation`,()=>{
    const c=col('state',{enumValues:[scalar.repeat(255)]}),tables=[table('orders',[c])];
    assert.deepEqual(readCheck(renderRelationalSchema(tables,dialect),tables,tables[0],c,dialect).values,c.enumValues);
    c.enumValues=[scalar.repeat(256)];
    assert.throws(()=>renderRelationalSchema(tables,dialect),error=>error instanceof RelationalEnumError&&error.code==='invalid_enum');
  });

  for(const [label,domain,code] of [
    ['empty domain',[],'invalid_enum'],['null domain',null,'invalid_enum'],
    ['missing domain',undefined,'invalid_schema'],['non-array domain','active','invalid_schema'],
    ['non-string label',['a',1],'invalid_schema'],['duplicate labels',['Paid','Paid'],'invalid_enum'],
    ['duplicate empty labels',['',''],'invalid_enum'],['NUL',['a\0b'],'unrepresentable_literal'],
    ['lone high surrogate',['\ud800'],'unrepresentable_literal'],['lone low surrogate',['\udfff'],'unrepresentable_literal'],
    ['surrogate within text',['a\ud800b'],'unrepresentable_literal'],
  ])test(`${dialect}: rejects ${label} before returning SQL`,()=>{
    const tables=[table('orders',[col('state',{enumValues:domain})])],before=structuredClone(tables);
    assert.throws(()=>renderRelationalSchema(tables,dialect),error=>{
      assert.ok(error instanceof RelationalEnumError);assert.equal(error.code,code);
      assert.deepEqual(error.path,['tables',0,'columns',0,'enumValues',...(Array.isArray(domain)&&domain.length?[domain.length-1]:[])]);
      assert.equal(error.message,'The relational schema contains an unsupported enum declaration.');return true;
    });
    assert.deepEqual(tables,before);
  });

  test(`${dialect}: nullable and required enums keep CHECK UNKNOWN separate from NOT NULL`,()=>{
    const columns=[col('optional',{enumValues:['']}),col('required',{nullable:false}),col('pk',{nullable:false,primaryKey:true})];
    const tables=[table('orders',columns)],sql=renderRelationalSchema(tables,dialect);
    const q=name=>quoteSqlIdentifier(name,dialect);
    for(const c of columns){
      const line=sql.split('\n').find(line=>line.startsWith(`  ${q(c.name)} `));assert.ok(line);
      assert.equal(line.includes('NOT NULL'),!c.nullable);
      assert.equal(readCheck(sql,tables,tables[0],c,dialect).contains(null),null);
    }
    assert.doesNotMatch(sql,/IS NOT NULL|COALESCE/);
  });

  test(`${dialect}: non-enum null domains get no invented CHECK; non-null domains fail closed`,()=>{
    const tables=[table('orders',Object.keys(fixture.mysqlOrdinaryTypes).map(type=>key(type,{type,primaryKey:false})))];
    assert.doesNotMatch(renderRelationalSchema(tables,dialect),/CHECK/);
    for(const domain of [[],['x']]){
      tables[0].columns[0].enumValues=domain;
      assert.throws(()=>renderRelationalSchema(tables,dialect),error=>error instanceof RelationalEnumError&&error.code==='invalid_enum');
    }
    delete tables[0].columns[0].enumValues;
    assert.throws(()=>renderRelationalSchema(tables,dialect),error=>error instanceof RelationalEnumError&&error.code==='invalid_schema');
  });

  test(`${dialect}: compatible enum FK cycles retain every PK/FK/CHECK, support index and raw extension`,()=>{
    const domain=fixture.labels.map(item=>item.value);
    const tables=[table('a',[col('id',{primaryKey:true,nullable:false,enumValues:domain}),
      col('b_state',{enumValues:[...domain].reverse(),references:{table:'b',column:'id'},extra:{constraint:'read only'}})]),
      table('b',[col('id',{primaryKey:true,nullable:false,enumValues:[...domain].reverse()}),
        col('a_state',{enumValues:domain,references:{table:'a',column:'id'}})])];
    const before=structuredClone(tables),sql=renderRelationalSchema(tables,dialect),name=relationalNamePlan(tables),q=value=>quoteSqlIdentifier(value,dialect);
    assert.equal(renderRelationalSchema([...tables].reverse(),dialect),sql);
    assert.equal((sql.match(/ PRIMARY KEY /g)??[]).length,2);
    assert.equal((sql.match(/ FOREIGN KEY /g)??[]).length,2);
    assert.equal((sql.match(/ CHECK /g)??[]).length,4);
    assert.equal((sql.match(/ALTER TABLE /g)??[]).length,dialect==='sqlite'?0:2);
    assert.equal((sql.match(/  INDEX /g)??[]).length,dialect==='mysql'?2:0);
    for(const t of tables)for(const c of t.columns){
      assert.deepEqual(readCheck(sql,tables,t,c,dialect).values,c.enumValues);
      if(c.references){const r=c.references;
        const declaration=`CONSTRAINT ${q(name(['fk',t.tableName,c.name,r.table,r.column]))} FOREIGN KEY (${q(c.name)}) REFERENCES ${q(r.table)} (${q(r.column)})`;
        assert.equal(sql.split(declaration).length,2,'exact FK once');
      }
    }
    assert.deepEqual(tables,before);
    for(const incompatible of [domain.slice(1),[...domain,'Paid ']]){
      const candidate=structuredClone(tables);candidate[0].columns[1].enumValues=incompatible;
      assert.throws(()=>renderRelationalSchema(candidate,dialect),error=>error instanceof RelationalRelationshipError&&error.code==='invalid_reference');
    }
  });
}

test('MySQL: every CREATE has the exact frozen profile; every enum has explicit matching charset/collation',()=>{
  const tables=[table('ordinary',Object.entries(fixture.mysqlOrdinaryTypes).map(([type])=>key(type,{type,primaryKey:false}))),
    table('enums',[col('optional'),col('required',{nullable:false})])];
  const sql=renderRelationalSchema(tables,'mysql');
  const statements=sql.split(';').map(part=>part.trim()).filter(Boolean);
  assert.equal(statements.length,2);
  for(const statement of statements)assert.ok(statement.endsWith(`\n) ${fixture.mysqlOptions}`));
  assert.equal(sql.split(fixture.mysqlOptions).length-1,2);
  for(const [type,rendered] of Object.entries(fixture.mysqlOrdinaryTypes)){
    assert.ok(sql.includes(`  \`${type}\` ${rendered} NOT NULL`));
    const line=sql.split('\n').find(line=>line.startsWith(`  \`${type}\` `));
    assert.doesNotMatch(line,/CHARACTER SET|COLLATE|CHECK|BINARY/);
  }
  for(const name of ['optional','required'])assert.ok(sql.includes(`\`${name}\` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin `));
  assert.doesNotMatch(sql,/SET NAMES|SET GLOBAL|ALTER DATABASE|FOREIGN_KEY_CHECKS/);
  assert.equal(renderRelationalSchema([],'mysql'),'');
});

for(const type of ['uuid','string','text'])test(`MySQL: ${type} reference compatibility retains logical-type and common-table-profile behavior`,()=>{
  const tables=[table('parent',[key('id',{type})]),table('child',[key(),key('parent_id',{type,primaryKey:false,references:{table:'parent',column:'id'}})])];
  if(type==='text')assert.throws(()=>renderRelationalSchema(tables,'mysql'),error=>error instanceof RelationalRelationshipError&&error.code==='unsupported_key_type');
  else {
    const sql=renderRelationalSchema(tables,'mysql');
    assert.equal(sql.split(fixture.mysqlOptions).length-1,2);
    assert.ok(sql.includes('FOREIGN KEY (`parent_id`) REFERENCES `parent` (`id`)'));
    assert.doesNotMatch(sql,/CHARACTER SET.*NOT NULL/,'ordinary key columns inherit the same table collation');
  }
});

for(const dialect of ['postgres','sqlite'])test(`${dialect}: MySQL table/column options never leak into other dialects`,()=>{
  assert.doesNotMatch(renderRelationalSchema([table()],dialect),/ENGINE=|ROW_FORMAT=|utf8mb4|COLLATE/);
});

test('enum validation returns the original domain without changing nested metadata or array order',()=>{
  const domain=Object.freeze(['paid','Paid','é','e\u0301','x ','']);
  assert.equal(validateSqlEnumDomain(domain),domain);
  assert.deepEqual(domain,['paid','Paid','é','e\u0301','x ','']);
});
