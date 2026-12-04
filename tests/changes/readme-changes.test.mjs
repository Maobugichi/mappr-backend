import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReadmeContentChange, buildReadmeReaffirmationChange, validateReadmeEditingBase,
  validateReadmeDeltaText, validateReadmeDiffText, assertReadmeContext, ReadmeContentOperationsSchema,
  ReadmeContentOutputSchema, ReadmeReaffirmationOperationsSchema, ReadmeDeltaSchema } from '../../src/services/changes/readme.ts';
import { digest, generatorVersion, ARTIFACT_POLICY } from '../../src/services/artifacts/registry.ts';
import { parseSchemaJson, cloneSchemaJson, schemaJsonEqual } from '../../src/services/schemaJson.ts';
import { computeSystemDiff } from '../../src/services/diff.ts';
import { ChangeError } from '../../src/services/changes/errors.ts';

const ids = { map: '11111111-1111-4111-8111-111111111111', row: '22222222-2222-4222-8222-222222222222', generation: '33333333-3333-4333-8333-333333333333' };
const context = { activeView: 'readme', selectedTarget: null };
const system = () => ({ meta: { productName: 'Synthetic R5', oneLineSummary: '' }, product: { summary: '', concepts: [] },
  users: [], features: [], techStack: [], architecture: { nodes: [], edges: [] }, dataModel: { entities: [], relations: [] },
  designSystem: { colors: [], typography: [], spacing: [], components: [] }, developmentPlan: [] });
// Synthetic retained SQL text, NOT a response capture or a database query. The
// decoded driver row intentionally rounds some values; only source text is exact.
const rawSteps = '[{"description":"Duplicate","command":null,"extra":{"n":9007199254740992,"nested":[-9007199254740993,0.123456789012345678901,1.234567890123456789e+30,"🚀"]},"__proto__":{"saved":"first"},"constructor":{"kind":"data"},"prototype":[1],"hasOwnProperty":"data","toJSON":"data"},'
  + '{"description":"Duplicate","command":null,"extra":{"n":9007199254740993,"nested":[-9007199254740992,0.123456789012345678902,1.234567890123456790e+30]},"__proto__":{"saved":"second"}},'
  + '{"description":"Last\\nline","command":"","extra":{"keep":true}}]';
function evidence(stepsText = rawSteps, overview = 'Original overview') {
  const record = { id: ids.row, map_id: ids.map, version: 1, overview, getting_started: [], created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z' };
  const payload_text = JSON.stringify(record).replace('"getting_started":[]', '"getting_started":' + stepsText);
  const sourceText = JSON.stringify(system()), version = generatorVersion('readme');
  return { mapId: ids.map, currentRevision: 3, baseArtifact: { artifactType: 'readme', version: 1, sourceRevision: 1, generationId: ids.generation }, sourceText,
    row: { record: JSON.parse(payload_text), payload_text, generation_id: ids.generation, provenance: { id: ids.generation, map_id: ids.map,
      artifact_type: 'readme', storage_key: '1', origin: 'generated', source_revision: 1, generator_version: version,
      dependency_policy: ARTIFACT_POLICY, input_fingerprint: digest(JSON.stringify([ARTIFACT_POLICY,version,sourceText])), payload_fingerprint: digest(payload_text) } } };
}
const overview = value => ({ op: 'set_field', path: 'readme.overview', value });
const setup = (sourceIndices, value) => ({ op: 'set_field', path: 'readme.gettingStarted', sourceIndices, value });
const step = (description = 'Duplicate', command = null) => ({ description, command });
const output = (...operations) => ({ operations });
const build = (e, ...ops) => buildReadmeContentChange(system(), e, context, output(...ops));
const throws = (fn, code = 'change_not_valid') => assert.throws(fn, error => error instanceof ChangeError && error.code === code);
function freeze(value) { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value); } return value; }
function validDelta(change) {
  const text = JSON.stringify(change.diff.readme);
  assert.ok(schemaJsonEqual(validateReadmeDeltaText(text), change.diff.readme));
  assert.ok(schemaJsonEqual(validateReadmeDiffText(system(), JSON.stringify(change.diff)), change.diff));
  assert.equal(change.diff.hasChanges, true); assert.deepEqual(change.affectedSections, ['readme']);
  const { readme, ...canonical } = change.diff;
  assert.deepEqual(canonical, { ...computeSystemDiff(system(), system()), hasChanges: true });
}

test('README R5 verified raw base preserves exact metadata and original G/V/S without aliasing', () => {
  const e = evidence(), before = JSON.stringify(e), base = validateReadmeEditingBase(e);
  assert.deepEqual(base.baseArtifact, e.baseArtifact); assert.equal(base.currentRevision, 3);
  assert.ok(JSON.stringify(base.payload).includes('9007199254740993'));
  assert.ok(JSON.stringify(base.payload).includes('0.123456789012345678901'));
  assert.equal(Object.getPrototypeOf(base.payload.gettingStarted[0]), Object.prototype);
  assert.equal(Object.hasOwn(base.payload.gettingStarted[0], '__proto__'), true);
  base.payload.gettingStarted[0].extra.n = 0; base.baseArtifact.version = 2;
  assert.equal(JSON.stringify(e), before);
});

test('README R5 overview-only edit retains complete exact ordered setup and empty nested delta', () => {
  const e = freeze(evidence()), s = freeze(system()), operations = freeze(output(overview('  Unicode résumé 🚀\nNew line.  ')));
  const result = buildReadmeContentChange(s, e, freeze(context), operations); validDelta(result);
  assert.equal(result.candidate.overview, '  Unicode résumé 🚀\nNew line.  ');
  assert.ok(schemaJsonEqual(result.candidate.gettingStarted, parseSchemaJson(rawSteps)));
  assert.deepEqual(result.diff.readme.changedFields, ['overview']);
  assert.deepEqual(result.diff.readme.gettingStarted, { added: [], removed: [], changed: [], positions: [] });
  result.candidate.gettingStarted[0].extra.n = 0;
  assert.ok(JSON.stringify(result.diff.readme.after).includes('9007199254740993'));
  assert.equal(e.row.record.overview, 'Original overview');
});

test('README R5 complete two-field delta uses canonical operation order and explicit mapping only', () => {
  const e = evidence(), ops = output(setup([1,0,null], [step('Changed', ''), step(), step('', null)]), overview(''));
  const original = JSON.stringify(ops), result = buildReadmeContentChange(system(), e, context, ops); validDelta(result);
  assert.deepEqual(result.operations.map(op => op.path), ['readme.overview','readme.gettingStarted']);
  assert.equal(JSON.stringify(ops), original); assert.equal(result.candidate.overview, '');
  const d = result.diff.readme;
  assert.deepEqual(d.changedFields, ['overview','gettingStarted']);
  assert.deepEqual(d.gettingStarted.positions, [{ beforeIndex: 1, afterIndex: 0 }, { beforeIndex: 0, afterIndex: 1 }]);
  assert.deepEqual(d.gettingStarted.changed.map(({beforeIndex,afterIndex,changedFields}) => ({beforeIndex,afterIndex,changedFields})),
    [{ beforeIndex: 1, afterIndex: 0, changedFields: ['description','command'] }]);
  assert.deepEqual(d.gettingStarted.removed, [{ beforeIndex: 2, before: d.before.gettingStarted[2] }]);
  assert.deepEqual(d.gettingStarted.added, [{ afterIndex: 2, after: { description: '', command: null } }]);
  assert.equal(Object.keys(result.candidate.gettingStarted[2]).sort().join(','), 'command,description');
  assert.equal(result.candidate.gettingStarted[0].__proto__.saved, 'second');
  assert.equal(result.candidate.gettingStarted[1].__proto__.saved, 'first');
});

for (const [name, indices, values, expectedPositions] of [
  ['duplicate-text reorder', [1,0,2], [step(),step(),step('Last\nline','')], [{beforeIndex:1,afterIndex:0},{beforeIndex:0,afterIndex:1}]],
  ['insertion shifts all original positions', [null,0,1,2], [step('New'),step(),step(),step('Last\nline','')], [{beforeIndex:0,afterIndex:1},{beforeIndex:1,afterIndex:2},{beforeIndex:2,afterIndex:3}]],
  ['removal shifts a later position', [0,2], [step(),step('Last\nline','')], [{beforeIndex:2,afterIndex:1}]],
  ['empty array removes every source', [], [], []],
  ['changed and moved', [2,0], [step('Last changed',''),step()], [{beforeIndex:2,afterIndex:0},{beforeIndex:0,afterIndex:1}]],
]) test('README R5 ' + name + ' has complete independently valid snapshots', () => {
  const result = build(evidence(), setup(indices, values)); validDelta(result);
  assert.deepEqual(result.diff.readme.gettingStarted.positions, expectedPositions);
});

test('README R5 empty generated base, empty overview and nullable versus empty commands remain valid', () => {
  const empty = build(evidence('[]',''), setup([null,null], [step('',null),step('','')])); validDelta(empty);
  assert.deepEqual(empty.candidate.gettingStarted, [{ description: '', command: null }, { description: '', command: '' }]);
  const changed = build(evidence('[{"description":"","command":null}]',''), setup([0], [step('','')])); validDelta(changed);
  assert.deepEqual(changed.diff.readme.gettingStarted.changed[0].changedFields, ['command']);
});
test('README R5 a literal backslash-n and a saved newline are different string values', () => {
  const result = build(evidence(), setup([0,1,2], [step(),step(),step('Last\\nline','')])); validDelta(result);
  assert.equal(result.diff.readme.before.gettingStarted[2].description, 'Last\nline');
  assert.equal(result.diff.readme.after.gettingStarted[2].description, 'Last\\nline');
  assert.deepEqual(result.diff.readme.gettingStarted.changed[0].changedFields, ['description']);
});

for (const bad of [null, {}, { activeView: 'readme' }, { activeView: 'readme', selectedTarget: 'overview' },
  { activeView: 'overview', selectedTarget: null }, { ...context, extra: true },
  Object.assign(Object.create({ selectedTarget: null }), { activeView: 'readme' })]) test('README R5 unsupported context rejects: ' + JSON.stringify(bad), () => {
  throws(() => assertReadmeContext(bad), 'unsupported_scope');
  throws(() => buildReadmeContentChange(system(), evidence(), bad, output(overview('Changed'))), 'unsupported_scope');
});

const invalidOps = {
  empty: [], duplicate: [overview('One'),overview('Two')], tooMany: [overview('One'),overview('Two'),overview('Three')],
  arbitraryPath: [{ ...overview('Changed'), path: 'readme.markdown' }], canonicalPath: [{ ...overview('Changed'), path: 'product.summary' }],
  wrongArtifact: [{ op: 'remove_item', collection: 'relationalSchema.tables', key: 'e' }],
  unknownOp: [{ ...overview('Changed'), op: 'replace' }], unknownOpField: [{ ...overview('Changed'), sourceIndices: [] }],
  unknownRootOp: [{ ...overview('Changed'), metadata: {} }], wrongOverview: [overview(null)],
  missingCommand: [setup([0], [{ description: 'Changed' }])], wrongCommand: [setup([0], [step('Changed', 1)])],
  wrongDescription: [setup([0], [step(null)])], extraStep: [setup([0], [{ ...step(), metadata: {} }])],
  nullValue: [setup([0], null)], missingMapping: [{ op: 'set_field', path: 'readme.gettingStarted', value: [] }],
  negative: [setup([-1], [step()])], fractional: [setup([0.5], [step()])], outOfRange: [setup([3], [step()])],
  duplicateIndex: [setup([0,0], [step(),step()])], mismatchedLength: [setup([0], [step(),step()])],
  stringIndex: [setup(['0'], [step()])], nonfinite: [setup([Infinity], [step()])],
  mixedReaffirmation: [overview('Changed'),{ op: 'reaffirm_source', path: 'readme' }],
};
for (const [name, operations] of Object.entries(invalidOps)) test('README R5 rejects malformed operations: ' + name, () => {
  const before = structuredClone(operations); throws(() => buildReadmeContentChange(system(), evidence(), context, { operations }));
  assert.deepEqual(operations, before);
});
for (const extra of [{ summary: 'Model summary' }, { diff: {} }, { candidate: {} }, { sourceReview: {} }]) {
  test('README R5 provider cannot author ' + Object.keys(extra)[0], () => throws(() => buildReadmeContentChange(system(), evidence(), context, { ...output(overview('Changed')), ...extra })));
}
for (const key of ['__proto__','constructor','prototype','hasOwnProperty','toJSON']) {
  test('README R5 provider-created special metadata is rejected rather than interpreted or stripped: ' + key, () => {
    const value = Object.fromEntries([['description','Changed'],['command',null],[key,{ untrusted: true }]]);
    throws(() => build(evidence(), setup([0],[value])));
    assert.equal(Object.getPrototypeOf(value), Object.prototype); assert.equal({}.untrusted, undefined);
  });
}

for (const [name, e, operations] of [
  ['overview', evidence(), [overview('Original overview')]],
  ['ordered setup', evidence('[{"description":"same","command":null}]'), [setup([0],[step('same')])]],
  ['identical duplicate swap', evidence('[{"description":"same","command":""},{"description":"same","command":""}]'), [setup([1,0],[step('same',''),step('same','')])]],
  ['equal numeric meanings', evidence('[{"description":"same","command":null,"n":1e2},{"description":"same","command":null,"n":100}]'), [setup([1,0],[step('same'),step('same')])]],
]) test('README R5 complete semantic no-op: ' + name, () => throws(() => build(e, ...operations), 'no_changes'));
for (const ops of [[overview('Original overview'),setup([],[])], [overview('Changed'),setup([0,1,2],[step(),step(),step('Last\nline','')])]]) {
  test('README R5 redundant field within an otherwise changing proposal is invalid', () => throws(() => build(evidence(), ...ops)));
}

const corruptEvidence = {
  missingText: e => { delete e.row.payload_text; }, malformedText: e => { e.row.payload_text = '{'; },
  roundedTamper: e => { e.row.payload_text = e.row.payload_text.replace('9007199254740993','9007199254740992'); },
  driverMismatch: e => { e.row.record.overview = 'Not the stored source'; },
  payloadHash: e => { e.row.provenance.payload_fingerprint = '0'.repeat(64); },
  sourceHash: e => { e.row.provenance.input_fingerprint = '0'.repeat(64); },
  sourceText: e => { e.sourceText = '{}'; }, sourceWhitespace: e => { e.sourceText += ' '; },
  wrongMap: e => { e.row.provenance.map_id = ids.row; }, wrongRecordMap: e => { e.row.record.map_id = ids.row; },
  wrongKind: e => { e.row.provenance.artifact_type = 'adrs'; }, wrongSlot: e => { e.row.provenance.storage_key = '2'; },
  wrongGeneration: e => { e.row.generation_id = ids.row; }, wrongSourceRevision: e => { e.baseArtifact.sourceRevision = 2; },
  wrongVersion: e => { e.baseArtifact.version = 2; }, futureVersion: e => { e.currentRevision = 0; },
  extraIdentity: e => { e.baseArtifact.extra = true; }, unverifiedOrigin: e => { e.row.provenance.origin = 'legacy'; },
};
for (const [name, edit] of Object.entries(corruptEvidence)) test('README R5 insufficient or contradictory source evidence: ' + name, () => {
  const e = evidence(); edit(e); throws(() => build(e, overview('Changed')), 'invalid_base_artifact');
});
test('README R5 missing verified generation is artifact_not_ready; old recorded generator remains eligible locally', () => {
  const e = evidence(); e.row.provenance = null; e.row.generation_id = null;
  throws(() => validateReadmeEditingBase(e), 'artifact_not_ready');
  const old = evidence(); old.row.provenance.generator_version = 'readme:s5a-1';
  old.row.provenance.input_fingerprint = digest(JSON.stringify([ARTIFACT_POLICY,'readme:s5a-1',old.sourceText]));
  validDelta(build(old, overview('Changed')));
});
for (const text of ['[null]', '[{"description":"x"}]', '[{"description":1,"command":null}]', '[{"description":"x","command":false}]']) {
  test('README R5 malformed saved fields are not silently repaired: ' + text, () => throws(() => validateReadmeEditingBase(evidence(text)), 'invalid_base_artifact'));
}

test('README R5 exact numeric distinctions and special names survive mapped reorder and independent validation', () => {
  const result = build(evidence(), setup([1,0,2], [step(),step(),step('Last\nline','')])); validDelta(result);
  const [second,first] = result.candidate.gettingStarted;
  assert.equal(JSON.parse(JSON.stringify(first.extra)).n, JSON.parse(JSON.stringify(second.extra)).n);
  assert.equal(schemaJsonEqual(first.extra.n, second.extra.n), false);
  assert.ok(JSON.stringify(second).includes('9007199254740993'));
  for (const key of ['__proto__','constructor','prototype','hasOwnProperty','toJSON']) assert.ok(Object.hasOwn(first,key));
  assert.equal(Object.getPrototypeOf(first), Object.prototype); assert.equal({}.saved, undefined);
  const tampered = JSON.stringify(result.diff.readme).replace('9007199254740993','9007199254740992');
  throws(() => validateReadmeDeltaText(tampered, result.diff.readme.before));
  const decoded = JSON.parse(JSON.stringify(result.diff.readme));
  assert.ok(schemaJsonEqual(validateReadmeDeltaText(JSON.stringify(result.diff.readme), undefined, decoded), result.diff.readme));
});

function basicHistory() { return build(evidence(), setup([2,null,0], [step('Last changed','command'),step('New',''),step()])); }
const corruptDelta = {
  missingPosition: d => { d.gettingStarted.positions.pop(); }, duplicatePosition: d => { d.gettingStarted.positions.push(d.gettingStarted.positions[0]); },
  positionOrder: d => { d.gettingStarted.positions.reverse(); },
  conflictingPair: d => { d.gettingStarted.positions[0].beforeIndex = 0; }, duplicateChanged: d => { d.gettingStarted.changed.push(d.gettingStarted.changed[0]); },
  missingChanged: d => { d.gettingStarted.changed = []; }, emptyChangedFields: d => { d.gettingStarted.changed[0].changedFields = []; },
  reversedChangedFields: d => { d.gettingStarted.changed[0].changedFields.reverse(); },
  unknownDeltaKey: d => { d.summary = 'Untrusted'; }, unknownNestedKey: d => { d.gettingStarted.other = []; },
  rootFieldOrder: d => { d.changedFields = ['gettingStarted','overview']; },
  bogusBefore: d => { d.gettingStarted.changed[0].before.description = 'Wrong snapshot'; }, bogusAfter: d => { d.gettingStarted.added[0].after.command = 'Wrong'; },
  unexplainedExtra: d => { d.after.gettingStarted[0].extra.keep = false; }, newStepMetadata: d => { d.after.gettingStarted[1].extra = {}; d.gettingStarted.added[0].after.extra = {}; },
  addedMappedConflict: d => { d.gettingStarted.added[0].afterIndex = 0; }, removedMappedConflict: d => { d.gettingStarted.removed[0].beforeIndex = 2; },
  duplicateRemoval: d => { d.gettingStarted.removed.push(d.gettingStarted.removed[0]); }, missingRemoval: d => { d.gettingStarted.removed = []; },
  outOfBounds: d => { d.gettingStarted.positions[0].afterIndex = 100; }, spuriousSourceReview: d => { d.sourceReview = {}; },
};
for (const [name, edit] of Object.entries(corruptDelta)) test('README R5 historical mapping rejects ' + name, () => {
  const delta = cloneSchemaJson(basicHistory().diff.readme); edit(delta); throws(() => validateReadmeDeltaText(JSON.stringify(delta)));
});
test('README R5 historical input requires raw JSON and cannot fabricate canonical changes or mismatched base', () => {
  const change = basicHistory();
  throws(() => validateReadmeDeltaText(change.diff.readme)); throws(() => validateReadmeDeltaText('{'));
  throws(() => validateReadmeDeltaText(JSON.stringify(change.diff.readme), { overview: 'Wrong base', gettingStarted: [] }));
  const diff = cloneSchemaJson(change.diff); diff.hasChanges = false; throws(() => validateReadmeDiffText(system(),JSON.stringify(diff)));
  diff.hasChanges = true; diff.hiddenCanonical = true; throws(() => validateReadmeDiffText(system(),JSON.stringify(diff)));
});
test('README R5 historical object-key order is irrelevant while complete array order is retained', () => {
  const change = basicHistory();
  const reorderKeys = value => {
    if (JSON.isRawJSON(value)) return value;
    if (Array.isArray(value)) return value.map(reorderKeys);
    return value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).reverse().map(([key,item]) => [key,reorderKeys(item)])) : value;
  };
  const reordered = reorderKeys(change.diff.readme);
  assert.ok(schemaJsonEqual(validateReadmeDeltaText(JSON.stringify(reordered), change.diff.readme.before), change.diff.readme));
});

// Deterministic property-style vectors: all permutations of source subsets, with
// insertions and changes. Every constructed delta is revalidated independently.
function arrangements(xs) { return [[], ...xs.flatMap((x,i) => arrangements(xs.filter((_v,j) => i !== j)).map(rest => [x,...rest]))]; }
const vectors = arrangements([0,1,2]);
for (const [index, chosen] of vectors.entries()) test(`README R5 deterministic mapping vector ${index}: ${JSON.stringify(chosen)}`, () => {
  for (const insert of [false,true]) {
    const indices = insert ? [null,...chosen] : chosen;
    const values = indices.map(i => i === null ? step('New') : i === 2 ? step('Last\nline','') : step());
    const original = evidence(), before = JSON.stringify(original);
    try { validDelta(build(original, setup(indices, values))); }
    catch (error) { assert.equal(insert, false); assert.deepEqual(chosen, [0,1,2]); assert.equal(error.code, 'no_changes'); }
    assert.equal(JSON.stringify(original), before);
  }
});

const sourceReview = e => ({ originalSourceRevision: 1, originalSourceFingerprint: e.row.provenance.input_fingerprint,
  originalGeneratorVersion: e.row.provenance.generator_version, reviewedRevision: e.currentRevision,
  reviewedSourceFingerprint: 'a'.repeat(64), reviewedGeneratorVersion: 'readme:hybrid-v1', staleReason: 'source_changed' });
const reaffirm = (e, review = sourceReview(e), ops = [{ op: 'reaffirm_source', path: 'readme' }]) => buildReadmeReaffirmationChange(system(),e,context,ops,review);
test('README R5 pure reaffirmation preserves exact unchanged raw content and represents only source review', () => {
  const e = freeze(evidence()), review = freeze(sourceReview(e)), result = reaffirm(e,review); validDelta(result);
  assert.ok(schemaJsonEqual(result.diff.readme.before, result.diff.readme.after)); assert.ok(schemaJsonEqual(result.candidate,result.diff.readme.before));
  assert.equal(result.diff.readme.sourceReaffirmed, true); assert.deepEqual(result.diff.readme.changedFields, []);
  assert.deepEqual(result.diff.readme.gettingStarted, { added: [], removed: [], changed: [], positions: [] });
  assert.deepEqual(result.diff.readme.sourceReview, review);
  const second = sourceReview(e); second.staleReason = 'generator_changed'; validDelta(reaffirm(e,second));
});
for (const edit of [r => { r.extra = true; }, r => { delete r.staleReason; }, r => { r.originalSourceRevision = 2; },
  r => { r.originalSourceFingerprint = 'b'.repeat(64); }, r => { r.originalGeneratorVersion = 'Different'; },
  r => { r.reviewedRevision++; }, r => { r.reviewedSourceFingerprint = 'invalid'; }, r => { r.reviewedGeneratorVersion = ''; }, r => { r.staleReason = 'fresh'; }]) {
  test('README R5 pure reaffirmation rejects malformed or unbound source review', () => { const e = evidence(), r = sourceReview(e); edit(r); throws(() => reaffirm(e,r)); });
}
for (const ops of [[], [overview('Changed')], [{ op: 'reaffirm_source', path: 'readme', value: {} }],
  [{ op: 'reaffirm_source', path: 'readme' },overview('Changed')]]) test('README R5 reaffirmation cannot carry content operations or payload', () => throws(() => reaffirm(evidence(),undefined,ops)));
for (const edit of [d => { d.after.overview = 'Changed'; }, d => { d.changedFields = ['overview']; },
  d => { d.gettingStarted.positions = [{beforeIndex:0,afterIndex:0}]; }, d => { delete d.sourceReview; },
  d => { d.sourceReaffirmed = false; }, d => { d.sourceReview.extra = true; }]) {
  test('README R5 reaffirmation delta union rejects altered content or mixed semantics', () => { const d = reaffirm(evidence()).diff.readme; edit(d); throws(() => validateReadmeDeltaText(JSON.stringify(d))); });
}
test('README R5 schema shape alone is not mapping validity, source authority or operational certification', () => {
  const badMapping = [setup([99],[step()])]; assert.equal(ReadmeContentOperationsSchema.safeParse(badMapping).success,true);
  throws(() => build(evidence(),...badMapping));
  assert.equal(ReadmeContentOutputSchema.safeParse({operations:[overview('Changed')],diff:{}}).success,false);
  assert.equal(ReadmeReaffirmationOperationsSchema.safeParse([{op:'reaffirm_source',path:'readme'}]).success,true);
  assert.equal(ReadmeDeltaSchema.safeParse(reaffirm(evidence()).diff.readme).success,true);
});
