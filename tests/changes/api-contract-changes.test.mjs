import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiEndpointSchema, GeneratedApiContractSchema } from '../../src/schema/apiContract.ts';
import { computeSystemDiff } from '../../src/services/diff.ts';
import { resolveChangeHandler } from '../../src/services/changes/overview.ts';
import { apiContractCandidate, validateApiContractEditingBase, buildApiContractDelta, validateApiContractDelta,
  validateApiContractDiff, apiContractsSemanticallyEqual } from '../../src/services/changes/apiContract.ts';

// Synthetic canonical entities follow database-changes.test.mjs; endpoints use
// the real B1 artifact-safety fixture/schema shape, with representative saved extras.
const feature = id => ({ id, name: id, description: id, relatedUsers: [], dependsOn: [] });
const entity = id => ({ id, name: id, fields: [{ name: 'id', type: 'uuid' }] });
const system = { meta: { productName: 'Fixture', oneLineSummary: 'Keep' }, product: { summary: 'Keep', concepts: [] },
  users: [], features: [feature('accounts'), feature('posts')], techStack: [], architecture: { nodes: [], edges: [] },
  dataModel: { entities: [entity('user'), entity('post')], relations: [] },
  designSystem: { colors: [], typography: [], spacing: [], components: [] }, developmentPlan: [], extension: 17 };
const field = (name, type = 'string', required = false) => ({ name, type, required });
const endpoint = (id, extra = {}) => ({ id, method: 'GET', path: '/' + id, summary: id,
  featureIds: [], entityIds: [], access: 'public', queryParams: [], bodyFields: [], successStatus: 200, responseFields: [], errors: [], ...extra });
const base = { endpoints: [endpoint('list-users', { path: '/users', featureIds: ['accounts','posts'], entityIds: ['user','post'],
  queryParams: [{ ...field('email'), format: 'email' }, field('limit', 'integer')],
  bodyFields: [{ ...field('name'), legacy: { preserve: [2, 1] } }, field('active', 'boolean')],
  responseFields: [{ ...field('id', 'uuid', true), extension: 17 }, field('email')],
  errors: [{ status: 400, description: 'Bad request', retryable: false }, { status: 404, description: 'Not found' }],
  description: 'Existing read-only prose', tags: ['legacy','users'], pathParams: [{ name: 'legacy', type: 'string' }],
  requestSchema: { type: 'object', required: ['first','second'] }, extension: 17,
}), endpoint('read-post', { path: '/posts/{postId}', featureIds: ['posts'], entityIds: ['post'] })] };
const copy = value => structuredClone(value);
const known = value => ApiEndpointSchema.parse(value);
const up = value => ({ op: 'upsert_item', collection: 'apiContract.endpoints', value });
const remove = key => ({ op: 'remove_item', collection: 'apiContract.endpoints', key });
const propose = (operations, payload = base, canonical = system) => apiContractCandidate(canonical, payload, { operations });
const denied = (work, code = 'change_not_valid') => assert.throws(work, error => error.code === code);
const changed = (mutate, payload = base) => { const result = copy(payload); mutate(result); return result; };

test('S4K B2 additions/removals construct complete server-owned deltas outside MapprSystem', () => {
  const original = copy({ system, base }), added = endpoint('create-post', { method: 'POST', path: '/posts', featureIds: ['posts'], entityIds: ['post'], successStatus: 201 });
  const p = propose([remove('read-post'), up(added)]), d = p.diff.apiContract;
  assert.deepEqual(d.before, base); assert.deepEqual(d.after, p.candidate);
  assert.deepEqual(d.endpoints, { added: [added], removed: [base.endpoints[1]], changed: [] });
  assert.equal(p.summary, 'Updated API contract: 1 endpoint added, 1 endpoint removed.');
  const { apiContract, ...canonical } = p.diff;
  assert.deepEqual(canonical, { ...computeSystemDiff(system, system), hasChanges: true });
  assert.deepEqual({ system, base }, original); assert.equal('apiContract' in system, false);
  assert.equal('apiContract' in computeSystemDiff(system, system), false);
  denied(() => resolveChangeHandler({ activeView: 'api_contract', selectedTarget: null }), 'unsupported_scope');
});

test('S4K B2 summary-only updates preserve full text, stable identity, unknown extras and isolated snapshots', () => {
  const value = { ...known(base.endpoints[0]), summary: '  First line\nSecond line.  ' }, p = propose([up(value)]);
  const d = p.diff.apiContract.endpoints.changed[0];
  assert.deepEqual(d.before, base.endpoints[0]); assert.deepEqual(d.after, { ...base.endpoints[0], summary: value.summary });
  assert.deepEqual(d.changedFields, ['summary']); assert.equal(p.summary, 'Updated API contract: 1 endpoint updated.');
  assert.deepEqual(p.candidate.endpoints[1], base.endpoints[1]);
  p.diff.apiContract.after.endpoints[0].tags.reverse();
  assert.deepEqual(p.candidate.endpoints[0].tags, base.endpoints[0].tags);
  assert.deepEqual(d.after.tags, base.endpoints[0].tags);
});

test('S4K B2 method/path updates retain ID; identity changes require remove/add without guessed extension inheritance', () => {
  const p = propose([up({ ...known(base.endpoints[0]), method: 'PATCH', path: '/Users/{userId}/' })]);
  const d = p.diff.apiContract.endpoints; assert.deepEqual(d.added, []); assert.deepEqual(d.removed, []);
  assert.deepEqual(d.changed[0].changedFields, ['method','path']); assert.equal(d.changed[0].after.id, 'list-users');
  assert.equal(d.changed[0].after.path, '/Users/{userId}/');
  const renamed = propose([remove('list-users'), up({ ...known(base.endpoints[0]), id: 'renamed' })]).diff.apiContract.endpoints;
  assert.equal(renamed.changed.length, 0); assert.deepEqual(renamed.removed, [base.endpoints[0]]);
  assert.equal(renamed.added[0].extension, undefined); assert.equal(renamed.added[0].queryParams[0].format, undefined);
  denied(() => propose([remove('list-users'), up(known(base.endpoints[0]))]));
  denied(() => propose([up(endpoint('new')), up(endpoint('new'))]));
  denied(() => propose([remove('missing')]));
});

test('S4K B2 query/body/response edits preserve nested extensions by field name, not position', () => {
  const value = known(base.endpoints[0]);
  value.queryParams = [field('limit', 'number', true), field('email', 'string', true), field('sort')];
  value.bodyFields = [field('name', 'object', true)]; value.responseFields = [field('id', 'string'), field('newId', 'uuid')];
  const p = propose([up(value)]), d = p.diff.apiContract.endpoints.changed[0];
  assert.deepEqual(d.changedFields, ['queryParams','bodyFields','responseFields']);
  assert.deepEqual(d.after.queryParams.map(item => item.name), ['limit','email','sort']);
  assert.equal(d.after.queryParams[1].format, 'email'); assert.equal(d.after.queryParams[0].format, undefined);
  assert.deepEqual(d.after.bodyFields[0].legacy, { preserve: [2, 1] }); assert.equal(d.after.responseFields[0].extension, 17);
  assert.equal(d.after.responseFields[1].extension, undefined);
  const renamed = propose([up({ ...known(base.endpoints[0]), queryParams: [field('address')] })]);
  assert.equal(renamed.candidate.endpoints[0].queryParams[0].format, undefined);
});

test('S4K B2 reference/access/status/error changes use real identities and preserve existing error extensions by status', () => {
  const value = { ...known(base.endpoints[0]), featureIds: ['posts'], entityIds: ['post'], access: 'authenticated', successStatus: 202,
    errors: [{ status: 400, description: 'Revised bad request' }, { status: 422, description: 'Invalid content' }] };
  const p = propose([up(value)]), d = p.diff.apiContract.endpoints.changed[0];
  assert.deepEqual(d.changedFields, ['featureIds','entityIds','access','successStatus','errors']);
  assert.equal(d.after.errors[0].retryable, false); assert.equal(d.after.errors[1].retryable, undefined);
  assert.deepEqual(d.before.errors, base.endpoints[0].errors); assert.deepEqual(d.after.featureIds, ['posts']);
});

test('S4K B2 empty artifacts, empty references, case-sensitive keys and independent field collections are valid', () => {
  assert.deepEqual(validateApiContractEditingBase(system, { endpoints: [] }), { endpoints: [] });
  const empty = propose(base.endpoints.map(part => remove(part.id))); assert.deepEqual(empty.candidate, { endpoints: [] });
  assert.equal(empty.diff.apiContract.endpoints.removed.length, 2);
  const value = endpoint('__proto__', { queryParams: [field('same')], bodyFields: [field('same')], responseFields: [field('same')] });
  const created = propose([up(value)], { endpoints: [] }); assert.deepEqual(created.candidate.endpoints[0], value);
  assert.deepEqual(propose([up(endpoint('List-users', { path: '/Users' }))]).diff.apiContract.endpoints.added[0].featureIds, []);
  assert.doesNotThrow(() => propose([up(endpoint('trailing', { path: '/users/' })), up(endpoint('post-users', { method: 'POST', path: '/users' }))]));
  assert.doesNotThrow(() => propose([up(endpoint('file', { path: '/files/{name}.{extension}' }))]));
  for (const type of ['string','integer','number','boolean','uuid','datetime','array','object']) {
    assert.doesNotThrow(() => propose([up(endpoint(type, { bodyFields: [field('value', type)] }))], { endpoints: [] }));
  }
  for (const method of ['GET','POST','PUT','PATCH','DELETE']) {
    assert.doesNotThrow(() => propose([up(endpoint('method', { method, successStatus: 299, errors: [{ status: 599, description: 'Failure' }] }))], { endpoints: [] }));
  }
  assert.doesNotThrow(() => propose([up(endpoint('x'.repeat(129), { summary: 'x'.repeat(5000) }))], { endpoints: [] }), 'No new ID/summary ceilings');
});

test('S4K B2 rejects duplicate endpoint/route identities and placeholder-shape collisions across the complete candidate', async t => {
  const cases = [
    ['duplicate endpoint ID', p => p.endpoints.push(copy(p.endpoints[0]))],
    ['duplicate route', p => p.endpoints.push(endpoint('duplicate-route', { path: '/users' }))],
    ['placeholder shape', p => p.endpoints.push(endpoint('shape', { path: '/posts/{other}' }))],
    ['embedded placeholder shape', p => { p.endpoints.push(endpoint('file-a', { path: '/files/{a}.{b}' }), endpoint('file-b', { path: '/files/{c}.{d}' })); }],
  ];
  for (const [name, mutate] of cases) await t.test(name, () => denied(() => buildApiContractDelta(system, base, changed(mutate))));
  denied(() => propose([up(endpoint('duplicate', { path: '/users' }))]));
  // Validate final routes, allowing a substantive route swap without a transient collision.
  assert.doesNotThrow(() => propose([up({ ...known(base.endpoints[0]), path: '/posts/{postId}' }), up({ ...known(base.endpoints[1]), path: '/users' })]));
});

test('S4K B2 rejects unsupported methods and malformed/absolute/colon-placeholder paths', async t => {
  for (const method of ['HEAD','OPTIONS','TRACE','get','INVALID',null]) await t.test('method ' + method,
    () => denied(() => propose([up({ ...known(base.endpoints[0]), method })])));
  for (const path of ['', 'users', 'https://host.test/users', '//host.test/users', '/users?q=1', '/users#id', '/two words',
    '/newline\n', '/control\u0000', '/delete\u007f', '/control\u0085', '/back\\slash', '/{', '/}', '/{}', '/{{id}}', '/{id}/{id}',
    '/{a/b}', '/users/:id', '/broken%ZZ']) await t.test('path ' + JSON.stringify(path),
    () => denied(() => propose([up({ ...known(base.endpoints[0]), path })])));
});

test('S4K B2 rejects invalid fields/statuses/errors/references without coercion, filtering or silent cleanup', async t => {
  const cases = [
    ['blank ID', e => e.id = ' '], ['blank field name', e => e.queryParams = [field(' ')]],
    ['invalid field type', e => e.bodyFields = [field('value', 'date')]], ['required string', e => e.responseFields = [{ ...field('id'), required: 'true' }]],
    ['duplicate query field', e => e.queryParams.push(copy(e.queryParams[0]))],
    ['duplicate body field', e => e.bodyFields.push(copy(e.bodyFields[0]))], ['duplicate response field', e => e.responseFields.push(copy(e.responseFields[0]))],
    ['success below range', e => e.successStatus = 199], ['success above range', e => e.successStatus = 300],
    ['fractional success', e => e.successStatus = 200.5], ['string status', e => e.successStatus = '200'],
    ['error below range', e => e.errors = [{ status: 399, description: 'Wrong' }]], ['error above range', e => e.errors = [{ status: 600, description: 'Wrong' }]],
    ['fractional error', e => e.errors = [{ status: 400.5, description: 'Wrong' }]], ['blank error', e => e.errors = [{ status: 400, description: ' ' }]],
    ['duplicate error', e => e.errors.push(copy(e.errors[0]))], ['duplicate feature', e => e.featureIds.push(e.featureIds[0])],
    ['duplicate entity', e => e.entityIds.push(e.entityIds[0])], ['dangling feature', e => e.featureIds = ['missing']],
    ['dangling entity', e => e.entityIds = ['missing']], ['feature case', e => e.featureIds = ['Accounts']], ['entity label', e => e.entityIds = ['User']],
    ['blank feature', e => e.featureIds = ['']], ['blank entity', e => e.entityIds = [' ']], ['invalid access', e => e.access = 'private'],
  ];
  for (const [name, mutate] of cases) await t.test(name, () => {
    const value = known(base.endpoints[0]); mutate(value); denied(() => propose([up(value)]));
  });
});

test('S4K B2 invalid legacy bases and ambiguous canonical identities fail closed without changing legacy generation schema', async t => {
  for (const [name, mutate] of [
    ['duplicate IDs', p => p.endpoints.push(copy(p.endpoints[0]))], ['colon path', p => p.endpoints[0].path = '/users/:id'],
    ['bad references', p => p.endpoints[0].featureIds = ['missing']], ['duplicate fields', p => p.endpoints[0].queryParams.push(copy(p.endpoints[0].queryParams[0]))],
    ['bad status', p => p.endpoints[0].successStatus = 900], ['missing field', p => delete p.endpoints[0].errors],
  ]) await t.test(name, () => {
    const legacy = changed(mutate), before = copy(legacy);
    denied(() => validateApiContractEditingBase(system, legacy), 'invalid_base_artifact');
    denied(() => propose([remove('list-users')], legacy), 'invalid_base_artifact'); assert.deepEqual(legacy, before);
  });
  for (const collection of ['features','entities']) {
    const ambiguous = copy(system), list = collection === 'features' ? ambiguous.features : ambiguous.dataModel.entities;
    list.push(copy(list[0])); denied(() => propose([up(endpoint('new'))], { endpoints: [] }, ambiguous), 'invalid_base_artifact');
  }
  const broken = copy(system); delete broken.dataModel;
  denied(() => validateApiContractEditingBase(broken, base), 'revision_not_ready');
  const legacy = endpoint('legacy', { path: '/users/:id', successStatus: 900, featureIds: ['missing'], extension: 17 });
  const generated = GeneratedApiContractSchema.parse({ endpoints: [legacy] });
  assert.equal(generated.endpoints[0].path, legacy.path); assert.equal(generated.endpoints[0].successStatus, 900);
  assert.equal(generated.endpoints[0].extension, undefined, 'Legacy generation projection stays separate from editing preservation');
});

test('S4K B2 only declared endpoint fields are editable; raw endpoint/field/error extensions cannot be added, deleted or changed', async t => {
  const value = known(base.endpoints[0]);
  for (const [name, output] of [
    ['root canonical replacement', system], ['artifact replacement', base],
    ['invented summary', { operations: [remove('read-post')], summary: 'AI authored' }],
    ['canonical operation', { operations: [{ op: 'set_field', path: 'features', value: [] }] }],
    ['wrong collection', { operations: [{ ...up(value), collection: 'dataModel.entities' }] }],
    ['endpoint schema extension', { operations: [up({ ...value, requestSchema: {} })] }],
    ['path parameters', { operations: [up({ ...value, pathParams: [] })] }],
    ['field default', { operations: [up({ ...value, queryParams: [{ ...field('id'), default: 'x' }] })] }],
    ['error extension', { operations: [up({ ...value, errors: [{ status: 400, description: 'Bad', retryable: false }] })] }],
    ['invented endpoint rename', { operations: [{ ...remove('read-post'), newId: 'renamed' }] }],
    ['no operations', { operations: [] }],
  ]) await t.test(name, () => denied(() => apiContractCandidate(system, base, output)));
  for (const [name, mutate] of [
    ['endpoint add', e => e.securitySchemes = {}], ['endpoint remove', e => delete e.tags], ['endpoint change', e => e.extension = 18],
    ['field remove', e => delete e.queryParams[0].format], ['field change', e => e.queryParams[0].format = 'uuid'],
    ['error remove', e => delete e.errors[0].retryable], ['error change', e => e.errors[0].retryable = true],
    ['raw array order', e => e.tags.reverse()], ['nested raw array order', e => e.requestSchema.required.reverse()],
  ]) await t.test(name, () => denied(() => buildApiContractDelta(system, base, changed(p => { p.endpoints[0].summary = 'Edited'; mutate(p.endpoints[0]); }))));
  denied(() => buildApiContractDelta(system, base, { ...base, features: [] }));
  const added = { endpoints: [endpoint('new', { examples: [] })] };
  denied(() => buildApiContractDelta(system, { endpoints: [] }, added));
});

test('S4K B2 semantic comparison ignores only agreed collection orders; no-op and reorder-only proposals are rejected', () => {
  const reordered = copy(base); reordered.endpoints.reverse(); const e = reordered.endpoints.find(e => e.id === 'list-users');
  for (const key of ['queryParams','bodyFields','responseFields','errors','featureIds','entityIds']) e[key].reverse();
  assert.equal(apiContractsSemanticallyEqual(system, base, reordered), true);
  denied(() => buildApiContractDelta(system, base, reordered), 'no_changes');
  denied(() => propose([up(known(e))]), 'no_changes'); denied(() => propose([up(known(base.endpoints[0]))]), 'no_changes');
  const p = propose([up({ ...known(e), summary: 'Substantive edit with reordered collections' })]);
  assert.deepEqual(p.diff.apiContract.endpoints.changed[0].changedFields, ['summary']);
  assert.deepEqual(p.candidate.endpoints[0].queryParams.map(f => f.name), ['limit','email']);
  assert.deepEqual(p.candidate.endpoints[0].tags, base.endpoints[0].tags);
  assert.equal(apiContractsSemanticallyEqual(system, base, changed(p => p.endpoints[0].tags.reverse())), false);
  const duplicate = changed(p => p.endpoints.push(copy(p.endpoints[0])));
  denied(() => apiContractsSemanticallyEqual(system, base, duplicate));
});

test('S4K B2 accepts semantically reordered complete deltas and reconstructs the after payload without losing extras', () => {
  const p = propose([remove('read-post'), up({ ...known(base.endpoints[0]), summary: 'Revised' }), up(endpoint('added'))]);
  const claimed = copy(p.diff.apiContract);
  claimed.before.endpoints.reverse(); claimed.after.endpoints.reverse();
  for (const e of [claimed.before.endpoints.find(e => e.id === 'list-users'), claimed.after.endpoints.find(e => e.id === 'list-users'),
    claimed.endpoints.changed[0].before, claimed.endpoints.changed[0].after]) {
    for (const key of ['queryParams','bodyFields','responseFields','errors','featureIds','entityIds']) e[key].reverse();
  }
  const validated = validateApiContractDelta(system, base, claimed);
  assert.deepEqual(validated.before, base);
  assert.deepEqual(validated.after, claimed.after, 'Comparison must not reorder the supplied authoritative after payload');
  assert.equal(apiContractsSemanticallyEqual(system, validated.after, p.candidate), true);
  assert.deepEqual(validated.endpoints.changed[0].changedFields, ['summary']);
  assert.deepEqual(validateApiContractDiff(system, base, p.diff), p.diff);
  const restored = new Map(p.diff.apiContract.before.endpoints.map(e => [e.id, e]));
  for (const e of p.diff.apiContract.endpoints.removed) restored.delete(e.id);
  for (const e of p.diff.apiContract.endpoints.added) restored.set(e.id, e);
  for (const e of p.diff.apiContract.endpoints.changed) restored.set(e.after.id, e.after);
  assert.equal(apiContractsSemanticallyEqual(system, { endpoints: [...restored.values()] }, p.candidate), true);
});

test('S4K B2 rejects tampered, incomplete, hidden, duplicate or inconsistent deltas and foreign canonical effects', async t => {
  const p = propose([up({ ...known(base.endpoints[0]), summary: 'Edited' }), remove('read-post'), up(endpoint('added'))]);
  for (const [name, mutate] of [
    ['wrong before snapshot', d => d.before.endpoints[0].summary = 'False before'],
    ['wrong after snapshot', d => d.after.endpoints[0].summary = 'Hidden after'],
    ['missing before collection', d => delete d.before], ['missing after endpoint', d => d.after.endpoints.pop()],
    ['omitted removed', d => d.endpoints.removed = []], ['omitted added', d => d.endpoints.added = []], ['omitted changed', d => d.endpoints.changed = []],
    ['duplicate added', d => d.endpoints.added.push(copy(d.endpoints.added[0]))], ['duplicate removed', d => d.endpoints.removed.push(copy(d.endpoints.removed[0]))],
    ['duplicate changed', d => d.endpoints.changed.push(copy(d.endpoints.changed[0]))],
    ['duplicate changedFields', d => d.endpoints.changed[0].changedFields.push('summary')],
    ['false changedFields', d => d.endpoints.changed[0].changedFields = ['path']], ['unknown changedFields', d => d.endpoints.changed[0].changedFields = ['tags']],
    ['changed identity', d => d.endpoints.changed[0].after.id = 'wrong'], ['changed before', d => d.endpoints.changed[0].before.summary = 'Wrong'],
    ['lost endpoint extra', d => delete d.endpoints.changed[0].after.extension], ['lost field extra', d => delete d.endpoints.changed[0].after.queryParams[0].format],
    ['lost error extra', d => delete d.endpoints.changed[0].after.errors[0].retryable], ['raw order changed', d => d.endpoints.changed[0].after.tags.reverse()],
    ['extra delta field', d => d.summary = 'AI claim'], ['extra snapshot field', d => d.after.dataModel = {}],
  ]) await t.test(name, () => { const d = copy(p.diff.apiContract); mutate(d); denied(() => validateApiContractDelta(system, base, d)); });
  for (const mutate of [d => d.features.added.push(copy(system.features[0])), d => d.hasChanges = false,
    d => delete d.architecture, d => d.data = copy(system)]) {
    const d = copy(p.diff); mutate(d); denied(() => validateApiContractDiff(system, base, d));
  }
  const noChanges = { before: base, after: base, endpoints: { added: [], removed: [], changed: [] } };
  denied(() => validateApiContractDelta(system, base, noChanges));
});

test('S4K B2 preserves special raw JSON keys and object values without treating arbitrary extra arrays as sets', () => {
  const payload = copy(base), extra = JSON.parse('{"__proto__":{"preserved":[2,1]},"constructor":{"value":17}}');
  payload.endpoints[0].requestSchema = { ...payload.endpoints[0].requestSchema, ...extra };
  const p = propose([up({ ...known(payload.endpoints[0]), summary: 'Revised' })], payload);
  assert.deepEqual(p.candidate.endpoints[0].requestSchema, payload.endpoints[0].requestSchema);
  assert.equal(Object.hasOwn(p.candidate.endpoints[0].requestSchema, '__proto__'), true);
  assert.deepEqual(validateApiContractDelta(system, payload, p.diff.apiContract), p.diff.apiContract);
  assert.equal(apiContractsSemanticallyEqual(system, payload, copy(payload)), true);
});
