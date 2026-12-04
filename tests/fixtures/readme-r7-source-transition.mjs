import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root=new URL('../../',import.meta.url),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const load=path=>JSON.parse(readFileSync(new URL(path,root),'utf8'));
const verify=entry=>{const bytes=readFileSync(new URL(entry.path,root));assert.equal(bytes.length,entry.bytes);assert.equal(hash(bytes),entry.sha256);assert.equal(hash(bytes.toString('utf8').replaceAll('\r\n','\n')),entry.normalizedLfSha256);};
// Explicitly chain DB transfer -> R6 -> R7. Original manifests/verifiers and all
// transferred HTTP captures stay byte-identical. No wildcard source exceptions.
export function readmeR7TransferEntry(original){
  const r7=load('tests/fixtures/readme-r7-source-transition.json');
  assert.equal(r7.fixtureVersion,1);assert.equal(r7.stage,'README R7');assert.equal(r7.nativeEvidence,false);
  assert.deepEqual(r7.retained.map(x=>x.path),['tests/fixtures/readme-r6-source-transition.json','tests/fixtures/readme-r6-source-transition.mjs']);
  r7.retained.forEach(verify);
  const r6=load(r7.retained[0].path);assert.equal(r6.fixtureVersion,1);assert.equal(r6.stage,'README R6');assert.equal(r6.nativeEvidence,false);
  assert.deepEqual(r6.transitions.map(x=>x.before.path),['src/services/changes/engine.ts']);
  assert.deepEqual(r6.implementation.map(x=>x.path),['src/services/changes/engine.ts','src/services/changes/errors.ts','src/services/changes/provider.ts','src/services/changes/readmePreview.ts','src/services/changes/readmePreviewPolicy.ts']);
  assert.deepEqual(r7.transitions.map(x=>x.before.path),['src/services/changes/engine.ts']);
  assert.deepEqual(r7.implementation.map(x=>x.path),['src/services/changes/engine.ts','src/services/changes/readmeCommit.ts','src/services/artifacts/readmePublication.ts']);
  r7.implementation.forEach(verify);
  const step=r7.transitions[0];assert.deepEqual(step.before,r6.transitions[0].after);assert.deepEqual(step.before,r6.implementation[0]);assert.deepEqual(step.after,r7.implementation[0]);
  r6.implementation.slice(1).forEach(verify);
  if(original.path!=='src/services/changes/engine.ts')return original;
  assert.deepEqual(original,r6.transitions[0].before);return step.after;
}
