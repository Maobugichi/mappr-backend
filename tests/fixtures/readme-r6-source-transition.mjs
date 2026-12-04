// Preserve the original DB Schema transfer packet as historical evidence. R6
// necessarily extends the shared engine; pin that one explicit source transition
// and every R6 implementation file rather than rewriting the old packet or
// skipping its checks. All other transferred files retain exact original hashes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../../', import.meta.url);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export function readmeR6TransferEntry(original) {
  const transition = JSON.parse(readFileSync(new URL('readme-r6-source-transition.json', import.meta.url), 'utf8'));
  assert.equal(transition.fixtureVersion, 1); assert.equal(transition.stage, 'README R6'); assert.equal(transition.nativeEvidence, false);
  assert.deepEqual(transition.transitions.map(item => item.before.path), ['src/services/changes/engine.ts']);
  assert.deepEqual(transition.implementation.map(item => item.path), ['src/services/changes/engine.ts','src/services/changes/errors.ts','src/services/changes/provider.ts','src/services/changes/readmePreview.ts','src/services/changes/readmePreviewPolicy.ts']);
  for (const entry of transition.implementation) {
    const bytes = readFileSync(new URL(entry.path, root));
    assert.equal(bytes.length, entry.bytes); assert.equal(hash(bytes), entry.sha256);
    assert.equal(hash(bytes.toString('utf8').replaceAll('\r\n','\n')), entry.normalizedLfSha256);
  }
  const replacement = transition.transitions.find(item => item.before.path === original.path);
  if (!replacement) return original;
  assert.deepEqual(original, replacement.before);
  assert.deepEqual(replacement.after, transition.implementation.find(item => item.path === original.path));
  return replacement.after;
}
