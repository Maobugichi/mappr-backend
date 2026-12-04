import assert from 'node:assert/strict';
import { createHmac, createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { after, afterEach, before, test, mock } from 'node:test';

process.env.DATABASE_URL = 'mock-only-never-connect';
process.env.COOKIE_SECRET = 'adr-history-offline-synthetic-secret';
process.env.FRONTEND_ORIGIN = 'https://frontend.mappr.test';
process.env.NODE_ENV = 'test'; process.env.MAPPR_REVISION_WRITES_ENABLED = 'true';
for (const key of ['GEMINI_API_KEY','GROQ_API_KEY','MAPPR_CHANGES_ENABLED','MAPPR_DAILY_ADMISSION_ENABLED']) delete process.env[key];
const mapId = '11111111-1111-4111-8111-111111111111', otherMap = '11111111-1111-4111-8111-111111111112';
const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const gid = n => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;
const copy = value => structuredClone(value), sha = text => createHash('sha256').update(text).digest('hex');
const system = { meta: { productName: 'Synthetic ADR fixture', oneLineSummary: '' }, product: { summary: '', concepts: [] },
  users: [], features: [], techStack: [{ category: 'Database', choice: 'PostgreSQL', rationale: 'Recorded rationale.' }],
  architecture: { nodes: [], edges: [] }, dataModel: { entities: [], relations: [] },
  designSystem: { colors: [], typography: [], spacing: [], components: [] }, developmentPlan: [] };
const input = data => JSON.stringify({ techStack: data.techStack, architecture: data.architecture });
const policy = 's5a-provenance-v1', version = 'adrs:derived-d1-v1';
const fingerprint = (text, marker = version, rule = policy) => sha(JSON.stringify([rule, marker, text]));
const adr = { subjectType: 'tech_stack', subjectId: 'Removed historical category', title: '',
  context: '  Original\nUnicode: café 🧭\t\\\"  ', decision: 'Original decision\n**Status: Accepted**',
  alternatives: [{ option: '', reasonRejected: 'Stored historical claim, unverified.', private: 'PRIVATE_ALTERNATIVE' }],
  consequences: ['', 'Original implication'], status: 'accepted', prompt: 'PRIVATE_PROMPT', numeric: 9007199254740992 };
const time = n => `2026-11-27T10:00:00.${String(n).padStart(6, '0')}Z`;
let db, forbiddenCalls = 0;
class ReadDatabase {
  constructor() {
    this.map = { id: mapId, anon_id: owner, data: copy(system), current_revision: 1 };
    this.history = [{ version: 1, data: copy(system) }]; this.generations = []; this.projections = [];
    this.queries = []; this.clients = new Set(); this.fail = null; this.hook = null; this.incoherent = false;
  }
  state() { return copy({ map: this.map, history: this.history, generations: this.generations, projections: this.projections }); }
  change(choice) { const data = copy(this.map.data); if (choice) data.techStack[0].choice = choice;
    this.map.data = data; this.map.current_revision++; this.history.push({ version: this.map.current_revision, data }); }
  seed(n = 1, options = {}) {
    const source = this.history.find(row => row.version === (options.sourceRevision ?? this.map.current_revision));
    const key = sha(input(source?.data ?? this.map.data));
    const payload = { id: `33333333-3333-4333-8333-${key.slice(0, 12)}`, map_id: options.mapId ?? mapId, tech_arch_hash: key,
      adrs: options.adrs ?? [copy(adr)], created_at: '2026-11-26T08:55:00.123Z',
      updated_at: '2026-11-27T11:00:00.123456+01:00', private: 'PRIVATE_ROW' };
    const legacy = options.legacy === true;
    const row = { id: gid(n), map_id: options.mapId ?? mapId, artifact_type: options.kind ?? 'adrs', storage_key: key,
      origin: legacy ? 'legacy' : 'generated', source_revision: legacy ? null : source.version,
      input_fingerprint: legacy ? null : fingerprint(input(source.data), options.version ?? version, options.policy ?? policy),
      generator_version: legacy ? null : options.version ?? version, dependency_policy: legacy ? null : options.policy ?? policy,
      payload_text: JSON.stringify(payload), payload_fingerprint: sha(JSON.stringify(payload)), recorded_at: options.at ?? time(n) };
    this.generations.push(row);
    if (options.project !== false && row.map_id === mapId && row.artifact_type === 'adrs') {
      this.projections = this.projections.filter(value => value.tech_arch_hash !== key);
      this.projections.push({ ...copy(payload), generation_id: row.id });
    }
    return row;
  }
  async connect() {
    const tx = { snapshot: null }; this.clients.add(tx);
    return { query: (sql, args = []) => this.query(sql, args, tx), release: () => this.clients.delete(tx) };
  }
  async query(text, args = [], tx) {
    const sql = text.replace(/\s+/g, ' ').trim(); this.queries.push({ sql, args: copy(args) });
    if (this.hook) await this.hook(sql);
    if (this.fail && (this.fail.at === undefined || sql.includes(this.fail.at))) throw Object.assign(new Error('PRIVATE_SQL_FAILURE'), this.fail.error);
    const result = rows => ({ rows: copy(rows), rowCount: rows.length });
    if (sql === 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY') { tx.snapshot = this.state(); return result([]); }
    if (sql.startsWith('SET LOCAL ') || sql === 'ROLLBACK') return result([]);
    assert.ok(!/\b(INSERT|UPDATE|DELETE|COMMIT|FOR UPDATE)\b/.test(sql), 'History must not write or lock publications');
    const state = tx?.snapshot ?? this;
    if (sql.startsWith('/* adr-history:owner */')) return result(state.map && state.map.id === args[0] && state.map.anon_id === args[1] ? [{ id: mapId }] : []);
    if (sql.startsWith('SELECT m.id, m.anon_id')) return result(state.map?.id === args[0] ? [{ ...state.map,
      minimum_revision: 1, maximum_revision: state.map.current_revision, snapshot_count: state.history.length, snapshot_matches: !this.incoherent }] : []);
    if (sql.startsWith('/* artifacts:inputs:adrs */') || sql.startsWith('/* adr-history:inputs */')) return result([{ input_text: input(state.map.data) }]);
    if (sql.startsWith('/* artifacts:rows:adrs */')) return result(state.projections.map(row => {
      const { generation_id, ...record } = row, g = state.generations.find(value => value.id === generation_id && value.map_id === args[0] && value.artifact_type === args[1]);
      return { record, payload_text: JSON.stringify(record), generation_id,
        provenance: g ? { ...g, published_at: g.recorded_at } : null };
    }).sort((a, b) => (b.provenance?.published_at ?? b.record.updated_at).localeCompare(a.provenance?.published_at ?? a.record.updated_at)));
    if (sql.startsWith('/* adr-history:')) {
      assert.ok(sql.includes("g.map_id=$1 AND g.artifact_type='adrs'"), 'Archive lookup must be scoped in SQL');
      let rows = state.generations.filter(row => row.map_id === args[0] && row.artifact_type === 'adrs');
      if (sql.includes('adr-history:boundary')) return result(rows.filter(row => row.id === args[1]).map(row => ({ id: row.id, recorded_at: row.recorded_at })));
      if (sql.includes('adr-history:detail')) rows = rows.filter(row => row.id === args[1]);
      else {
        assert.ok(sql.includes('(g.published_at,g.id)<($2::timestamptz,$3::uuid)'));
        assert.ok(sql.includes('ORDER BY g.published_at DESC,g.id DESC LIMIT $4'));
        rows = rows.filter(row => args[1] === null || row.recorded_at < args[1] || (row.recorded_at === args[1] && row.id < args[2]));
        rows.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at) || b.id.localeCompare(a.id)); rows = rows.slice(0, args[3]);
      }
      assert.ok(sql.includes('g.payload::text AS payload_text')); assert.ok(sql.includes("AT TIME ZONE 'UTC'"));
      assert.ok(sql.includes('SS.US')); assert.ok(sql.includes('v.map_id=g.map_id AND v.version=g.source_revision'));
      return result(rows.map(row => { const source = state.history.find(value => value.version === row.source_revision);
        return { ...row, bound_revision: source?.version ?? null, source_input_text: source ? input(source.data) : null }; }));
    }
    throw new Error('Unexpected SQL in isolated ADR history fixture');
  }
}
db = new ReadDatabase();
mock.module('pg', { namedExports: { Pool: class { constructor() { throw new Error('Native PostgreSQL forbidden'); } } } });
mock.module(new URL('../../src/db/pool.ts', import.meta.url).href, { namedExports: { pool: { connect: () => db.connect(), query: (...args) => db.query(...args) } } });
mock.module(new URL('../../src/services/aiClient.ts', import.meta.url).href, { namedExports: {
  AIGenerationError: class extends Error {}, generateStructured: async () => { forbiddenCalls++; assert.fail('AI forbidden in history'); } } });
const { createApp } = await import('../../src/app.ts');
const { validAdrHistoryTimestamp } = await import('../../src/services/adrHistory.ts');
let server, base;
before(async () => { server = createApp().listen(0, '127.0.0.1'); await once(server, 'listening'); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
afterEach(() => {
  assert.equal(forbiddenCalls, 0); assert.equal(db.clients.size, 0);
  assert.equal(db.queries.some(({ sql }) => /\b(INSERT|UPDATE|DELETE|COMMIT|FOR UPDATE)\b/.test(sql)), false);
});
const reset = () => { db = new ReadDatabase(); };
const path = suffix => `/maps/${mapId}/adrs/generations${suffix ?? ''}`;
const fixturePath = new URL('../fixtures/adr-history-contract-v1.json', import.meta.url);
const captures = [];
async function request(url = path(), options = {}) {
  const method = options.method ?? 'GET', actor = options.actor === undefined ? owner : options.actor;
  const headers = { Accept: 'application/json', Origin: process.env.FRONTEND_ORIGIN };
  if (actor) headers.Cookie = `mappr_anon=${actor}.${options.badCookie ? 'invalid' : createHmac('sha256', process.env.COOKIE_SECRET).update(actor).digest('hex')}`;
  const response = await fetch(base + url, { method, headers }), text = await response.text();
  const names = ['content-type','cache-control','vary','x-mappr-current-revision','x-mappr-artifact-generation','access-control-allow-origin','access-control-allow-credentials'];
  const relevant = Object.fromEntries(names.filter(name => response.headers.has(name)).map(name => [name, response.headers.get(name)]));
  assert.equal(relevant['cache-control'], 'no-store'); assert.match(relevant.vary, /Cookie/);
  assert.equal(db.clients.size, 0);
  const result = { status: response.status, headers: relevant, body: text ? JSON.parse(text) : null, rawResponseText: text };
  if (response.status === 200) {
    assert.match(relevant['content-type'], /application\/json/);
    if (method !== 'HEAD') {
      assert.equal(relevant['x-mappr-current-revision'], String(result.body.currentRevision));
      assert.equal(result.body.inspectionOnly, true); assert.equal(result.body.readMode, 'history');
      if (result.body.generation) assert.equal(relevant['x-mappr-artifact-generation'], result.body.generation.generationId);
      else assert.equal(relevant['x-mappr-artifact-generation'], undefined);
    }
  } else assert.equal(relevant['x-mappr-current-revision'], undefined);
  if (options.capture) captures.push({ id: options.capture, evidence: 'actual_offline_http_capture_mocked_sql_no_native_database',
    request: { method, path: url, headers: { Accept: headers.Accept, Origin: headers.Origin }, session: !actor ? 'missing' : options.badCookie ? 'invalid' : actor === owner ? 'established_owner' : 'other_owner' },
    sequence: options.sequence ?? 'Reset isolated synthetic map and seed scenario; independent of other captures.', ...result });
  return result;
}
const cursor = values => Buffer.from(JSON.stringify({ v: 1, mapId, at: time(1), generationId: gid(1), ...values })).toString('base64url');
function mutatePayload(row, edit) { const payload = JSON.parse(row.payload_text); edit(payload); row.payload_text = JSON.stringify(payload); row.payload_fingerprint = sha(row.payload_text); }

test('ADR D3B actual list/detail/HEAD capture preserves exact projection, timestamps and source binding', async () => {
  reset(); const row = db.seed(); const beforeState = db.state();
  const list = await request(path(), { capture: 'list-generated' }); assert.equal(list.status, 200);
  assert.equal(list.body.generations[0].recordedAt, time(1)); assert.equal(list.body.generations[0].publishedAt, time(1));
  const detail = await request(path('/' + gid(1)), { capture: 'detail-generated' }); assert.equal(detail.status, 200);
  assert.equal(detail.body.generation.document.createdAt, '2026-11-26T08:55:00.123Z');
  assert.equal(detail.body.generation.document.updatedAt, '2026-11-27T11:00:00.123456+01:00');
  const original = JSON.parse(row.payload_text).adrs[0], result = detail.body.generation.document.adrs[0];
  for (const key of ['subjectType','subjectId','title','context','decision','consequences']) assert.deepEqual(result[key], original[key]);
  assert.deepEqual(result.alternatives, [{ option: '', reasonRejected: original.alternatives[0].reasonRejected }]);
  for (const response of [list,detail]) assert.doesNotMatch(response.rawResponseText, /PRIVATE_|"status":"accepted"|numeric|payload_fingerprint|dependency_policy/);
  const listHead = await request(path(), { method: 'HEAD', capture: 'head-list' }); assert.equal(listHead.status, 200); assert.equal(listHead.rawResponseText, '');
  const detailHead = await request(path('/' + gid(1)), { method: 'HEAD', capture: 'head-detail' }); assert.equal(detailHead.status, 200); assert.equal(detailHead.rawResponseText, '');
  assert.deepEqual(listHead.headers, list.headers); assert.deepEqual(detailHead.headers, detail.headers);
  assert.deepEqual(db.state(), beforeState); assert.ok(db.queries[0].sql.startsWith('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'));
  assert.ok(db.queries.findIndex(value => value.sql.includes('adr-history:owner')) < db.queries.findIndex(value => value.sql.startsWith('SELECT m.id, m.anon_id')));
});

for (const scenario of ['missing-session','invalid-session','other-owner','missing-map','bad-map-id','cross-map','cross-kind','bad-generation-id']) test(`ADR D3B concealed access ${scenario}`, async () => {
  reset(); db.seed(); let url = path(), options = {}, expected = 404;
  if (scenario === 'missing-session') { options.actor = null; expected = 401; }
  if (scenario === 'invalid-session') { options.badCookie = true; expected = 401; }
  if (scenario === 'other-owner') options.actor = other;
  if (scenario === 'missing-map') url = url.replace(mapId, otherMap);
  if (scenario === 'bad-map-id') url = url.replace(mapId, 'invalid');
  if (scenario === 'cross-map' || scenario === 'cross-kind') { db.seed(2, { mapId: scenario === 'cross-map' ? otherMap : mapId, kind: scenario === 'cross-kind' ? 'api_contract' : 'adrs', project: false }); url += '/' + gid(2); }
  if (scenario === 'bad-generation-id') url += '/invalid';
  const response = await request(url, { ...options, capture: scenario }); assert.equal(response.status, expected);
  assert.deepEqual(response.body, { error: expected === 401 ? 'session_required' : 'not_found' });
  if (scenario.includes('session') || scenario.startsWith('bad-')) assert.equal(db.queries.length, 0);
  if (scenario === 'other-owner' || scenario === 'missing-map') assert.equal(db.queries.some(q => q.sql.startsWith('SELECT m.id') || q.sql.includes('adr-history:list')), false);
  const head = await request(url, { ...options, method: 'HEAD' }); assert.equal(head.status, expected); assert.equal(head.rawResponseText, '');
});

for (const kind of ['legacy','old-version','empty','unarchived-legacy','no-history']) test(`ADR D3B ${kind} capture is truthful and read-only`, async () => {
  reset(); if (kind === 'unarchived-legacy') db.projections.push({ ...JSON.parse(db.seed().payload_text), generation_id: null });
  if (kind === 'unarchived-legacy') { db.generations = []; db.projections = db.projections.filter(row => row.generation_id === null); }
  else if (kind !== 'no-history') db.seed(1, { legacy: kind === 'legacy', version: kind === 'old-version' ? 'adrs:s5a-1' : version, adrs: kind === 'empty' ? [] : undefined });
  const beforeState = db.state(), result = await request(path(), { capture: 'list-' + kind }); assert.equal(result.status, 200);
  if (['no-history','unarchived-legacy'].includes(kind)) { assert.deepEqual(result.body.generations, []); assert.equal(result.body.selectedGenerationId, null); }
  else {
    const item = result.body.generations[0];
    assert.deepEqual(item.freshness, kind === 'legacy' ? { status: 'stale', reason: 'provenance_unknown' }
      : kind === 'old-version' ? { status: 'stale', reason: 'generator_changed' } : { status: 'fresh', reason: 'inputs_unchanged' });
    if (kind === 'legacy') for (const key of ['publishedAt','sourceRevision','sourceFingerprint','generatorVersion']) assert.equal(item[key], null);
    assert.equal((await request(path('/' + gid(1)), { capture: 'detail-' + kind })).status, 200);
  }
  assert.deepEqual(db.state(), beforeState);
});

test('ADR D3B A-B-A selection, older source, stale selected and same-hash replacement stay independent of history order', async () => {
  reset(); db.seed(1); db.change('MongoDB'); db.seed(2); db.change('PostgreSQL');
  let list = await request(path(), { capture: 'reversion-list' }); assert.equal(list.status, 200);
  assert.equal(list.body.selectedGenerationId, gid(1)); assert.equal(list.body.generations[0].generationId, gid(2));
  assert.equal(list.body.generations[1].isSelected, true); assert.equal(list.body.generations[1].sourceRevision, 1);
  const old = await request(path('/' + gid(1))); db.seed(3);
  const replaced = await request(path('/' + gid(1)), { capture: 'same-hash-retained-detail' });
  assert.deepEqual(replaced.body.generation.document, old.body.generation.document); assert.equal(replaced.body.generation.isSelected, false);
  assert.deepEqual(replaced.body.generation.freshness, { status: 'fresh', reason: 'inputs_unchanged' });
  db.change('Redis'); list = await request(path(), { capture: 'selected-stale-list' });
  assert.equal(list.body.generations[0].isSelected, true); assert.equal(list.body.generations[0].freshness.status, 'stale');
});

test('ADR D3B exact microseconds and UUID keyset order are emitted by real handlers over controlled SQL fixtures', async () => {
  reset(); db.seed(1, { at: time(123001) }); db.seed(2, { at: time(123999) }); db.seed(3, { at: time(123999) });
  const first = await request(path('?limit=1'), { capture: 'microsecond-page-1' }); assert.equal(first.status, 200);
  assert.equal(first.body.generations[0].generationId, gid(3)); const token = first.body.pagination.nextCursor;
  assert.deepEqual(JSON.parse(Buffer.from(token, 'base64url')), { v: 1, mapId, at: time(123999), generationId: gid(3) });
  const second = await request(path('?limit=1&cursor=' + token), { capture: 'microsecond-page-2' });
  assert.equal(second.body.generations[0].generationId, gid(2));
  const third = await request(path('?limit=1&cursor=' + second.body.pagination.nextCursor), { capture: 'microsecond-page-3' });
  assert.equal(third.body.generations[0].generationId, gid(1)); assert.equal(third.body.generations[0].recordedAt, time(123001)); assert.equal(third.body.pagination.nextCursor, null);
  db.seed(4); const next = await request(path('?limit=1'));
  const removed = JSON.parse(Buffer.from(next.body.pagination.nextCursor, 'base64url')).generationId;
  db.generations = db.generations.filter(row => row.id !== removed);
  assert.equal((await request(path('?cursor=' + next.body.pagination.nextCursor), { capture: 'deleted-boundary' })).status, 400);
});

for (const value of ['0','01','51','+1',' 1','1.0','','1e1','-1']) test(`ADR D3B rejects limit ${JSON.stringify(value)}`, async () => {
  reset(); assert.deepEqual((await request(path('?limit=' + encodeURIComponent(value)))).body, { error: 'invalid_request' });
});
for (const suffix of ['?limit=1&limit=2','?limit[x]=1','?cursor=','?cursor[]=x','?unknown=1','/' + gid(1) + '?limit=1']) test(`ADR D3B rejects query ${suffix}`, async () => {
  reset(); assert.equal((await request(path(suffix))).status, 400);
});
for (const label of ['bad-base64','padding','whitespace-json','duplicate-key','wrong-version','wrong-map','uppercase','rounded-time','invalid-calendar','unknown-key','bad-utf8','missing-boundary','mismatched-time']) test(`ADR D3B rejects cursor ${label}`, async () => {
  reset(); db.seed(); let token = cursor({});
  const raw = text => Buffer.from(text).toString('base64url');
  if (label === 'bad-base64') token = '%!';
  if (label === 'padding') token += '=';
  if (label === 'whitespace-json') token = raw(' ' + Buffer.from(token, 'base64url').toString());
  if (label === 'duplicate-key') token = raw(Buffer.from(token, 'base64url').toString().replace('"v":1', '"v":1,"v":1'));
  if (label === 'wrong-version') token = cursor({ v: 2 });
  if (label === 'wrong-map') token = cursor({ mapId: otherMap });
  if (label === 'uppercase') token = cursor({ mapId: 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA' });
  if (label === 'rounded-time') token = cursor({ at: '2026-11-27T10:00:00.123Z' });
  if (label === 'invalid-calendar') token = cursor({ at: '2026-02-29T10:00:00.000001Z' });
  if (label === 'unknown-key') token = cursor({ secret: 'PRIVATE_CURSOR' });
  if (label === 'bad-utf8') token = Buffer.from([255]).toString('base64url');
  if (label === 'missing-boundary') token = cursor({ generationId: gid(999) });
  if (label === 'mismatched-time') token = cursor({ at: time(2) });
  const result = await request(path('?cursor=' + encodeURIComponent(token)), { capture: label === 'wrong-map' ? 'invalid-cursor' : undefined });
  assert.equal(result.status, 400); assert.deepEqual(result.body, { error: 'invalid_request' });
});

for (const issue of ['fingerprint','payload-map','storage-key','origin','future-source','source-binding','source-fingerprint','legacy-source','missing-date','bad-date','rounded-recording','unknown-subject-type','missing-declared-string','bad-alternative']) test(`ADR D3B archive ${issue} fails safely`, async () => {
  reset(); const row = db.seed(1, { project: false });
  if (issue === 'fingerprint') row.payload_fingerprint = '0'.repeat(64);
  if (issue === 'payload-map') mutatePayload(row, payload => { payload.map_id = otherMap; });
  if (issue === 'storage-key') row.storage_key = 'd'.repeat(64);
  if (issue === 'origin') row.origin = 'review_edit';
  if (issue === 'future-source') row.source_revision = 2;
  if (issue === 'source-binding') db.history = [];
  if (issue === 'source-fingerprint') row.input_fingerprint = 'd'.repeat(64);
  if (issue === 'legacy-source') row.origin = 'legacy';
  if (issue === 'missing-date') mutatePayload(row, payload => { delete payload.created_at; });
  if (issue === 'bad-date') mutatePayload(row, payload => { payload.updated_at = '2026-02-29T10:00:00Z'; });
  if (issue === 'rounded-recording') row.recorded_at = '2026-11-27T10:00:00.123Z';
  if (issue === 'unknown-subject-type') mutatePayload(row, payload => { payload.adrs[0].subjectType = 'database'; });
  if (issue === 'missing-declared-string') mutatePayload(row, payload => { delete payload.adrs[0].context; });
  if (issue === 'bad-alternative') mutatePayload(row, payload => { payload.adrs[0].alternatives[0].option = 17; });
  const beforeState = db.state();
  const result = await request(path('/' + gid(1)), { capture: issue === 'fingerprint' ? 'corrupt-detail' : undefined });
  assert.equal(result.status, issue === 'source-binding' ? 503 : 500); assert.deepEqual(result.body, { error: issue === 'source-binding' ? 'revision_not_ready' : 'internal_error' });
  assert.deepEqual(db.state(), beforeState);
});

for (const code of ['42703','42P01','55P03','57014','unexpected']) test(`ADR D3B SQL ${code} stays sanitized`, async () => {
  reset(); db.fail = { at: 'adr-history:list', error: { code } }; const response = await request(path(), { capture: code === '42703' ? 'safety-unavailable' : code === 'unexpected' ? 'unexpected-failure' : undefined });
  assert.equal(response.status, code === 'unexpected' ? 500 : 503); assert.deepEqual(response.body, { error: code === 'unexpected' ? 'internal_error' : 'artifact_safety_not_ready' });
  assert.doesNotMatch(response.rawResponseText, /PRIVATE_|SQL|stack/);
});

test('ADR D3B owner/readiness/query precedence and reauthorization apply to every page', async () => {
  reset(); db.incoherent = true;
  assert.equal((await request(path('?limit=0'), { actor: other })).status, 404);
  assert.equal((await request(path('?limit=0'), { capture: 'revision-unavailable' })).status, 503);
  reset(); db.seed(); const page = await request(); db.map.anon_id = other;
  assert.equal((await request(path('?cursor=' + cursor({})))).status, 404); assert.equal(page.status, 200);
});

test('ADR D3B read-only snapshot remains coherent while independently committed inputs change', async () => {
  reset(); db.seed(); let changed = false;
  db.hook = async sql => { if (!changed && sql.includes('adr-history:owner')) { changed = true; db.change('MongoDB'); } };
  const first = await request(); assert.equal(first.body.currentRevision, 1); assert.equal(first.body.generations[0].freshness.status, 'fresh');
  db.hook = null; const second = await request(); assert.equal(second.body.currentRevision, 2); assert.equal(second.body.generations[0].freshness.status, 'stale');
});

for (const value of ['0000-01-01T00:00:00.000001Z','2026-02-29T00:00:00.000001Z','1900-02-29T00:00:00.000001Z','2026-11-27T24:00:00.000001Z','2026-11-27T00:00:60.000001Z','2026-11-27T00:00:00.123Z','2026-11-27T00:00:00.123456+00:00']) test(`ADR D3B metadata timestamp rejects ${value}`, () => assert.equal(validAdrHistoryTimestamp(value, true), false));
for (const value of ['2000-02-29T00:00:00.000001Z','2026-11-27T00:00:00.123456Z']) test(`ADR D3B metadata timestamp accepts ${value}`, () => assert.equal(validAdrHistoryTimestamp(value, true), true));
for (const zone of ['Z','+01','-0130','+01:30','-013015','+01:30:15']) test(`ADR D3B retained date accepts ${zone} without reformatting`, async () => {
  reset(); const row = db.seed(1, { project: false }); const value = '2026-11-27 10:00:00.123456789' + zone;
  mutatePayload(row, payload => { payload.created_at = value; }); const result = await request(path('/' + gid(1)));
  assert.equal(result.status, 200); assert.equal(result.body.generation.document.createdAt, value);
});

test('ADR D3B page limits and unknown numeric extensions preserve supported data without claiming raw archive fidelity', async () => {
  reset(); for (let n = 1; n <= 52; n++) db.seed(n, { project: false, adrs: [] });
  assert.equal((await request()).body.generations.length, 20); const max = await request(path('?limit=50')); assert.equal(max.body.generations.length, 50); assert.ok(max.body.pagination.nextCursor);
  const row = db.generations[0]; row.payload_text = row.payload_text.replace('"private":"PRIVATE_ROW"', '"private":"PRIVATE_ROW","numeric":[9007199254740992,9007199254740993,1.234567890123456789]'); row.payload_fingerprint = sha(row.payload_text);
  const result = await request(path('/' + row.id)); assert.equal(result.status, 200); assert.doesNotMatch(result.rawResponseText, /900719|numeric|PRIVATE_/);
  assert.ok(row.payload_text.includes('9007199254740993'));
});

test('ADR D3B original generator policy takes freshness precedence over current input drift', async () => {
  reset(); db.seed(1, { policy: 'historical-policy', project: false }); db.change('MongoDB');
  const result = await request(path('/' + gid(1)), { capture: 'old-policy-detail' });
  assert.equal(result.status, 200); assert.deepEqual(result.body.generation.freshness, { status: 'stale', reason: 'generator_changed' });
  assert.equal(result.body.generation.sourceRevision, 1); assert.equal(result.body.currentRevision, 2);
});

test('ADR D3B malformed lookahead is not silently filtered and no partial list escapes', async () => {
  reset(); const old = db.seed(1, { project: false }); db.seed(2, { project: false });
  mutatePayload(old, payload => { payload.adrs[0].consequences = [null]; });
  const result = await request(path('?limit=1'), { capture: 'corrupt-list-lookahead' });
  assert.equal(result.status, 500); assert.deepEqual(result.body, { error: 'internal_error' });
  assert.equal(result.headers['x-mappr-current-revision'], undefined);
});

test('ADR D3B canonical identity output normalizes uppercase requested generation IDs', async () => {
  reset(); const row = db.seed(); row.id = 'abcdefab-abcd-4abc-8abc-abcdefabcdef'; db.projections[0].generation_id = row.id;
  const result = await request(path('/' + row.id.toUpperCase()), { capture: 'uppercase-detail-path' });
  assert.equal(result.status, 200); assert.equal(result.body.generation.generationId, row.id);
  assert.equal(result.headers['x-mappr-artifact-generation'], row.id);
});

for (const [key, value] of [['source_revision',0],['input_fingerprint','bad'],['generator_version','  '],['dependency_policy',null],['payload_fingerprint',null],['recorded_at','infinity']]) test(`ADR D3B rejects malformed stored ${key}`, async () => {
  reset(); const row = db.seed(1, { project: false }); row[key] = value;
  const response = await request(path('/' + gid(1))); assert.equal(response.status, 500); assert.deepEqual(response.body, { error: 'internal_error' });
});

test('ADR D3B missing generation returns uniform 404 and HEAD cannot leak a body', async () => {
  reset(); db.seed(); const get = await request(path('/' + gid(99)), { capture: 'missing-detail' });
  const head = await request(path('/' + gid(99)), { method: 'HEAD', capture: 'head-missing-detail' });
  assert.equal(get.status, 404); assert.deepEqual(get.body, { error: 'not_found' }); assert.equal(head.status, 404); assert.equal(head.rawResponseText, '');
});

test('ADR D3B pagination is not a frozen cross-request session and always authorizes continuation', async () => {
  reset(); db.seed(1); db.seed(2); const first = await request(path('?limit=1'));
  db.seed(3); const second = await request(path('?limit=1&cursor=' + first.body.pagination.nextCursor));
  assert.equal(first.body.selectedGenerationId, gid(2)); assert.equal(second.body.selectedGenerationId, gid(3));
  assert.equal(second.body.generations[0].generationId, gid(1)); assert.equal((await request(path('?limit=1'))).body.generations[0].generationId, gid(3));
  db.map.anon_id = other;
  assert.deepEqual((await request(path('?cursor=' + first.body.pagination.nextCursor))).body, { error: 'not_found' });
});

test('ADR D3B captured HTTP fixtures are reproducible, complete and scrubbed', () => {
  const bundle = { contractVersion: 1, evidence: 'actual_offline_http_captures_from_implemented_handlers_mocked_sql', nativePostgreSqlVerified: false, scenarios: captures };
  if (process.env.MAPPR_ADR_HISTORY_WRITE_FIXTURES === 'true') writeFileSync(fixturePath, JSON.stringify(bundle, null, 2) + '\n');
  const saved = JSON.parse(readFileSync(fixturePath, 'utf8')); assert.deepEqual(saved, bundle);
  assert.ok(captures.length >= 25); assert.equal(new Set(captures.map(item => item.id)).size, captures.length);
  for (const item of saved.scenarios) { if (item.request.method !== 'HEAD') assert.deepEqual(JSON.parse(item.rawResponseText), item.body);
    assert.doesNotMatch(JSON.stringify(item), /PRIVATE_|mappr_anon|offline-synthetic-secret|payload_fingerprint|dependency_policy/); }
});
