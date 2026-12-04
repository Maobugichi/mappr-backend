import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root=new URL('../../',import.meta.url),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=path=>JSON.parse(readFileSync(new URL(path,root),'utf8'));
const verify=entry=>{const bytes=readFileSync(new URL(entry.path,root));assert.equal(bytes.length,entry.bytes);assert.equal(hash(bytes),entry.sha256);assert.equal(hash(bytes.toString('utf8').replaceAll('\r\n','\n')),entry.normalizedLfSha256);};
export function readmeR8TransferEntry(original){
  const r8=read('tests/fixtures/readme-r8-source-transition.json');assert.equal(r8.fixtureVersion,1);assert.equal(r8.stage,'README R8');assert.equal(r8.nativeEvidence,false);
  assert.deepEqual(r8.retained.map(e=>e.path),['tests/fixtures/readme-r6-source-transition.json','tests/fixtures/readme-r6-source-transition.mjs','tests/fixtures/readme-r7-source-transition.json','tests/fixtures/readme-r7-source-transition.mjs']);r8.retained.forEach(verify);
  const r6=read(r8.retained[0].path),r7=read(r8.retained[2].path);
  assert.equal(r6.stage,'README R6');assert.equal(r7.stage,'README R7');assert.equal(r6.nativeEvidence,false);assert.equal(r7.nativeEvidence,false);
  assert.deepEqual(r6.implementation.map(e=>e.path),['src/services/changes/engine.ts','src/services/changes/errors.ts','src/services/changes/provider.ts','src/services/changes/readmePreview.ts','src/services/changes/readmePreviewPolicy.ts']);
  assert.deepEqual(r7.implementation.map(e=>e.path),['src/services/changes/engine.ts','src/services/changes/readmeCommit.ts','src/services/artifacts/readmePublication.ts']);
  assert.deepEqual(r8.implementation.map(e=>e.path),['src/app.ts','src/routes/iterate.ts','src/routes/diff.ts','src/routes/readmeHistory.ts','src/services/readmeHistory.ts','src/services/readmeHistoryEvidence.ts','src/services/changes/readmeCommit.ts']);
  assert.deepEqual(r8.transitions.map(e=>e.before.path),['src/services/changes/readmeCommit.ts']);
  assert.deepEqual(r8.transitions[0].before,r7.implementation[1]);assert.deepEqual(r8.transitions[0].after,r8.implementation[6]);r8.implementation.forEach(verify);
  verify(r7.implementation[0]);verify(r7.implementation[2]);r6.implementation.slice(1).forEach(verify);
  assert.deepEqual(r6.transitions.map(e=>e.before.path),['src/services/changes/engine.ts']);assert.deepEqual(r7.transitions.map(e=>e.before.path),['src/services/changes/engine.ts']);
  assert.deepEqual(r7.transitions[0].before,r6.implementation[0]);assert.deepEqual(r7.transitions[0].before,r6.transitions[0].after);assert.deepEqual(r7.transitions[0].after,r7.implementation[0]);
  if(original.path!=='src/services/changes/engine.ts')return original;assert.deepEqual(original,r6.transitions[0].before);return r7.implementation[0];
}
