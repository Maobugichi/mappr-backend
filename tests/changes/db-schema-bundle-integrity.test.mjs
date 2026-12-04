import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { readmeR8TransferEntry } from '../fixtures/readme-r8-source-transition.mjs';
import { parseSchemaJson, schemaJsonEqual } from '../../src/services/schemaJson.ts';
const base=new URL('../fixtures/',import.meta.url),read=name=>parseSchemaJson(readFileSync(new URL(name,base),'utf8'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

test('DB schema transferred bundle has complete actual responses, raw-text hashes, mode coverage and no credentials',()=>{
  const bundle=read('db-schema-contract.json'),exports=read(bundle.relatedFixtures.exports),conformance=read(bundle.relatedFixtures.conformance),manifest=read(bundle.relatedFixtures.referenceManifest);
  assert.equal(bundle.fixtureVersion,2);assert.equal(bundle.certification,'BACKEND_WIRE_FIDELITY_VERIFIED_OFFLINE_CLIENT_PARSING_REQUIRED');
  const ids=new Set();
  for(const scenario of [...bundle.scenarios,...exports.scenarios]){
    assert.equal(ids.has(scenario.scenarioId),false);ids.add(scenario.scenarioId);
    assert.ok(scenario.artifactMode);assert.ok(scenario.request.path.startsWith('/maps/'));
    assert.ok(scenario.response.status>=200&&scenario.response.status<600);assert.ok(Object.hasOwn(scenario.response,'body'));
    assert.equal(Object.keys(scenario.request.headers).some(name=>/cookie|authorization/i.test(name)),false);
    assert.equal(Object.keys(scenario.response.headers).some(name=>/^set-cookie$/i.test(name)),false);
    if(scenario.response.rawTextFile){const bytes=readFileSync(new URL(scenario.response.rawTextFile,base));
      assert.equal(hash(bytes),scenario.response.rawTextSha256);assert.ok(schemaJsonEqual(parseSchemaJson(bytes.toString()),scenario.response.body));
    }
  }
  for(const mode of ['relational_schema','document_schema']){
    const scenarios=bundle.scenarios.filter(s=>s.artifactMode===mode);assert.ok(scenarios.length>=30);
    for(const suffix of ['preview_add_update_remove','apply_complete','reject_original_base','numeric_tracked_before','numeric_preview','numeric_apply','numeric_tracked_after','numeric_history_adjacent','numeric_history_wide'])assert.ok(ids.has(`${mode}.${suffix}`));
    const evidence=bundle.numericEvidence.find(e=>e.artifactMode===mode);assert.equal(evidence.checks.length,9);
    assert.equal(evidence.checks.filter(e=>e.exactSourceTokensOnWire).length,9);
    for(const entry of evidence.checks){assert.equal(entry.emittedTokensByLocation.length,3);assert.equal(entry.ordinaryResponseJsonCollapsesDistinctValues,true);}
  }
  assert.equal(conformance.cases.length>=80,true);
  assert.equal(new Set(exports.scenarios.filter(s=>s.scenarioId.startsWith('export.sql.typed.')).map(s=>s.response.body.reason)).size,10);
  for(const file of manifest.files){const expected=readmeR8TransferEntry(file),bytes=readFileSync(new URL('../../'+file.path,import.meta.url));assert.equal(hash(bytes),expected.sha256);}
  assert.equal(manifest.mysqlReference.actualDataSha256,manifest.mysqlReference.dataSha256);
  const old=read(bundle.relatedFixtures.historicalNumericNegatives);assert.equal(old.examples.length,6);
  for(const entry of old.examples){assert.equal(entry.expected.acceptableCurrentBackendBehavior,false);assert.equal(hash(entry.originalRawResponseText),entry.originalRawSha256);}
});

test('DB schema numeric evidence proves installed default PostgreSQL JSONB decoding collapses distinct tokens without a connection',()=>{
  const source=readFileSync(new URL('db-schema-raw/numeric-source.json',base),'utf8');
  const decode=pg.types.getTypeParser(3802,'text'),value=decode(source);
  assert.equal(value.pair[0],9007199254740992);assert.equal(value.pair[0],value.pair[1]);
  assert.equal(value.negative[0],value.negative[1]);assert.equal(value.decimal[0],value.decimal[1]);
  assert.equal(typeof value.pair[0],'number');
  const tokens=JSON.parse(source,(_key,item,context)=>typeof item==='number'?{source:context.source}:item);
  assert.notDeepEqual(tokens.pair[0],tokens.pair[1]);assert.notDeepEqual(tokens.decimal[0],tokens.decimal[1]);
  assert.notEqual(JSON.stringify(value),source);
});
