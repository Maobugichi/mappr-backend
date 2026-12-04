import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { readmeR8TransferEntry } from '../fixtures/readme-r8-source-transition.mjs';
import { parseSchemaJson,schemaJsonEqual } from '../../src/services/schemaJson.ts';
const root=new URL('../../',import.meta.url),base=new URL('../fixtures/',import.meta.url),read=name=>JSON.parse(readFileSync(new URL(name,base),'utf8'));
const hash=value=>createHash('sha256').update(value).digest('hex'),keys=(v,names)=>assert.deepEqual(Object.keys(v).sort(),[...names].sort());
test('README R8 fixture packet has exact hashes, provenance, DTOs, raw numeric evidence and safe privacy cases',()=>{
  const bundle=read('readme-r8-contract.json'),manifest=read('readme-r8-manifest.json'),bytes=readFileSync(new URL('readme-r8-contract.json',base));
  assert.equal(bundle.fixtureVersion,1);assert.equal(bundle.contractVersion,1);assert.equal(bundle.nativeEvidence,false);assert.equal(manifest.nativeEvidence,false);
  assert.equal(hash(bytes),manifest.bundle.sha256);assert.equal(bytes.length,manifest.bundle.bytes);assert.equal(bundle.scenarios.length,manifest.scenarioCount);
  assert.equal(new Set(bundle.scenarios.map(s=>s.scenarioId)).size,bundle.scenarios.length);assert.equal(manifest.files.length,bundle.scenarios.length);
  assert.equal(hash(readFileSync(new URL(manifest.producer.sourceFile,root))),manifest.producer.sourceSha256);
  for(const s of bundle.scenarios){const raw=readFileSync(new URL(s.response.rawTextFile,base)),entry=manifest.files.find(e=>e.path==='tests/fixtures/'+s.response.rawTextFile);
    assert.equal(hash(raw),entry.sha256);assert.equal(raw.length,entry.bytes);assert.equal(raw.toString('utf8'),s.response.rawText);assert.equal(hash(raw),s.response.rawTextSha256);
    assert.ok(s.evidence.startsWith('actual Express'));assert.equal(s.sequence.setupSource,'tests/changes/readme-history-cases.mjs');assert.ok(s.sequence.testName.startsWith('README R8'));assert.equal(s.request.headers.cookie,undefined);
    if(s.request.method==='HEAD'){assert.equal(raw.length,0);continue;}
    const body=parseSchemaJson(s.response.rawText);
    if(s.request.path.includes('/readme/generations')&&s.response.status===200){
      const baseKeys=['contractVersion','mapId','artifactType','currentRevision','selectedGenerationId','readMode','inspectionOnly','protection'];
      keys(body,[...baseKeys,...(body.generation?['generation']:['generations','pagination'])]);assert.equal(body.artifactType,'readme');assert.equal(body.readMode,'history');assert.equal(body.inspectionOnly,true);
      keys(body.protection,['required','firstReviewedRevision','reviewHeadGenerationId']);
      for(const g of body.generation?[body.generation]:body.generations){
        const metadata=['generationId','origin','sourceRevision','sourceFingerprint','generatorVersion','publishedAt','recordedAt','parentGenerationId','proposalId','appliedRevision','reviewKind','selected','freshness'];
        keys(g,[...metadata,...(body.generation?['document','reviewEvent']:[])]);assert.match(g.recordedAt,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
        keys(g.freshness,['status','reason']);assert.equal(g.selected,g.generationId===body.selectedGenerationId);assert.equal(g.origin==='legacy_archive'?g.publishedAt===null:g.publishedAt===g.recordedAt,true);
        if(g.document)keys(g.document,['mapId','version','overview','gettingStarted','createdAt','updatedAt']);
        if(g.reviewEvent)keys(g.reviewEvent,['revision','proposalId','baseArtifact','diff','publication']);
      }
      assert.equal(s.response.headers['x-mappr-current-revision'],String(body.currentRevision));
      if(body.generation)assert.equal(s.response.headers['x-mappr-artifact-generation'],body.generation.generationId);
    }
    if(s.request.path.includes('/readme/generations')&&s.response.status>=400){keys(body,['error']);assert.equal(s.response.headers['x-mappr-current-revision'],undefined);}
    if(s.scenarioId.endsWith('.public')||s.scenarioId.includes('.public_adjacent')){assert.equal(Object.hasOwn(body,'readmeEvents'),false);assert.equal(Object.hasOwn(body.diff,'readme'),false);}
  }
  const generated=bundle.scenarios.find(s=>s.scenarioId==='generated.detail'),source=generated.response.rawText;
  for(const token of ['9007199254740992','9007199254740993','-9007199254740993','0.123456789012345678901','1.234567890123456789e30'])assert.ok(source.includes(token));
  const ordinary=JSON.parse(source);assert.equal(ordinary.generation.document.gettingStarted[0].extension.integers[0],ordinary.generation.document.gettingStarted[0].extension.integers[1]);
  const exact=parseSchemaJson(source);assert.equal(schemaJsonEqual(exact.generation.document.gettingStarted[0].extension.integers[0],exact.generation.document.gettingStarted[0].extension.integers[1]),false);
});
test('README R8 source transition retains all earlier explicit implementation pins',()=>{
  for(const entry of read('db-schema-reference-manifest.json').files)readmeR8TransferEntry(entry);
});
