import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSchemaJson, cloneSchemaJson, schemaJsonEqual, schemaJsonEvidence } from '../../src/services/schemaJson.ts';
import { validateRelationalSchemaEditingBase, relationalSchemaCandidate } from '../../src/services/changes/dbSchema.ts';
import { readFileSync } from 'node:fs';

const source='{"values":[9007199254740992,9007199254740993,-9007199254740993,0.123456789012345678901,1.0000000000000001e+0,1e3],"__proto__":{"keep":true}}';
test('numeric fidelity scoped JSON parsing and clones preserve validated numeric source tokens and safe own properties',()=>{
  const value=parseSchemaJson(source),cloned=cloneSchemaJson(value);
  assert.equal(JSON.stringify(value),source);assert.equal(JSON.stringify(cloned),source);
  assert.ok(Object.hasOwn(cloned,'__proto__'));assert.equal({}.keep,undefined);
  assert.equal(typeof cloned.values[0],'number');assert.equal(JSON.isRawJSON(cloned.values[1]),true);
  assert.equal(typeof cloned.values[1],'object');assert.notEqual(typeof cloned.values[1],'bigint');
  assert.throws(()=>parseSchemaJson('{"a":1};alert(1)'));assert.throws(()=>JSON.rawJSON('1, "unsafe": 2'));
  const ordinary=parseSchemaJson('{"rawJSON":"9007199254740993"}');assert.equal(JSON.isRawJSON(ordinary),false);
});
for(const [left,right,equal]of [
  ['9007199254740992','9007199254740993',false],['-9007199254740992','-9007199254740993',false],
  ['0.123456789012345678901','0.123456789012345678902',false],['1e3','1000',true],['1.0000000000000001','1',false],
  ['1.000e-999','0.1e-998',true],['-0','0',true],['1e1000000','10e999999',true],
])test(`numeric fidelity exact decimal comparison ${left}/${right}`,()=>{
  assert.equal(schemaJsonEqual(parseSchemaJson(left),parseSchemaJson(right)),equal);
});
test('numeric fidelity comparisons ignore object key order, preserve arbitrary array order, and require source evidence',()=>{
  assert.equal(schemaJsonEqual(parseSchemaJson('{"a":9007199254740993,"b":2}'),parseSchemaJson('{"b":2,"a":9007199254740993}')),true);
  assert.equal(schemaJsonEqual(parseSchemaJson('[9007199254740993,2]'),parseSchemaJson('[2,9007199254740993]')),false);
  assert.equal(schemaJsonEqual(parseSchemaJson('9007199254740993'),JSON.parse('9007199254740993')),false);
  assert.equal(JSON.stringify(schemaJsonEvidence(source,JSON.parse(source))),source);
  assert.throws(()=>schemaJsonEvidence(undefined,{}));assert.throws(()=>schemaJsonEvidence(source,{}));
});
test('numeric fidelity pure R7 candidates preserve exact raw metadata, reject hidden same-Number mutations, and keep declared operations clean',()=>{
  const root=new URL('../fixtures/',import.meta.url),system=JSON.parse(readFileSync(new URL('db-schema-r7.json',root))).system;
  const tables=JSON.parse(readFileSync(new URL('relational-r1.json',root))).tables;
  tables[0].numeric=JSON.parse(source);const base=parseSchemaJson(JSON.stringify({tables}).replace('9007199254740992,9007199254740992','9007199254740992,9007199254740993'));
  base.tables[0].numeric=parseSchemaJson(source);
  const before=JSON.stringify(base),value={...tables[0],tableName:'renamed_users'};delete value.numeric;
  // Rename is accompanied by explicit relationship retargeting to remain valid.
  const join={...tables[2],columns:tables[2].columns.map(c=>({...c,references:{...c.references,table:c.references.table==='users'?'renamed_users':c.references.table}}))};
  const result=relationalSchemaCandidate(system,base,{operations:[{op:'upsert_item',collection:'relationalSchema.tables',value},{op:'upsert_item',collection:'relationalSchema.tables',value:join}]});
  assert.equal(JSON.stringify(base),before);assert.equal(JSON.stringify(result.candidate.tables[0].numeric),source);
  assert.equal(Object.hasOwn(result.operations[0].value,'numeric'),false);
  const forged=cloneSchemaJson(result.candidate);forged.tables[0].numeric.values[1]=9007199254740992;
  assert.equal(schemaJsonEqual(forged,result.candidate),false);
  assert.doesNotThrow(()=>validateRelationalSchemaEditingBase(system,result.candidate));
});
