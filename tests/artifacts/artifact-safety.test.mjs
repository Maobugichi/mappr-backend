import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import http from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import test, { mock } from 'node:test';
import { DailyFixture } from '../fixtures/daily-admission.mjs';

process.env.DATABASE_URL = 'mock-only-never-connect';
process.env.COOKIE_SECRET = 's5a-offline-fixture-secret';
process.env.FRONTEND_ORIGIN = 'https://frontend.mappr.test';
process.env.NODE_ENV = 'test';
process.env.MAPPR_REVISION_WRITES_ENABLED = 'true';
delete process.env.MAPPR_CHANGES_ENABLED; delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY;
delete process.env.MAPPR_DAILY_ADMISSION_ENABLED;
const copy = x => structuredClone(x);
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const owner = randomUUID(), other = randomUUID(), mapId = randomUUID();
const system = { meta: { productName: 'Original fixture', oneLineSummary: 'Fixture tagline' }, product: { summary: 'Original summary', concepts: [] },
  users: [], features: [], techStack: [], architecture: { nodes: [], edges: [] }, dataModel: { entities: [], relations: [] },
  designSystem: { colors: [], typography: [], spacing: [], components: [] }, developmentPlan: [] };
let db;
const jsonFields = new Set(['endpoints','tables','collections','adrs','vars','findings','links','getting_started','components','environments','cicd_steps']);
const tables = { api_contract: 'api_contracts', relational_schema: 'relational_schemas', document_schema: 'document_schemas',
  readme: 'readmes', adrs: 'adrs', env_vars: 'env_vars', deployment: 'deployments', critique: 'architecture_reviews', requirements: 'missing_requirement_reviews', traceability: 'traceability_reviews' };
const kindFor = table => Object.keys(tables).find(kind => tables[kind] === table);

// SQL-boundary simulator with transaction-local writes, map locks and frozen
// repeatable-read snapshots. No PostgreSQL connection or provider is possible.
class Database {
  constructor() {
    this.time = Date.parse('2026-11-10T15:00:00Z');
    this.map = { id: mapId, anon_id: owner, data: copy(system), current_revision: 1,
      input_description: 'Keep input', created_at: new Date(this.time), updated_at: new Date(this.time) };
    this.history = [{ version: 1, data: copy(system) }]; this.records = new Map(); this.generations = new Map(); this.usage = [];
    this.clients = new Set(); this.lockOwner = null; this.waiters = []; this.queries = []; this.modelCalls = []; this.quotaCalls = 0;
    this.failAt = null; this.uncertainCommit = false; this.provenanceSchema = true; this.onRows = null;
    this.daily = new DailyFixture(this);
    this.readmeEvidence = []; this.rawReadmeTexts = new Map();
  }
  now() { return new Date(++this.time); }
  state() { return copy({ map: this.map, history: this.history, records: this.records, generations: this.generations, usage: this.usage,
    readmeEvidence: this.readmeEvidence, rawReadmeTexts: this.rawReadmeTexts }); }
  change(edit) { edit(this.map.data); this.map.current_revision++; this.map.updated_at = this.now(); this.history.push({ version: this.map.current_revision, data: copy(this.map.data) }); }
  async connect() {
    const tx = { rows: new Map(), generations: new Map(), usage: [], locked: false, snapshot: null, open: false };
    this.clients.add(tx); return { query: (sql, args) => this.query(sql, args, tx), release: () => this.clients.delete(tx) };
  }
  async lock(tx) { while (this.lockOwner && this.lockOwner !== tx) await new Promise(resolve => this.waiters.push(resolve)); this.lockOwner = tx; tx.locked = true; }
  unlock(tx) { if (tx.locked) { tx.locked = false; this.lockOwner = null; this.waiters.splice(0).forEach(done => done()); } }
  checkpoint(stage) { if (this.failAt === stage) { this.failAt = null; throw new Error('private-sentinel simulated SQL failure'); } }
  rows(tx) { return new Map([...(tx?.snapshot?.records ?? this.records), ...(tx?.rows ?? [])]); }
  generationsFor(tx) { return new Map([...(tx?.snapshot?.generations ?? this.generations), ...(tx?.generations ?? [])]); }
  seed(kind, payload = {}) {
    const row = { id: randomUUID(), map_id: mapId, created_at: this.now().toISOString(), updated_at: this.now().toISOString(), generation_id: null, ...copy(payload) };
    const key = ['api_contract','relational_schema','document_schema','readme'].includes(kind) ? { version: this.map.current_revision }
      : ['adrs','env_vars','deployment'].includes(kind) ? { tech_arch_hash: legacyTechArchHash(this.map.data) } : {};
    Object.assign(row, key); this.records.set(row.id, { kind, row }); return row;
  }
  async query(text, args = [], tx) {
    const sql = text.replace(/\s+/g, ' ').trim(); this.queries.push(sql);
    const result = rows => ({ rows: copy(rows), rowCount: rows.length });
    if (sql.startsWith('BEGIN')) { tx.open = true; this.daily.begin(tx); if (sql.includes('REPEATABLE READ')) tx.snapshot = this.state(); return result([]); }
    if (sql.startsWith('SET ')) return result([]);
    if (sql === 'ROLLBACK') { tx.open = false; this.daily.rollback(tx); this.unlock(tx); return result([]); }
    if (sql === 'COMMIT') {
      this.checkpoint('commit'); this.daily.commit(tx); for (const [id, row] of tx.rows) this.records.set(id, copy(row));
      for (const [id, generation] of tx.generations) this.generations.set(id, copy(generation)); this.usage.push(...copy(tx.usage));
      tx.open = false; this.unlock(tx); if (this.uncertainCommit) { this.uncertainCommit = false; throw new Error('private-sentinel lost acknowledgement'); } return result([]);
    }
    const daily = await this.daily.query(sql, args, tx); if (daily) return daily;
    if (sql === 'SELECT 1 FROM maps WHERE id = $1 AND anon_id = $2') return result(this.map.id === args[0] && this.map.anon_id === args[1] ? [{}] : []);
    if (sql.startsWith('/* artifacts:lock */')) { await this.lock(tx); return result(args[0] === mapId ? [{ id: mapId, anon_id: this.map.anon_id }] : []); }
    if (sql.startsWith('SELECT m.id, m.anon_id')) {
      const state = tx?.snapshot ?? this; if (args[0] !== mapId) return result([]);
      return result([{ ...state.map, minimum_revision: state.history[0].version, maximum_revision: state.history.at(-1).version,
        snapshot_count: state.history.length, snapshot_matches: isDeepStrictEqual(state.history.at(-1).data, state.map.data) }]);
    }
    if (sql.startsWith('/* artifacts:inputs:')) {
      const kind = sql.match(/inputs:(\w+)/)[1], data = args.length > 1 ? JSON.parse(args[1]) : (tx?.snapshot?.map ?? this.map).data;
      const inputs = ['relational_schema','document_schema'].includes(kind) ? data.dataModel
        : ['adrs','env_vars','deployment'].includes(kind) ? { techStack: data.techStack, architecture: data.architecture } : data;
      return result([{ input_text: JSON.stringify(inputs) }]);
    }
    if (sql.startsWith('/* readme:review-evidence */')) {
      this.checkpoint('readme-evidence'); return result(tx?.snapshot?.readmeEvidence ?? this.readmeEvidence);
    }
    if (sql.startsWith('/* readme:canonical */')) return result([{ canonical_text: JSON.stringify((tx?.snapshot?.map ?? this.map).data) }]);
    if (sql.startsWith('/* artifacts:rows:')) {
      if (!this.provenanceSchema) throw Object.assign(new Error('private-sentinel missing provenance'), { code: '42703' });
      const kind = args[1]; if (this.onRows) await this.onRows(kind, tx);
      const generations = this.generationsFor(tx);
      return result([...this.rows(tx).values()].filter(entry => entry.kind === kind && entry.row.map_id === args[0]).map(({ row }) => {
        const { generation_id, ...record } = row; return { record, payload_text: (tx?.snapshot?.rawReadmeTexts ?? this.rawReadmeTexts).get(row.id) ?? JSON.stringify(record), generation_id,
          provenance: generations.get(generation_id) ?? null };
      }).sort((a, b) => String(b.provenance?.published_at ?? b.record.updated_at).localeCompare(String(a.provenance?.published_at ?? a.record.updated_at)) || b.record.id.localeCompare(a.record.id)));
    }
    if (sql.startsWith('/* artifacts:lock-rows:')) { assert.equal(tx.locked, true); return result([]); }
    if (sql.startsWith('/* artifacts:save:')) {
      assert.equal(tx.locked, true); this.checkpoint('provenance');
      const [id, artifact_type, storage_key, origin, source_revision, input_fingerprint, generator_version, dependency_policy, payload_fingerprint, parent_id, rowId] = args;
      const row = this.rows(tx).get(rowId).row; const { generation_id: unused, ...payload } = row;
      assert.equal(this.generationsFor(tx).has(id), false);
      tx.generations.set(id, { id, map_id: row.map_id, artifact_type, storage_key, origin, source_revision, input_fingerprint, generator_version,
        dependency_policy, payload_fingerprint, parent_id, payload: copy(payload), published_at: this.now().toISOString() }); return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('/* artifacts:attach:')) {
      this.checkpoint('attach'); const entry = copy(this.rows(tx).get(args[0])); entry.row.generation_id = args[1]; tx.rows.set(args[0], entry); return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO generations ')) { this.checkpoint('usage'); tx.usage.push({ owner: args[0], map: args[1] }); return { rows: [], rowCount: 1 }; }
    const insert = sql.match(/^INSERT INTO (\w+) \(([^)]+)\) VALUES/);
    if (insert && kindFor(insert[1])) {
      this.checkpoint('artifact'); assert.equal(tx.locked, true);
      const kind = kindFor(insert[1]), columns = insert[2].split(',').map(s => s.trim()), values = Object.fromEntries(columns.map((c, i) => [c, jsonFields.has(c) ? JSON.parse(args[i]) : args[i]]));
      const old = [...this.rows(tx).values()].find(e => e.kind === kind && e.row.map_id === values.map_id &&
        (values.version !== undefined ? e.row.version === values.version : values.tech_arch_hash !== undefined ? e.row.tech_arch_hash === values.tech_arch_hash : true));
      const row = { ...(old?.row ?? { id: randomUUID(), created_at: this.now().toISOString(), generation_id: null }), ...values, updated_at: this.now().toISOString() };
      tx.rows.set(row.id, { kind, row }); return result([{ ...row, created_at: new Date(row.created_at), updated_at: new Date(row.updated_at) }]);
    }
    const edit = sql.match(/^UPDATE (architecture_reviews|missing_requirement_reviews)/);
    if (edit) {
      assert.equal(tx.locked, true); const entry = [...this.rows(tx).values()].find(e => e.kind === kindFor(edit[1]) && e.row.map_id === args[0]);
      if (!entry) return result([]); const row = copy(entry.row);
      row.findings = row.findings.map(f => f.id === args[2] ? { ...f, dismissed: args[1] } : f); row.updated_at = this.now().toISOString();
      tx.rows.set(row.id, { kind: entry.kind, row }); return result([{ ...row, created_at: new Date(row.created_at), updated_at: new Date(row.updated_at) }]);
    }
    throw new Error('Unexpected statement in isolated S5 mock');
  }
}
db = new Database();
mock.module('pg', { namedExports: { Pool: class { constructor() { throw new Error('Real PostgreSQL forbidden'); } } } });
mock.module(new URL('../../src/db/pool.ts', import.meta.url).href, { namedExports: { pool: { query: (...a) => db.query(...a), connect: () => db.connect() } } });
let modelHook, adrOutput, readmeOutput;
class AIGenerationError extends Error {}
mock.module(new URL('../../src/services/aiClient.ts', import.meta.url).href, { namedExports: { AIGenerationError, generateStructured: async config => {
  db.modelCalls.push(config.groqSchemaName); if (modelHook) await modelHook(config);
  const outputs = { api_contract: { endpoints: [] }, relational_schema: { tables: [] }, document_schema: { collections: [] }, adr_set: { adrs: [] },
    env_vars: { vars: [] }, deployment_runbook: { components: [], environments: [], cicdSteps: [], migrations: null },
    readme: { overview: 'Saved fixture overview', gettingStarted: [] }, architecture_review: { findings: [] }, requirements_review: { findings: [] }, traceability: { links: [] } };
  assert.ok(outputs[config.groqSchemaName]);
  const output = config.groqSchemaName === 'adr_set' && adrOutput ? adrOutput
    : config.groqSchemaName === 'readme' && readmeOutput ? readmeOutput : outputs[config.groqSchemaName];
  if (config.groqSchemaName === 'readme') {
    const parsed = config.zodSchema.safeParse(copy(output));
    if (!parsed.success) throw Object.assign(new AIGenerationError('Synthetic invalid provider output'), { zodError: parsed.error });
    return parsed.data;
  }
  return copy(output);
} } });
mock.module(new URL('../../src/services/rateLimit.ts', import.meta.url).href, { namedExports: { FREE_DAILY_LIMIT: 2, GLOBAL_DAILY_CEILING: 200, checkRateLimits: async () => { db.quotaCalls++; return { allowed: true }; } } });
const { captureArtifactSource, publishArtifact, editReviewArtifact, withArtifactSnapshot, resolveArtifact, freshness, artifactInventory } = await import('../../src/services/artifacts/provenance.ts');
const { ARTIFACTS, ARTIFACT_POLICY, artifactTypes, legacyTechArchHash, digest, inputFingerprint, generatorVersion, rendererVersion } = await import('../../src/services/artifacts/registry.ts');
const { ARTIFACT_EXPORTS } = await import('../../src/middleware/artifactReads.ts');
const { conservativeArtifacts } = await import('../../src/services/changes/artifacts.ts');
const { assertChangesAvailable } = await import('../../src/services/changes/availability.ts');
const { createApp } = await import('../../src/app.ts');
const { DailyAdmission } = await import('../../src/services/dailyAdmission.ts');
const { stageReadmeReview } = await import('../fixtures/readme-review-evidence.mjs');
const { savedReadmePayload, exactReadmeRecord, README_REVIEW_EVIDENCE_SQL } = await import('../../src/services/artifacts/readmeEvidence.ts');
const { parseSchemaJson, schemaJsonEqual } = await import('../../src/services/schemaJson.ts');
const reset = () => { db = new Database(); modelHook = null; adrOutput = null; readmeOutput = null; };
const clean = () => { assert.equal(db.clients.size, 0); assert.equal(db.lockOwner, null); };
const failure = (work, code) => assert.rejects(work, e => e.code === code);
const payload = kind => ({ api_contract: { endpoints: [] }, relational_schema: { tables: [] }, document_schema: { collections: [] }, readme: { overview: 'Overview', getting_started: [] },
  adrs: { adrs: [] }, env_vars: { vars: [] }, deployment: { components: [], environments: [], cicd_steps: [], migrations: null }, critique: { findings: [] }, requirements: { findings: [] }, traceability: { links: [] } })[kind];
function write(source, value = payload(source.kind)) {
  return async client => {
    const values = { map_id: mapId, ...(ARTIFACTS[source.kind].key === 'version' ? { version: source.revision }
      : ARTIFACTS[source.kind].key === 'hash' ? { tech_arch_hash: source.key } : {}), ...value };
    const columns = Object.keys(values), args = columns.map(c => jsonFields.has(c) ? JSON.stringify(values[c]) : values[c]);
    const result = await client.query(`INSERT INTO ${tables[source.kind]} (${columns.join(',')}) VALUES (${columns.map((_, i) => '$' + (i + 1)).join(',')})`, args);
    await client.query('INSERT INTO generations (anon_id, map_id) VALUES ($1, $2)', [owner, mapId]); return result.rows[0];
  };
}
async function generate(kind, value) { const source = await captureArtifactSource(mapId, owner, kind); await publishArtifact(source, owner, write(source, value)); return source; }
const resolve = kind => withArtifactSnapshot(mapId, (client, ctx) => resolveArtifact(client, mapId, kind, ctx));

// README R3 tests consume synthetic committed future R7 evidence only. There is
// intentionally no application README proposal/Apply/reaffirmation writer here.
const stageReadme = async options => stageReadmeReview(db, (await resolve('readme')).row, options);
const changeEvidence = (entry, edit) => { const value = parseSchemaJson(entry.evidence_text); edit(value); entry.evidence_text = JSON.stringify(value); };

test('README R3 capture is exact, read-only, revision/head/slot bound and leaves no AI-time connection', async () => {
  reset(); await generate('readme'); db.change(() => {});
  const source = await captureArtifactSource(mapId, owner, 'readme');
  assert.equal(source.revision, 2); assert.equal(source.key, '2'); assert.equal(source.slotToken, null); assert.ok(source.headToken);
  assert.equal(source.readmeBinding.canonicalText, JSON.stringify(db.map.data));
  assert.equal(source.readmeBinding.generatorVersion, 'readme:hybrid-v1');
  assert.equal(source.readmeBinding.head.source.sourceRevision, 1);
  assert.equal(source.readmeBinding.head.recordText, (await resolve('readme')).row.payload_text);
  assert.deepEqual(source.readmeBinding.protection, { required: false, firstReviewedRevision: null, reviewHeadGenerationId: null });
  const before = db.state(); await captureArtifactSource(mapId, owner, 'readme'); assert.deepEqual(db.state(), before); clean();
});

for (const mode of ['equal revision advance','changed revision advance','head generation','head content','head provenance','slot','missing binding','missing head evidence','policy','protection','canonical evidence']) {
  test(`README R3 rejects obsolete ${mode} before publication or usage`, async () => {
    reset(); await generate('readme'); if (mode.startsWith('head')) db.change(() => {});
    const source = await captureArtifactSource(mapId, owner, 'readme');
    if (mode === 'equal revision advance') db.change(() => {});
    if (mode === 'changed revision advance') db.change(data => { data.product.summary = 'Changed'; });
    if (mode === 'head generation') {
      const row = (await resolve('readme')).row, old = db.generations.get(row.generation_id), id = randomUUID();
      db.records.get(row.record.id).row.generation_id = id; db.generations.set(id, { ...copy(old), id });
    }
    if (mode === 'head content' || mode === 'slot') db.records.get((await resolve('readme')).row.record.id).row.overview = 'External replacement';
    if (mode === 'head provenance') db.generations.get((await resolve('readme')).row.generation_id).input_fingerprint = '0'.repeat(64);
    if (mode === 'missing binding') delete source.readmeBinding;
    if (mode === 'missing head evidence') delete source.readmeBinding.head;
    if (mode === 'policy') source.readmeBinding.generatorVersion = 'unsupported';
    if (mode === 'protection') source.readmeBinding.protection.required = true;
    if (mode === 'canonical evidence') source.readmeBinding.canonicalText += ' ';
    const before = db.state(); let calls = 0;
    await assert.rejects(() => publishArtifact(source, owner, async () => { calls++; }), e => ['artifact_source_changed','artifact_publication_conflict'].includes(e.code));
    assert.equal(calls, 0); assert.deepEqual(db.state(), before); clean();
  });
}

test('README R3 simultaneous same-slot generations publish once and recover only the original internal work', async () => {
  reset(); await generate('readme');
  const a = await captureArtifactSource(mapId, owner, 'readme'), b = await captureArtifactSource(mapId, owner, 'readme');
  const results = await Promise.allSettled([publishArtifact(a, owner, write(a)), publishArtifact(b, owner, write(b))]);
  assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(results.find(x => x.status === 'rejected').reason.code, 'artifact_publication_conflict');
  assert.equal(db.usage.length, 2); const winner = results[0].status === 'fulfilled' ? a : b, before = db.state();
  await publishArtifact(winner, owner, () => assert.fail('Internal recovery must not rewrite or charge'));
  assert.deepEqual(db.state(), before); clean();
});

for (const stage of ['artifact','usage','provenance','attach','commit']) test(`README R3 ${stage} rollback preserves existing generation`, async () => {
  reset(); await generate('readme'); const source = await captureArtifactSource(mapId, owner, 'readme'), before = db.state();
  db.failAt = stage; await assert.rejects(() => publishArtifact(source, owner, write(source)));
  assert.deepEqual(db.state(), before); clean();
});

test('README R3 first and latest committed review select by applied revision, never publication time or older freshness', async () => {
  reset(); await generate('readme'); const first = await stageReadme();
  assert.equal((await resolve('readme')).metadata.generationId, first.g.id);
  db.change(data => { data.product.summary = 'B'; }); assert.equal((await resolve('readme')).metadata.status, 'stale');
  const latest = await stageReadme(); db.change(data => { data.product.summary = system.product.summary; });
  const old = db.generations.get(first.g.id); old.published_at = '2099-01-01T00:00:00.000Z';
  changeEvidence(first.evidence[0], g => { g.published_at = old.published_at; });
  changeEvidence(first.evidence[1], p => { p.apply_receipt.readme.publishedAt = old.published_at; });
  const retainedParent = parseSchemaJson(latest.evidence[0].parent_text); retainedParent.published_at = old.published_at;
  latest.evidence[0].parent_text = JSON.stringify(retainedParent);
  const selected = await resolve('readme'); assert.equal(selected.metadata.generationId, latest.g.id);
  assert.equal(selected.metadata.status, 'stale'); assert.equal(selected.metadata.reason, 'source_changed');
  const inventory = await withArtifactSnapshot(mapId, client => artifactInventory(client, mapId));
  assert.equal(inventory.artifactFreshness.readme.generationId, latest.g.id); assert.equal(inventory.artifactFreshness.readme.status, 'stale');
  db.change(data => { data.product.summary = 'B'; });
  assert.equal((await resolve('readme')).metadata.status, 'fresh'); assert.equal((await resolve('readme')).metadata.sourceRevision, latest.g.source_revision);
  clean();
});

test('README R3 no committed signal retains legacy and same-hash replacement selection', async () => {
  reset(); db.seed('readme', { overview: '', getting_started: [] });
  assert.equal((await resolve('readme')).metadata.reason, 'provenance_unknown');
  await generate('readme'); const a = (await resolve('readme')).metadata.generationId; await generate('readme');
  assert.notEqual((await resolve('readme')).metadata.generationId, a);
  assert.match(README_REVIEW_EVIDENCE_SQL, /p\.state='applied'/);
  assert.match(README_REVIEW_EVIDENCE_SQL, /parent\.map_id=g\.map_id AND parent\.artifact_type='readme'/);
  assert.match(README_REVIEW_EVIDENCE_SQL, /g\.origin='review_edit'/); assert.equal(db.readmeEvidence.length, 0); clean();
});

const readmeCorruptions = {
  'missing generation': review => { db.readmeEvidence.splice(db.readmeEvidence.indexOf(review.evidence[0]), 1); },
  'missing proposal': review => { db.readmeEvidence.splice(db.readmeEvidence.indexOf(review.evidence[1]), 1); },
  'missing event revision': review => { db.readmeEvidence.splice(db.readmeEvidence.indexOf(review.evidence[2]), 1); },
  'duplicate evidence': review => { db.readmeEvidence.push(copy(review.evidence[0])); },
  'missing attached head': review => { db.records.delete(review.row.id); },
  'wrong attached provenance': review => { db.generations.get(review.g.id).input_fingerprint = '0'.repeat(64); },
  'cross-map generation': review => changeEvidence(review.evidence[0], g => { g.map_id = other; }),
  'wrong generation kind': review => changeEvidence(review.evidence[0], g => { g.artifact_type = 'adrs'; }),
  'wrong parent map': review => { const p = parseSchemaJson(review.evidence[0].parent_text); p.map_id = other; review.evidence[0].parent_text = JSON.stringify(p); },
  'wrong parent kind': review => { const p = parseSchemaJson(review.evidence[0].parent_text); p.artifact_type = 'api_contract'; review.evidence[0].parent_text = JSON.stringify(p); },
  'wrong parent identity': review => changeEvidence(review.evidence[0], g => { g.parent_id = randomUUID(); }),
  'missing parent snapshot': review => { review.evidence[0].parent_payload_text = null; },
  'missing original source': review => { review.evidence[0].parent_source_text = null; },
  'wrong current source': review => { review.evidence[0].source_text += ' '; },
  'changed canonical at artifact revision': review => { review.evidence[2].source_text = '{}'; },
  'cross-map proposal': review => changeEvidence(review.evidence[1], p => { p.map_id = other; }),
  'ready rather than committed proposal': review => changeEvidence(review.evidence[1], p => { p.state = 'ready'; }),
  'failed rather than committed proposal': review => changeEvidence(review.evidence[1], p => { p.state = 'failed'; }),
  'missing receipt': review => changeEvidence(review.evidence[1], p => { p.apply_receipt = null; }),
  'wrong original base': review => changeEvidence(review.evidence[1], p => { p.base_revision++; }),
  'wrong request digest': review => changeEvidence(review.evidence[1], p => { p.request_digest = '0'.repeat(64); }),
  'wrong candidate fingerprint': review => changeEvidence(review.evidence[1], p => { p.candidate_fingerprint = '0'.repeat(64); }),
  'tampered private capture': review => changeEvidence(review.evidence[1], p => { p.request_payload._readmeArtifact.recordText = '{}'; }),
  'tampered head binding': review => changeEvidence(review.evidence[1], p => { p.request_payload._readmeArtifact.headToken = '0'.repeat(64); }),
  'tampered receipt payload': review => changeEvidence(review.evidence[1], p => { p.apply_receipt.readme.overview = 'Forged'; }),
  'tampered receipt canonical': review => changeEvidence(review.evidence[1], p => { p.apply_receipt.data.product.summary = 'Forged'; }),
  'tampered receipt protection': review => changeEvidence(review.evidence[1], p => { p.apply_receipt.protection.required = false; }),
  'wrong event generation': review => changeEvidence(review.evidence[2], v => { v.change_metadata.readmeEvent.publication.generationId = randomUUID(); }),
  'wrong event parent': review => changeEvidence(review.evidence[2], v => { v.change_metadata.readmeEvent.publication.parentGenerationId = randomUUID(); }),
  'tampered event delta': review => changeEvidence(review.evidence[2], v => { v.change_metadata.readmeEvent.diff.after.overview = 'Forged'; }),
  'wrong event revision': review => changeEvidence(review.evidence[2], v => { v.change_metadata.readmeEvent.revision++; }),
  'unsafe public summary': review => changeEvidence(review.evidence[2], v => { v.summary = 'PRIVATE'; }),
};
for (const [name, corrupt] of Object.entries(readmeCorruptions)) test(`README R3 ${name} fails closed without fallback`, async () => {
  reset(); await generate('readme'); const review = await stageReadme(); corrupt(review); const before = db.state();
  await failure(() => resolve('readme'), 'artifact_safety_not_ready');
  await failure(() => captureArtifactSource(mapId, owner, 'readme'), 'artifact_safety_not_ready');
  assert.deepEqual(db.state(), before); clean();
});

test('README R3 protected POST denies before provider/quota and readers/export retain stale-head authority', async t => {
  reset(); const request = await adrHttp(t); assert.equal((await request('POST', '/readme')).status, 201);
  const review = await stageReadme(), before = db.state(), attempts = db.daily.attempts.size, calls = db.modelCalls.length;
  for (let i = 0; i < 2; i++) {
    const denied = await request('POST', '/readme'); assert.equal(denied.status, 409);
    assert.deepEqual(denied.data, { error: 'readme_review_required', message: 'Review a README replacement before publishing it.' });
  }
  assert.deepEqual(db.state(), before); assert.equal(db.daily.attempts.size, attempts); assert.equal(db.modelCalls.length, calls);
  assert.equal((await request('GET', '/readme?freshness=tracked')).data.generationId, review.g.id);
  assert.equal((await request('GET', '/readme/markdown')).status, 200);
  db.change(data => { data.product.summary = 'Changed source'; });
  assert.equal((await request('GET', '/readme?freshness=tracked')).status, 409);
  assert.equal((await request('GET', '/readme/markdown')).status, 409);
  const inspection = await request('GET', '/readme?freshness=tracked&includeStale=true');
  assert.equal(inspection.data.generationId, review.g.id); assert.equal(inspection.data.isCurrent, false);
  assert.equal((await request('GET', '/readme?freshness=tracked&includeStale=true', other)).status, 404); clean();
  delete process.env.MAPPR_DAILY_ADMISSION_ENABLED;
  const quotaCalls = db.quotaCalls; assert.equal((await request('POST', '/readme')).status, 409);
  assert.equal(db.quotaCalls, quotaCalls, 'legacy quota precheck must not run for a protected POST');
});

test('README R3 in-flight provider work cannot overtake the first reviewed publication and releases its hold', async t => {
  reset(); const request = await adrHttp(t); await generate('readme'); const entered = deferred(), release = deferred();
  modelHook = async () => { entered.resolve(); await release.promise; };
  const pending = request('POST', '/readme'); await entered.promise;
  try {
    const review = await stageReadme(), before = db.state(); release.resolve();
    const result = await pending; assert.equal(result.status, 409); assert.equal(result.data.error, 'readme_review_required');
    assert.deepEqual(db.state(), before); assert.equal([...db.daily.attempts.values()].at(-1).state, 'failed');
    assert.equal((await resolve('readme')).metadata.generationId, review.g.id); clean();
  } finally { release.resolve(); await Promise.allSettled([pending]); }
});

test('README R3 a generation winner changes the exact base token required by future R7', async () => {
  reset(); await generate('readme'); const base = await captureArtifactSource(mapId, owner, 'readme');
  await generate('readme'); const winner = await resolve('readme');
  assert.notEqual(base.headToken, digest(JSON.stringify([winner.row.generation_id,winner.row.payload_text])));
  assert.equal(db.readmeEvidence.length, 0); // No fictitious Apply assertion: R7 must reject this obsolete token.
  clean();
});

test('README R3 evidence infrastructure error returns safe 503 before admission', async t => {
  reset(); const request = await adrHttp(t); db.failAt = 'readme-evidence';
  const result = await request('POST', '/readme'); assert.equal(result.status, 503);
  assert.deepEqual(result.data, { error: 'artifact_safety_not_ready' });
  assert.equal(db.modelCalls.length, 0); assert.equal(db.daily.attempts.size, 0); assert.equal(db.usage.length, 0); clean();
});

test('README R3 exact saved source and actual tracked HTTP preserve nested numbers and special property names', async t => {
  reset(); const request = await adrHttp(t); await generate('readme');
  const selected = (await resolve('readme')).row;
  const stepsText = '[{"description":"same\\n😀","command":null,"__proto__":{"n":9007199254740993},"constructor":9007199254740992,"prototype":[-9007199254740993,0.12345678901234567890123456789,1.234567890123456789e+35]},{"description":"same\\n😀","command":"","hasOwnProperty":true}]';
  const raw = JSON.stringify({ ...selected.record, overview: '', getting_started: parseSchemaJson(stepsText) });
  db.rawReadmeTexts.set(selected.record.id, raw);
  const entry = db.records.get(selected.record.id); entry.row.getting_started = JSON.parse(stepsText); entry.row.overview = '';
  const g = db.generations.get(selected.generation_id); g.payload = JSON.parse(raw); g.payload_fingerprint = digest(raw);
  const original = savedReadmePayload(exactReadmeRecord({ ...selected, record: JSON.parse(raw), payload_text: raw }));
  assert.equal(JSON.stringify(original.gettingStarted), stepsText); assert.equal(original.overview, '');
  assert.equal(Object.getPrototypeOf(original.gettingStarted[0]), Object.prototype);
  assert.equal(Object.hasOwn(original.gettingStarted[0], '__proto__'), true); assert.equal({}.n, undefined);
  const response = await request('GET', '/readme?freshness=tracked'); assert.equal(response.status, 200);
  assert.ok(response.text.includes(stepsText), 'the pre-review HTTP array must retain every exact source token');
  for (const token of ['9007199254740993','-9007199254740993','0.12345678901234567890123456789','1.234567890123456789e+35']) assert.ok(response.text.includes(token), token);
  assert.equal(JSON.parse(response.text).gettingStarted[0].__proto__.n, 9007199254740992, 'ordinary client parsing still rounds');
  const reviewed = await stageReadme(); assert.equal((await resolve('readme')).metadata.generationId, reviewed.g.id);
  const after = await request('GET', '/readme?freshness=tracked'); assert.equal(after.status, 200);
  assert.ok(after.text.includes(stepsText));
  changeEvidence(reviewed.evidence[1], p => { p.apply_receipt.readme.gettingStarted[0].__proto__.n = 9007199254740992; });
  await failure(() => resolve('readme'), 'artifact_safety_not_ready'); clean();
});

for (const [name, raw] of Object.entries({ empty: '{"overview":"","getting_started":[]}', nullCommand: '{"overview":"😀\\ntext","getting_started":[{"description":"","command":null}]}',
  emptyCommand: '{"overview":"","getting_started":[{"description":"","command":""}]}' })) test(`README R3 saved ${name} remains representable`, () => {
  const before = parseSchemaJson(raw), snapshot = JSON.stringify(before); const result = savedReadmePayload(before);
  assert.equal(JSON.stringify(before), snapshot); assert.equal(result.overview, before.overview);
  result.gettingStarted.push({ description: 'Independent copy', command: null }); assert.equal(JSON.stringify(before), snapshot);
});
for (const raw of ['{"overview":null,"getting_started":[]}','{"overview":"x","getting_started":[{"description":"x"}]}',
  '{"overview":"x","getting_started":[{"description":"x","command":12}]}','{"overview":"x","getting_started":{}}']) {
  test('README R3 malformed saved fields are not repaired into editing evidence', () => assert.throws(() => savedReadmePayload(parseSchemaJson(raw))));
}
test('README R3 inconsistent and missing exact evidence cannot be fabricated from rounded decoded values', () => {
  assert.throws(() => exactReadmeRecord({ record: { getting_started: [] }, payload_text: '{}' }));
  assert.throws(() => exactReadmeRecord({ record: {}, payload_text: undefined }));
  assert.equal(schemaJsonEqual(parseSchemaJson('{"n":9007199254740992}'), parseSchemaJson('{"n":9007199254740993}')), false);
});

test('README R3 target-slot CAS is independent of an unchanged older fresh head', async () => {
  reset(); await generate('readme'); db.change(() => {});
  const staleSlot = db.seed('readme', { overview: 'Unknown current-slot content', getting_started: [] });
  const source = await captureArtifactSource(mapId, owner, 'readme');
  assert.equal(source.readmeBinding.head.source.sourceRevision, 1); assert.ok(source.slotToken);
  staleSlot.overview = 'Changed legacy slot'; const before = db.state();
  await failure(() => publishArtifact(source, owner, () => assert.fail('Slot changed')), 'artifact_publication_conflict');
  assert.deepEqual(db.state(), before); clean();
});

test('README R3 pending generation cannot publish across A-B-A input reversion', async () => {
  reset(); await generate('readme'); const source = await captureArtifactSource(mapId, owner, 'readme');
  db.change(data => { data.product.summary = 'B'; }); db.change(data => { data.product.summary = system.product.summary; });
  const before = db.state(); assert.equal(inputFingerprint('readme', JSON.stringify(db.map.data)), source.fingerprint);
  await failure(() => publishArtifact(source, owner, () => assert.fail('Obsolete revision after reversion')), 'artifact_source_changed');
  assert.deepEqual(db.state(), before); clean();
});

test('README R3 publication rechecks committed protection after waiting for the parent map lock', async () => {
  reset(); await generate('readme'); const source = await captureArtifactSource(mapId, owner, 'readme');
  const base = (await resolve('readme')).row, blocker = await db.connect(); await blocker.query('BEGIN');
  await blocker.query('/* artifacts:lock */ SELECT id FROM public.maps WHERE id=$1 FOR UPDATE', [mapId]);
  const entered = deferred(), lock = db.lock.bind(db); db.lock = async tx => { entered.resolve(); return lock(tx); };
  const pending = publishArtifact(source, owner, () => assert.fail('Reviewed head cannot be overwritten'));
  const rejected = failure(() => pending, 'readme_review_required'); await entered.promise;
  stageReadmeReview(db, base); await blocker.query('COMMIT'); blocker.release(); const before = db.state();
  await rejected; assert.deepEqual(db.state(), before); clean();
});

test('README R3 verified generated-empty tracked output is a real head', async t => {
  reset(); const request = await adrHttp(t); await generate('readme', { overview: '', getting_started: [] });
  const result = await request('GET', '/readme?freshness=tracked'); assert.equal(result.status, 200);
  assert.equal(result.data.overview, ''); assert.deepEqual(result.data.gettingStarted, []); assert.ok(result.data.generationId);
  assert.ok((await captureArtifactSource(mapId, owner, 'readme')).headToken); clean();
});

for (const reason of ['source_changed','generator_changed']) test(`README R3 recognizes retained future source-review evidence for ${reason} without executing reaffirmation`, async () => {
  reset(); await generate('readme');
  if (reason === 'source_changed') db.change(data => { data.product.summary = 'Current source'; });
  else {
    const parent = db.generations.get((await resolve('readme')).row.generation_id);
    parent.generator_version = 'readme:historical-fixture';
    parent.input_fingerprint = digest(JSON.stringify([ARTIFACT_POLICY,parent.generator_version,JSON.stringify(db.map.data)]));
  }
  const calls = db.modelCalls.length, usage = db.usage.length;
  const staged = await stageReadme({ intent: 'reaffirm_source' }), result = await resolve('readme');
  assert.equal(result.metadata.generationId, staged.g.id); assert.equal(result.metadata.status, 'fresh');
  assert.equal(db.modelCalls.length, calls); assert.equal(db.usage.length, usage); clean();
});

test('README R3 a corrupt protected README does not change independent artifact readers', async t => {
  reset(); const request = await adrHttp(t); await generate('readme');
  for (const kind of ['api_contract','relational_schema','document_schema','adrs','env_vars','deployment']) await generate(kind);
  const staged = await stageReadme(); db.readmeEvidence.splice(db.readmeEvidence.indexOf(staged.evidence[1]), 1);
  assert.equal((await request('GET', '/readme?freshness=tracked')).status, 503);
  for (const kind of ['api_contract','relational_schema','document_schema','adrs','env_vars','deployment']) {
    assert.equal((await request('GET', `/${ARTIFACTS[kind].route}?freshness=tracked`)).status, 200, kind);
  }
  clean();
});

for (const malformed of ['root changed fields','missing nested list','operation list','summary','source policy']) {
  test(`README R3 consistently malformed ${malformed} is unsafe even when copied partners agree`, async () => {
    reset(); await generate('readme'); const staged = await stageReadme();
    const editDelta = d => { if (malformed === 'root changed fields') d.changedFields = []; else if (malformed === 'missing nested list') delete d.gettingStarted.positions; };
    changeEvidence(staged.evidence[1], p => {
      editDelta(p.preview_response.diff.readme); editDelta(p.apply_receipt.diff.readme);
      if (malformed === 'operation list') p.preview_response.operations = null;
      if (malformed === 'summary') p.preview_response.summary = p.apply_receipt.summary = { invalid: true };
      if (malformed === 'source policy') p.validation_policy.artifacts = 'contradictory-policy';
    });
    changeEvidence(staged.evidence[2], v => {
      editDelta(v.change_metadata.diff.readme); editDelta(v.change_metadata.readmeEvent.diff);
      if (malformed === 'operation list') v.change_metadata.operations = null;
      if (malformed === 'source policy') v.change_metadata.validationPolicy.artifacts = 'contradictory-policy';
    });
    await failure(() => resolve('readme'), 'artifact_safety_not_ready'); clean();
  });
}

// R4 exercises actual README generation/read/export handlers, over the same
// controlled SQL/provider boundaries. Retained reviewed evidence is synthetic R7
// evidence; this does not implement an Apply route or rewrite real snapshots.
test('README R4 real generation captures exact approved sources and records only the new README marker', async t => {
  reset(); const request = await adrHttp(t);
  db.change(data => { data.product.summary = 'The authoritative project summary.'; data.product.concepts = ['Not a prompt input']; });
  const beforeMap = copy(db.map), beforeHistory = copy(db.history); let captured;
  modelHook = async config => {
    clean(); assert.equal(db.daily.locks.size, 0);
    captured = JSON.parse(config.buildPrompt().split('Project:\n"""\n')[1].split('\n"""')[0]);
  };
  const generated = await request('POST', '/readme'); assert.equal(generated.status, 201);
  assert.deepEqual(Object.keys(generated.data).sort(), ['createdAt','gettingStarted','mapId','overview','updatedAt','version']);
  const s = db.map.data;
  assert.deepEqual(captured, { meta: s.meta, product: { summary: s.product.summary }, features: s.features,
    techStack: s.techStack, architecture: s.architecture, developmentPlan: s.developmentPlan });
  const tracked = await request('GET', '/readme?freshness=tracked'); assert.equal(tracked.status, 200);
  assert.equal(tracked.data.generatorVersion, 'readme:hybrid-v1'); assert.equal(tracked.data.sourceRevision, 2);
  assert.equal(tracked.data.sourceFingerprint, inputFingerprint('readme', JSON.stringify(db.map.data)));
  assert.equal(db.generations.get(tracked.data.generationId).generator_version, 'readme:hybrid-v1');
  const markdown = await request('GET', '/readme/markdown'); assert.equal(markdown.status, 200);
  assert.match(markdown.text, /Suggested setup instructions/); assert.match(markdown.text, /not operationally verified/);
  assert.deepEqual(db.map, beforeMap); assert.deepEqual(db.history, beforeHistory);
  assert.equal(db.modelCalls.length, 1); assert.equal(db.usage.length, 1); clean();
});

test('README R4 old generated provenance remains exact and owner-readable, stale until an explicit unprotected generation', async t => {
  reset(); const request = await adrHttp(t);
  const old = await generate('readme', { overview: 'Legacy saved prose', getting_started: [{ description: '', command: null, extras: { retained: true } }] });
  const archived = db.generations.get(old.generationId);
  archived.generator_version = 'readme:s5a-1';
  archived.input_fingerprint = digest(JSON.stringify([ARTIFACT_POLICY, 'readme:s5a-1', JSON.stringify(db.map.data)]));
  const before = db.state(), oldSnapshot = copy(archived);
  const denied = await request('GET', '/readme?freshness=tracked'); assert.equal(denied.status, 409);
  assert.equal(denied.data.freshness.reason, 'generator_changed');
  const inspected = await request('GET', '/readme?freshness=tracked&includeStale=true'); assert.equal(inspected.status, 200);
  assert.equal(inspected.data.generatorVersion, 'readme:s5a-1'); assert.deepEqual(inspected.data.gettingStarted, oldSnapshot.payload.getting_started);
  assert.equal(inspected.data.inspectionOnly, true);
  assert.equal((await request('GET', '/readme/markdown')).status, 409);
  assert.deepEqual(db.state(), before); assert.equal(db.modelCalls.length, 0);
  assert.equal((await request('POST', '/readme')).status, 201);
  assert.deepEqual(db.generations.get(old.generationId), oldSnapshot);
  assert.equal((await resolve('readme')).metadata.generatorVersion, 'readme:hybrid-v1');
  assert.equal(db.generations.size, 2); assert.equal(db.modelCalls.length, 1); clean();
});

test('README R4 an old reviewed marker never unprotects the stale head or resurrects an older fresh generation', async t => {
  reset(); const request = await adrHttp(t); await generate('readme'); const staged = await stageReadme();
  const oldFingerprint = digest(JSON.stringify([ARTIFACT_POLICY,'readme:s5a-1',staged.evidence[0].source_text]));
  const retained = db.generations.get(staged.g.id); retained.generator_version = 'readme:s5a-1'; retained.input_fingerprint = oldFingerprint;
  changeEvidence(staged.evidence[0], g => { g.generator_version = retained.generator_version; g.input_fingerprint = oldFingerprint; });
  changeEvidence(staged.evidence[1], p => { p.apply_receipt.readme.generatorVersion = retained.generator_version; p.apply_receipt.readme.sourceFingerprint = oldFingerprint; });
  const before = db.state(), selected = await resolve('readme');
  assert.equal(selected.metadata.generationId, staged.g.id); assert.equal(selected.metadata.reason, 'generator_changed');
  const inspected = await request('GET', '/readme?freshness=tracked&includeStale=true'); assert.equal(inspected.status, 200);
  assert.equal(inspected.data.generationId, staged.g.id); assert.equal(inspected.data.generatorVersion, 'readme:s5a-1');
  const denied = await request('POST', '/readme'); assert.equal(denied.status, 409);
  assert.deepEqual(denied.data, { error: 'readme_review_required', message: 'Review a README replacement before publishing it.' });
  assert.equal((await request('GET', '/readme/markdown')).status, 409);
  assert.equal(db.modelCalls.length, 0); assert.equal(db.daily.attempts.size, 0); assert.deepEqual(db.state(), before); clean();
});

test('README R4 actual Markdown GET and HEAD bind v2 rendering without rewriting source, generation or revision', async t => {
  reset(); const request = await adrHttp(t); await generate('readme');
  const supports = ['api_contract','relational_schema','document_schema','adrs'];
  for (const kind of supports) await generate(kind);
  const primary = await resolve('readme'), before = db.state();
  const dependencies = Object.fromEntries(await Promise.all(supports.map(async kind => {
    const item = await resolve(kind); return [kind, { generationId: item.metadata.generationId, status: item.metadata.status }];
  })));
  const fingerprintInput = { generationId: primary.metadata.generationId, revision: db.map.current_revision, dependencies,
    dialect: null, renderer: rendererVersion('readme') };
  const first = await request('GET', '/readme/markdown'), head = await request('HEAD', '/readme/markdown');
  assert.equal(first.status, 200); assert.equal(head.status, 200); assert.equal(head.text, '');
  assert.equal(first.headers.get('x-mappr-render-fingerprint'), digest(JSON.stringify(fingerprintInput)));
  assert.notEqual(first.headers.get('x-mappr-render-fingerprint'), digest(JSON.stringify({ ...fingerprintInput, renderer: 's5a-1' })));
  for (const name of ['x-mappr-current-revision','x-mappr-artifact-generation','x-mappr-render-fingerprint','content-type','cache-control']) {
    assert.equal(head.headers.get(name), first.headers.get(name), name);
  }
  assert.deepEqual(db.state(), before); assert.equal(db.modelCalls.length, 0);
  await generate('api_contract'); // Equal link availability/text, new support UUID.
  const changed = await request('GET', '/readme/markdown'), after = await resolve('readme');
  assert.equal(changed.text, first.text); assert.notEqual(changed.headers.get('x-mappr-render-fingerprint'), first.headers.get('x-mappr-render-fingerprint'));
  assert.equal(after.metadata.generationId, primary.metadata.generationId); assert.equal(after.metadata.sourceFingerprint, primary.metadata.sourceFingerprint);
  assert.equal(db.map.current_revision, before.map.current_revision); assert.equal(db.modelCalls.length, 0); clean();
});

for (const invalid of ['root extension','step extension','missing command','approval']) {
  test(`README R4 real generation rejects ${invalid} without publication or successful allowance`, async t => {
    reset(); const request = await adrHttp(t); await generate('readme'); const before = db.state();
    readmeOutput = { overview: 'New prose', gettingStarted: [{ description: 'Configure your project.', command: null }] };
    if (invalid === 'root extension') readmeOutput.features = [];
    if (invalid === 'step extension') readmeOutput.gettingStarted[0].metadata = { unsupported: true };
    if (invalid === 'missing command') delete readmeOutput.gettingStarted[0].command;
    if (invalid === 'approval') readmeOutput.approved = true;
    const response = await request('POST', '/readme'); assert.equal(response.status, 502); assert.equal(response.data.error, 'readme_failed');
    assert.deepEqual(db.state(), before); assert.equal(db.daily.attempts.size, 1);
    assert.equal([...db.daily.attempts.values()][0].state, 'failed'); assert.equal(db.modelCalls.length, 1); clean();
  });
}

const apiEndpoint = (id, summary = id) => ({ id, method: 'GET', path: '/' + id, summary, featureIds: [], entityIds: [],
  access: 'public', queryParams: [], bodyFields: [], successStatus: 200, responseFields: [], errors: [] });
// Committed artifact fixtures only: this does not implement an edit/Apply writer.
function seedApiPublication(version, endpoints, origin = 'generated') {
  const old = [...db.records.values()].find(entry => entry.kind === 'api_contract' && entry.row.version === version)?.row;
  const row = old ? { ...copy(old), endpoints: copy(endpoints), updated_at: db.now().toISOString() }
    : db.seed('api_contract', { endpoints });
  row.version = version;
  const parent = row.generation_id, id = randomUUID(); row.generation_id = id;
  const { generation_id: unused, ...record } = row;
  db.records.set(row.id, { kind: 'api_contract', row });
  db.generations.set(id, { id, map_id: mapId, artifact_type: 'api_contract', storage_key: String(version), origin,
    source_revision: db.map.current_revision, input_fingerprint: inputFingerprint('api_contract', JSON.stringify(db.map.data)),
    generator_version: 'api_contract:s5a-1', dependency_policy: ARTIFACT_POLICY, payload_fingerprint: digest(JSON.stringify(record)),
    payload: copy(record), parent_id: parent, published_at: db.now().toISOString() });
  return row;
}

test('S4K B1 normal API regeneration binds the older tracked head, publishes at the current revision and replays once', async () => {
  reset(); const old = await generate('api_contract', { endpoints: [apiEndpoint('original')] });
  db.change(() => {}); // Identical canonical JSON at a new coherent map revision.
  const source = await captureArtifactSource(mapId, owner, 'api_contract'), before = db.state();
  assert.equal(source.revision, 2); assert.equal(source.slotToken, null); assert.ok(source.headToken);
  assert.equal((await resolve('api_contract')).metadata.generationId, old.generationId);
  const result = await publishArtifact(source, owner, write(source, { endpoints: [apiEndpoint('replacement')] }));
  assert.equal(result.version, 2); assert.deepEqual(result.endpoints, [apiEndpoint('replacement')]);
  const current = await resolve('api_contract'); assert.equal(current.metadata.generationId, source.generationId);
  assert.equal(current.metadata.sourceRevision, 2); assert.equal(current.metadata.status, 'fresh');
  assert.equal(current.metadata.reason, 'inputs_unchanged'); assert.equal(db.records.size, 2);
  assert.deepEqual(db.map, before.map); assert.deepEqual(db.history, before.history); assert.equal(db.usage.length, before.usage.length + 1);
  const committed = db.state();
  const replay = await publishArtifact(source, owner, async () => { assert.fail('Replay must not publish or charge'); });
  assert.deepEqual(replay.endpoints, result.endpoints); assert.deepEqual(db.state(), committed); clean();
});

test('S4K B1 simultaneous API regenerations retain same-slot CAS with one winning generation and usage write', async () => {
  reset(); const value = { endpoints: [apiEndpoint('same-content')] }; await generate('api_contract', value);
  const a = await captureArtifactSource(mapId, owner, 'api_contract'), b = await captureArtifactSource(mapId, owner, 'api_contract');
  assert.equal(a.headToken, b.headToken); assert.equal(a.slotToken, b.slotToken);
  const outcomes = await Promise.allSettled([publishArtifact(a, owner, write(a, value)), publishArtifact(b, owner, write(b, value))]);
  assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1);
  assert.equal(outcomes.find(outcome => outcome.status === 'rejected').reason.code, 'artifact_publication_conflict');
  assert.equal(db.usage.length, 2); assert.equal(db.history.length, 1); assert.equal(db.generations.size, 2);
  const current = await resolve('api_contract'); assert.equal(current.metadata.status, 'fresh');
  assert.ok([a.generationId, b.generationId].includes(current.metadata.generationId)); clean();
});

test('S4K B1 API head CAS detects generation-only and content-only changes outside the captured version slot', async t => {
  for (const change of ['generation', 'content']) await t.test(change, async () => {
    reset(); const head = seedApiPublication(1, [apiEndpoint('original')]); db.change(() => {});
    const source = await captureArtifactSource(mapId, owner, 'api_contract'); assert.equal(source.slotToken, null);
    if (change === 'generation') {
      const old = db.generations.get(head.generation_id), id = randomUUID();
      head.generation_id = id;
      db.generations.set(id, { ...copy(old), id, parent_id: old.id, published_at: db.now().toISOString() });
    } else head.endpoints[0].summary = 'Out-of-band changed content, same generation UUID';
    const before = db.state(); let writes = 0;
    await failure(() => publishArtifact(source, owner, async () => { writes++; }), 'artifact_publication_conflict');
    assert.equal(writes, 0); assert.deepEqual(db.state(), before); assert.equal(db.map.current_revision, source.revision); clean();
  });
});

test('S4K B1 API revision check rejects pending generation even when canonical inputs are unchanged', async () => {
  reset(); await generate('api_contract'); const source = await captureArtifactSource(mapId, owner, 'api_contract');
  db.change(() => {}); assert.deepEqual(db.map.data, source.system); const before = db.state();
  await failure(() => publishArtifact(source, owner, async () => { assert.fail('Obsolete generation must not write'); }), 'artifact_source_changed');
  assert.deepEqual(db.state(), before); assert.equal((await resolve('api_contract')).metadata.status, 'fresh'); clean();
});

test('S4K B1 pending API generation rechecks revision after waiting for a simulated R+1 edit transaction', async () => {
  reset(); const old = seedApiPublication(1, [apiEndpoint('original')]);
  const source = await captureArtifactSource(mapId, owner, 'api_contract'), oldSlot = copy(old);
  const blocker = await db.connect(); await blocker.query('BEGIN'); await blocker.query('/* artifacts:lock */ SELECT id FROM maps WHERE id=$1 FOR UPDATE', [mapId]);
  const entered = deferred(), lock = db.lock.bind(db); db.lock = async tx => { entered.resolve(); return lock(tx); };
  const pending = publishArtifact(source, owner, async () => { assert.fail('Pending generation cannot overwrite the committed edit'); });
  const rejected = failure(() => pending, 'artifact_source_changed');
  await entered.promise;
  // Synthetic committed R+1 edit evidence, with unchanged MapprSystem. No Apply implementation.
  db.change(() => {}); const edited = seedApiPublication(2, [apiEndpoint('approved-edit')], 'review_edit');
  await blocker.query('COMMIT'); blocker.release(); const before = db.state();
  await rejected;
  assert.deepEqual(db.state(), before); assert.deepEqual(db.records.get(old.id).row, oldSlot);
  const current = await resolve('api_contract'); assert.equal(current.metadata.generationId, edited.generation_id);
  assert.deepEqual(current.row.record.endpoints, [apiEndpoint('approved-edit')]); assert.equal(current.metadata.status, 'fresh'); clean();
});

test('S4K B1 API slot CAS still rejects a modified stale target when the older fresh tracked head is unchanged', async () => {
  reset(); seedApiPublication(1, [apiEndpoint('fresh-head')]); db.change(() => {});
  const stale = db.seed('api_contract', { endpoints: [apiEndpoint('stale-slot')] });
  const source = await captureArtifactSource(mapId, owner, 'api_contract'); assert.ok(source.slotToken); assert.ok(source.headToken);
  assert.equal((await resolve('api_contract')).row.record.version, 1);
  stale.endpoints[0].summary = 'Changed stale slot'; const before = db.state();
  await failure(() => publishArtifact(source, owner, async () => { assert.fail('Slot CAS cannot be bypassed'); }), 'artifact_publication_conflict');
  assert.equal((await resolve('api_contract')).row.record.version, 1); assert.deepEqual(db.state(), before); clean();
});

test('S4K B1 API replay cannot return an older slot after another tracked head replaces it at the same revision', async () => {
  reset(); seedApiPublication(1, [apiEndpoint('old')]); db.change(() => {});
  const source = await generate('api_contract', { endpoints: [apiEndpoint('published-at-two')] });
  // Later publication in a different slot, without increasing its version number.
  const replacement = seedApiPublication(1, [apiEndpoint('later-head')]); const before = db.state();
  assert.equal((await resolve('api_contract')).metadata.generationId, replacement.generation_id);
  await failure(() => publishArtifact(source, owner, async () => { assert.fail('Obsolete replay cannot write'); }), 'artifact_publication_conflict');
  assert.deepEqual(db.state(), before); clean();
});

test('S4K B1 missing API head capture metadata fails closed', async () => {
  reset(); const source = await captureArtifactSource(mapId, owner, 'api_contract'); assert.equal(source.headToken, null);
  delete source.headToken; const before = db.state();
  await failure(() => publishArtifact(source, owner, async () => { assert.fail('Unbound source cannot publish'); }), 'artifact_publication_conflict');
  assert.deepEqual(db.state(), before); clean();
});

test('all ten types preserve legacy rows and gain explicit source/payload provenance on new publication', async t => {
  for (const kind of artifactTypes) await t.test(kind, async () => {
    reset(); const legacy = db.seed(kind, payload(kind)), original = copy(legacy), oldHistory = copy(db.history), oldMap = copy(db.map);
    const missingSource = await resolve(kind); assert.equal(missingSource.metadata.status, 'stale'); assert.equal(missingSource.metadata.reason, 'provenance_unknown');
    const source = await generate(kind); const fresh = await resolve(kind);
    assert.equal(fresh.metadata.status, 'fresh'); assert.equal(fresh.metadata.sourceRevision, 1); assert.equal(fresh.metadata.generationId, source.generationId);
    assert.equal(db.generations.size, 2); const archive = [...db.generations.values()].find(g => g.origin === 'legacy');
    const { generation_id: unused, ...oldPayload } = original; assert.deepEqual(archive.payload, oldPayload); assert.equal(archive.source_revision, null);
    assert.deepEqual(db.map, oldMap); assert.deepEqual(db.history, oldHistory); assert.equal(db.usage.length, 1); clean();
  });
});

test('source/dependency changes during pending generation reject unsafe publication, preserving old records/usage', async t => {
  for (const [kind, edit] of [['readme', data => data.product.summary = 'Changed'], ['api_contract', data => data.features.push({ id: 'x', name: 'x', description: 'x', relatedUsers: [], dependsOn: [] })],
    ['relational_schema', data => data.dataModel.entities.push({ id: 'e', name: 'Entity', fields: [] })], ['document_schema', data => data.dataModel.relations.push({ from: 'e', to: 'e', type: 'one-to-one' })],
    ['adrs', data => data.architecture.nodes.push({ id: 'api', label: 'API', type: 'service', description: 'API' })], ['env_vars', data => data.techStack.push({ category: 'DB', choice: 'PG', rationale: 'Fixture' })],
    ['deployment', data => data.architecture.edges.push({ from: 'a', to: 'b' })]]) await t.test(kind, async () => {
    reset(); db.seed(kind, payload(kind)); const source = await captureArtifactSource(mapId, owner, kind); clean();
    const original = copy(db.records); db.change(edit);
    await failure(() => publishArtifact(source, owner, write(source)), 'artifact_source_changed');
    assert.deepEqual(db.records, original); assert.equal(db.generations.size, 0); assert.equal(db.usage.length, 0); clean();
  });
  reset(); const captured = await captureArtifactSource(mapId, owner, 'adrs'); db.map.anon_id = other;
  await failure(() => publishArtifact(captured, owner, write(captured)), 'not_found');
  assert.equal(db.records.size, 0); assert.equal(db.usage.length, 0); clean();
});

test('selective artifacts survive unrelated revisions, but relevant changes and generator/payload drift are stale', async () => {
  reset(); await generate('relational_schema'); const schema = await captureArtifactSource(mapId, owner, 'relational_schema');
  db.change(data => data.product.summary = 'New summary'); const before = db.state();
  await failure(() => publishArtifact(schema, owner, async () => assert.fail('R6 rejects an obsolete pending generation')), 'artifact_source_changed');
  assert.deepEqual(db.state(), before); const kept = await resolve('relational_schema');
  assert.equal(kept.metadata.status, 'fresh'); assert.equal(kept.metadata.sourceRevision, 1); assert.equal(kept.metadata.currentRevision, 2);
  db.change(data => data.dataModel.entities.push({ id: 'entity', name: 'Entity', fields: [] })); assert.equal((await resolve('relational_schema')).metadata.reason, 'source_changed');
  reset(); const source = await generate('env_vars'); db.change(data => data.meta.productName = 'New title');
  assert.equal((await resolve('env_vars')).metadata.status, 'fresh');
  db.generations.get(source.generationId).generator_version = 'obsolete'; assert.equal((await resolve('env_vars')).metadata.reason, 'generator_changed');
  db.generations.get(source.generationId).generator_version = 'env_vars:s5a-1'; [...db.records.values()][0].row.vars.push({ unexpected: 'outside writer' });
  assert.equal((await resolve('env_vars')).metadata.reason, 'payload_changed'); clean();
});

test('simultaneous same-slot publications have one winner; same work replay never duplicates history or usage', async () => {
  reset(); const a = await captureArtifactSource(mapId, owner, 'readme'), b = await captureArtifactSource(mapId, owner, 'readme');
  const outcomes = await Promise.allSettled([publishArtifact(a, owner, write(a)), publishArtifact(b, owner, write(b))]);
  assert.equal(outcomes.filter(x => x.status === 'fulfilled').length, 1); assert.equal(outcomes.find(x => x.status === 'rejected').reason.code, 'artifact_publication_conflict');
  const winner = (await resolve('readme')).metadata.generationId === a.generationId ? a : b;
  const count = db.generations.size; await publishArtifact(winner, owner, async () => { throw new Error('Replay cannot write'); });
  assert.equal(db.generations.size, count); assert.equal(db.usage.length, 1); clean();
});

test('publication rollback and uncertain acknowledgement preserve atomic provenance/projection/usage', async t => {
  for (const stage of ['artifact','usage','provenance','attach','commit']) await t.test(stage, async () => {
    reset(); const source = await captureArtifactSource(mapId, owner, 'readme'); db.failAt = stage;
    await assert.rejects(() => publishArtifact(source, owner, write(source))); assert.equal(db.records.size, 0); assert.equal(db.generations.size, 0); assert.equal(db.usage.length, 0); clean();
  });
  reset(); const source = await captureArtifactSource(mapId, owner, 'readme'); db.uncertainCommit = true;
  await assert.rejects(() => publishArtifact(source, owner, write(source))); assert.equal(db.usage.length, 1);
  await publishArtifact(source, owner, async () => { throw new Error('Must replay'); }); assert.equal(db.usage.length, 1); clean();
});

test('review edits preserve known source, never promote legacy/stale output, and conflict with pending regeneration', async () => {
  reset(); const finding = { id: 'finding', dismissed: false }; await generate('critique', { findings: [finding] });
  const pending = await captureArtifactSource(mapId, owner, 'critique'); db.change(data => data.product.summary = 'Changed source');
  await editReviewArtifact(mapId, owner, 'critique', async client => (await client.query('UPDATE architecture_reviews SET findings=fixture WHERE map_id=$1', [mapId, true, 'finding'])).rows[0]);
  assert.equal((await resolve('critique')).metadata.reason, 'source_changed'); assert.equal(db.usage.length, 1);
  const editGeneration = [...db.generations.values()].find(g => g.origin === 'review_edit'); assert.equal(editGeneration.source_revision, 1);
  await failure(() => publishArtifact(pending, owner, write(pending)), 'artifact_source_changed');
  reset(); db.seed('requirements', { findings: [finding] }); const capture = await captureArtifactSource(mapId, owner, 'requirements');
  await editReviewArtifact(mapId, owner, 'requirements', async client => (await client.query('UPDATE missing_requirement_reviews SET findings=fixture WHERE map_id=$1', [mapId, true, 'finding'])).rows[0]);
  assert.equal((await resolve('requirements')).metadata.reason, 'provenance_unknown'); assert.equal(db.usage.length, 0);
  await failure(() => publishArtifact(capture, owner, write(capture)), 'artifact_publication_conflict'); clean();
});

test('S4 resolver predicts selective impacts from the actual candidate and never rewrites provenance', async () => {
  reset(); await generate('readme'); await generate('relational_schema'); const before = copy(db.generations);
  const candidate = copy(system); candidate.product.summary = 'Proposed summary';
  const prediction = await withArtifactSnapshot(mapId, client => conservativeArtifacts(client, mapId, JSON.stringify(candidate), 2));
  assert.equal(prediction.artifactImpacts.find(x => x.artifactType === 'readme').action, 'invalidate');
  assert.equal(prediction.artifactImpacts.find(x => x.artifactType === 'relational_schema').action, 'retain');
  assert.equal(prediction.artifactFreshness.api_contract.status, 'missing'); assert.deepEqual(db.generations, before);
  assert.throws(assertChangesAvailable, e => e.code === 'feature_disabled'); clean();
});

test('S4F actual Architecture candidate invalidates full/tech-architecture artifacts and retains unchanged database schemas',async()=>{
 reset();for(const kind of Object.keys(tables))await generate(kind);
 const {architectureCandidate}=await import('../../src/services/changes/architecture.ts');
 const candidate=architectureCandidate(system,{operations:[{op:'upsert_item',collection:'architecture.nodes',value:{id:'api',label:'API',type:'service',description:'API service'}}]},
  {activeView:'architecture',selectedTarget:null}).candidate;
 const records=copy(db.records),generations=copy(db.generations),usage=copy(db.usage);
 const predicted=await withArtifactSnapshot(mapId,client=>conservativeArtifacts(client,mapId,JSON.stringify(candidate),2));
 for(const impact of predicted.artifactImpacts)assert.equal(impact.action,['relational_schema','document_schema'].includes(impact.artifactType)?'retain':'invalidate',impact.artifactType);
 db.change(data=>{data.architecture=candidate.architecture});
 for(const kind of Object.keys(tables))assert.equal((await resolve(kind)).metadata.status,['relational_schema','document_schema'].includes(kind)?'fresh':'stale',kind);
 assert.deepEqual(db.records,records);assert.deepEqual(db.generations,generations);assert.deepEqual(db.usage,usage);clean();
});

test('S4G Tech Stack replacement/removal invalidates dependent artifacts without rewriting references, payloads or provenance', async () => {
  reset(); db.change(data => { data.techStack = [
    { category: 'Database', choice: 'PostgreSQL', rationale: 'Relational persistence' },
    { category: 'Frontend', choice: 'React', rationale: 'UI components' },
  ]; });
  for (const kind of artifactTypes) await generate(kind);
  const { techStackCandidate } = await import('../../src/services/changes/techStack.ts');
  const candidate = techStackCandidate(db.map.data, { operations: [
    { op: 'upsert_item', collection: 'techStack', value: { category: 'Database', choice: 'SQLite', rationale: 'Embedded persistence' } },
    { op: 'remove_item', collection: 'techStack', key: 'Frontend' },
  ] }, { activeView: 'tech-stack', selectedTarget: null }).candidate;
  const records = copy(db.records), generations = copy(db.generations), usage = copy(db.usage);
  const predicted = await withArtifactSnapshot(mapId, client => conservativeArtifacts(client, mapId, JSON.stringify(candidate), 3));
  for (const impact of predicted.artifactImpacts) assert.equal(impact.action,
    ['relational_schema', 'document_schema'].includes(impact.artifactType) ? 'retain' : 'invalidate', impact.artifactType);
  db.change(data => { data.techStack = candidate.techStack; });
  for (const kind of artifactTypes) assert.equal((await resolve(kind)).metadata.status,
    ['relational_schema', 'document_schema'].includes(kind) ? 'fresh' : 'stale', kind);
  assert.deepEqual(db.records, records); assert.deepEqual(db.generations, generations); assert.deepEqual(db.usage, usage); clean();
});

test('S4H canonical Database edits invalidate generated schemas and full-system artifacts while preserving tech-architecture provenance', async () => {
  reset(); db.change(data => { data.dataModel = { entities: [{ id: 'user', name: 'User', fields: [{ name: 'id', type: 'uuid' }] }], relations: [] }; });
  for (const kind of artifactTypes) await generate(kind);
  const { databaseCandidate } = await import('../../src/services/changes/database.ts');
  const candidate = databaseCandidate(db.map.data, { operations: [{ op: 'upsert_item', collection: 'dataModel.entities', value: {
    id: 'user', name: 'User', fields: [{ name: 'id', type: 'uuid' }, { name: 'email', type: 'string' }] } }] }, { activeView: 'database', selectedTarget: null }).candidate;
  const records = copy(db.records), generations = copy(db.generations), usage = copy(db.usage), retained = ['adrs', 'env_vars', 'deployment'];
  const predicted = await withArtifactSnapshot(mapId, client => conservativeArtifacts(client, mapId, JSON.stringify(candidate), 3));
  for (const impact of predicted.artifactImpacts) assert.equal(impact.action, retained.includes(impact.artifactType) ? 'retain' : 'invalidate', impact.artifactType);
  db.change(data => { data.dataModel = candidate.dataModel; });
  for (const kind of artifactTypes) assert.equal((await resolve(kind)).metadata.status, retained.includes(kind) ? 'fresh' : 'stale', kind);
  assert.deepEqual(db.records, records); assert.deepEqual(db.generations, generations); assert.deepEqual(db.usage, usage); clean();
});

test('S4I Design System edits invalidate full-system artifacts and retain proven data-model/tech-architecture outputs', async () => {
  reset(); for (const kind of artifactTypes) await generate(kind);
  const { designSystemCandidate } = await import('../../src/services/changes/designSystem.ts');
  const candidate = designSystemCandidate(db.map.data, { operations: [
    { op: 'upsert_item', collection: 'designSystem.colors', value: { token: 'primary', value: '#008800' } },
    { op: 'upsert_item', collection: 'designSystem.components', value: { name: 'Card', description: 'Content container.' } },
  ] }, { activeView: 'design-system', selectedTarget: null }).candidate;
  const records = copy(db.records), generations = copy(db.generations), usage = copy(db.usage);
  const retained = ['relational_schema', 'document_schema', 'adrs', 'env_vars', 'deployment'];
  const predicted = await withArtifactSnapshot(mapId, client => conservativeArtifacts(client, mapId, JSON.stringify(candidate), 2));
  for (const impact of predicted.artifactImpacts) assert.equal(impact.action, retained.includes(impact.artifactType) ? 'retain' : 'invalidate', impact.artifactType);
  db.change(data => { data.designSystem = candidate.designSystem; });
  for (const kind of artifactTypes) assert.equal((await resolve(kind)).metadata.status, retained.includes(kind) ? 'fresh' : 'stale', kind);
  assert.deepEqual(db.records, records); assert.deepEqual(db.generations, generations); assert.deepEqual(db.usage, usage); clean();
});

test('S4J Development Plan changes invalidate full-system artifacts and preserve narrow dependency provenance', async () => {
  reset(); for (const kind of artifactTypes) await generate(kind);
  const { developmentPlanCandidate } = await import('../../src/services/changes/developmentPlan.ts');
  const candidate = developmentPlanCandidate(db.map.data, { operations: [{ op: 'upsert_item', collection: 'developmentPlan',
    value: { phase: 1, title: 'Setup', items: [{ description: 'Configure CI', relatedFeatures: [] }] } }] }, { activeView: 'development_plan', selectedTarget: null }).candidate;
  const records = copy(db.records), generations = copy(db.generations), usage = copy(db.usage), retained = ['relational_schema', 'document_schema', 'adrs', 'env_vars', 'deployment'];
  const predicted = await withArtifactSnapshot(mapId, client => conservativeArtifacts(client, mapId, JSON.stringify(candidate), 2));
  for (const impact of predicted.artifactImpacts) assert.equal(impact.action, retained.includes(impact.artifactType) ? 'retain' : 'invalidate', impact.artifactType);
  db.change(data => { data.developmentPlan = candidate.developmentPlan; });
  for (const kind of artifactTypes) assert.equal((await resolve(kind)).metadata.status, retained.includes(kind) ? 'fresh' : 'stale', kind);
  assert.deepEqual(db.records, records); assert.deepEqual(db.generations, generations); assert.deepEqual(db.usage, usage); clean();
});

test('HTTP tracked/legacy reads, owner inspection, all six export protections and real route publication', async t => {
  reset(); const server = createApp().listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const port = server.address().port;
  const cookie = id => `mappr_anon=${id}.${createHmac('sha256', process.env.COOKIE_SECRET).update(id).digest('hex')}`;
  async function request(method, path, { actor, body } = {}) {
    const text = body === undefined ? undefined : JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, path, method, headers: { Origin: process.env.FRONTEND_ORIGIN,
        ...(actor ? { Cookie: cookie(actor) } : {}), ...(text ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) } : {}) } }, res => {
        const parts = []; res.on('data', x => parts.push(x)); res.on('error', reject); res.on('end', () => {
          const text = Buffer.concat(parts).toString(); resolve({ status: res.statusCode, headers: res.headers, text,
            data: res.headers['content-type']?.includes('application/json') && text ? JSON.parse(text) : null });
        });
      }); req.setTimeout(10000, () => req.destroy(new Error('Local-only HTTP timeout'))); req.on('error', reject); req.end(text);
    });
  }
  for (const kind of artifactTypes) {
    db.seed(kind, payload(kind)); const path = `/maps/${mapId}/${ARTIFACTS[kind].route}`;
    const legacy = await request('GET', path); assert.equal(legacy.status, 200); assert.equal(legacy.data.isCurrent, false); assert.equal(legacy.data.readMode, 'legacy');
    const tracked = await request('GET', path + '?freshness=tracked'); assert.equal(tracked.status, 409); assert.equal(tracked.data.error, 'artifact_stale');
    assert.equal(Object.keys(ARTIFACTS[kind].fields).some(f => Object.hasOwn(tracked.data, f)), false);
    assert.equal((await request('GET', path + '?freshness=tracked&includeStale=true')).status, 401);
    assert.equal((await request('GET', path + '?freshness=tracked&includeStale=true', { actor: other })).status, 404);
    const saved = await request('GET', path + '?freshness=tracked&includeStale=true', { actor: owner });
    assert.equal(saved.status, 200); assert.equal(saved.data.inspectionOnly, true); assert.equal(saved.data.sourceRevision, null);
    assert.equal(saved.headers['cache-control'], 'no-store');
    if (ARTIFACT_EXPORTS[kind]) {
      const exportPath = path + '/' + ARTIFACT_EXPORTS[kind] + (kind === 'relational_schema' ? '?dialect=postgres' : '');
      assert.equal((await request('GET', exportPath)).status, 409);
      const alternateCase = exportPath.split('?')[0].toUpperCase() + (kind === 'relational_schema' ? '?dialect=postgres' : '');
      assert.equal((await request('GET', alternateCase)).status, 409);
      assert.equal((await request('HEAD', alternateCase)).status, 409);
      assert.equal((await request('GET', exportPath + (exportPath.includes('?') ? '&' : '?') + 'includeStale=true')).status, 400);
    }
    for (const actor of [undefined, other]) {
      const refused = await request('POST', path, { actor, body: {} }); assert.equal(refused.status, actor ? 404 : 401);
    }
    const posted = await request('POST', path, { actor: owner, body: {} }); assert.equal(posted.status, 201, kind + ': ' + posted.text);
    const fresh = await request('GET', path + '?freshness=tracked'); assert.equal(fresh.status, 200); assert.equal(fresh.data.isCurrent, true);
    assert.equal(fresh.data.sourceRevision, 1); assert.ok(fresh.data.generationId); assert.equal(fresh.headers['x-mappr-current-revision'], '1');
    if (ARTIFACT_EXPORTS[kind]) {
      const exportPath = path + '/' + ARTIFACT_EXPORTS[kind] + (kind === 'relational_schema' ? '?dialect=postgres' : '');
      const exported = await request('GET', exportPath); assert.equal(exported.status, 200, kind + ': ' + exported.text);
      assert.ok(exported.headers['x-mappr-render-fingerprint']);
    }
  }
  assert.equal(db.modelCalls.length, 10); assert.equal(db.usage.length, 10);
  assert.equal(db.quotaCalls, 10);
  const entered = deferred(), release = deferred();
  modelHook = async config => { if (config.groqSchemaName === 'readme') { entered.resolve(); await release.promise; } };
  const pending = request('POST', `/maps/${mapId}/readme`, { actor: owner, body: {} });
  await entered.promise; clean(); // The HTTP generator holds no DB lease or map lock.
  const oldReadme = copy([...db.records.values()].find(e => e.kind === 'readme'));
  db.change(data => data.product.summary = 'New canonical summary'); release.resolve();
  const deniedPublication = await pending; assert.equal(deniedPublication.status, 409); assert.equal(deniedPublication.data.error, 'artifact_source_changed');
  assert.deepEqual([...db.records.values()].find(e => e.kind === 'readme'), oldReadme); assert.equal(db.usage.length, 10); modelHook = null;
  const stale = await request('GET', `/maps/${mapId}/readme?freshness=tracked`); assert.equal(stale.status, 409); assert.equal(stale.data.freshness.reason, 'source_changed');
  const inspected = await request('GET', `/maps/${mapId}/readme?freshness=tracked&includeStale=true`, { actor: owner });
  assert.equal(inspected.status, 200); assert.equal(inspected.data.isCurrent, false); assert.equal(inspected.data.currentRevision, 2);
  assert.equal((await request('GET', `/maps/${mapId}/relational-schema?freshness=tracked`)).data.sourceRevision, 1);
  assert.equal((await request('GET', `/maps/${mapId}/relational-schema`)).status, 404); // legacy version-key selection preserved
  assert.equal((await request('GET', `/maps/${mapId}/api-contract?includeStale=true`)).status, 400);
  db.provenanceSchema = false;
  assert.equal((await request('GET', `/maps/${mapId}/adrs/markdown`)).status, 503); clean();
});

test('composite exports omit stale dependencies and read one coherent snapshot even as dependencies regenerate', async () => {
  reset(); await generate('readme'); await generate('deployment'); db.seed('env_vars', { vars: [{ name: 'OLD_VALUE', description: 'Legacy', required: true, secret: false, placeholder: 'old', nodeId: null, techStackCategory: null }] });
  const server = createApp().listen(0, '127.0.0.1'); await once(server, 'listening');
  try {
    const base = `http://127.0.0.1:${server.address().port}/maps/${mapId}`;
    const beforeCalls = db.modelCalls.length;
    const deployment = await fetch(base + '/deployment/markdown'); const text = await deployment.text();
    assert.equal(deployment.status, 200); assert.match(text, /Optional generated artifacts omitted/); assert.doesNotMatch(text, /OLD_VALUE/);
    const readme = await fetch(base + '/readme/markdown'); const beforeFingerprint = readme.headers.get('x-mappr-render-fingerprint');
    assert.match(await readme.text(), /Optional generated artifacts omitted/);
    await generate('api_contract');
    const changed = await fetch(base + '/readme/markdown'); assert.equal(changed.status, 200);
    assert.notEqual(changed.headers.get('x-mappr-render-fingerprint'), beforeFingerprint);
    let changedDuringRead = false;
    db.onRows = async (kind, tx) => { if (kind === 'env_vars' && tx.snapshot && !changedDuringRead) { changedDuringRead = true; db.change(data => data.meta.productName = 'After snapshot title'); } };
    const coherent = await fetch(base + '/deployment/markdown'); const coherentText = await coherent.text();
    assert.equal(coherent.status, 200); assert.match(coherentText, /Original fixture/); assert.doesNotMatch(coherentText, /After snapshot title/);
    assert.equal(coherent.headers.get('x-mappr-current-revision'), '1'); assert.equal(db.modelCalls.length, beforeCalls); clean();
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('complete real export inventory is guarded and migration stays additive with no data backfill', () => {
  const routes = new URL('../../src/routes/', import.meta.url);
  const actual = readdirSync(routes).flatMap(name => [...readFileSync(new URL(name, routes), 'utf8').matchAll(/router\.get\('\/maps\/:id\/([^']+)'/g)]
    .map(m => m[1])).filter(path => /\/(?:sql|script|file|markdown)$/.test(path)).sort();
  assert.deepEqual(actual, Object.entries(ARTIFACT_EXPORTS).map(([kind, suffix]) => ARTIFACTS[kind].route + '/' + suffix).sort());
  for (const file of ['apiContract','relationalSchema','documentSchema','readme','adr','envVars','deployment','critique','requirements','traceability']) {
    const source = readFileSync(new URL(file + '.ts', routes), 'utf8');
    assert.match(source, /await captureArtifactSource/); assert.match(source, /await publishArtifact/);
    assert.doesNotMatch(source, /pool\.connect\(/);
  }
  const sql = readFileSync(new URL('../../src/db/migrations/015_artifact_provenance.sql', import.meta.url), 'utf8').replace(/--[^\r\n]*/g, '');
  assert.match(sql, /CREATE TABLE public\.artifact_generations/); assert.equal([...sql.matchAll(/ADD COLUMN generation_id uuid/g)].length, 10);
  assert.match(sql, /ALTER TABLE public\.artifact_generations ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON public\.artifact_generations FROM PUBLIC/);
  assert.match(sql, /ARRAY\['anon','authenticated'\]/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.artifact_generations FROM %I/);
  assert.match(sql, /pg_catalog\.has_table_privilege/);
  assert.match(sql, /SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN/);
  assert.match(sql, /ERRCODE='42501'/);
  assert.doesNotMatch(sql, /CREATE POLICY|FORCE ROW LEVEL SECURITY|ALTER DEFAULT PRIVILEGES|GRANT\b/);
  assert.doesNotMatch(sql, /(?:^|;)\s*(?:UPDATE|INSERT|DELETE|DROP|TRUNCATE)\b/im);
  assert.doesNotMatch(sql, /ALTER TABLE public\.maps|ALTER TABLE public\.map_versions/);
});

async function allowanceHttp(t) {
  process.env.MAPPR_DAILY_ADMISSION_ENABLED='true';
  t.after(()=>{delete process.env.MAPPR_DAILY_ADMISSION_ENABLED;modelHook=null;});
  const server=createApp().listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(done=>server.close(done));});
  return async(kind,actor=owner)=>{
    const cookie=`mappr_anon=${actor}.${createHmac('sha256',process.env.COOKIE_SECRET).update(actor).digest('hex')}`;
    const response=await fetch(`http://127.0.0.1:${server.address().port}/maps/${mapId}/${ARTIFACTS[kind].route}`,{
      method:'POST',headers:{Cookie:cookie,Origin:process.env.FRONTEND_ORIGIN,'Content-Type':'application/json'},body:'{}',
    });return {status:response.status,data:await response.json()};
  };
}
test('S4K B1 real API generation route retains its response and releases losing daily holds on revision/head conflicts', async t => {
  const post = await allowanceHttp(t);
  reset(); const success = await post('api_contract'); assert.equal(success.status, 201);
  assert.deepEqual(Object.keys(success.data).sort(), ['createdAt','endpoints','mapId','updatedAt','version']);
  assert.equal(success.data.mapId, mapId); assert.equal(success.data.version, 1); assert.deepEqual(success.data.endpoints, []);
  assert.ok(Number.isFinite(Date.parse(success.data.createdAt))); assert.ok(Number.isFinite(Date.parse(success.data.updatedAt)));
  assert.equal(db.usage.length, 1); assert.equal((await resolve('api_contract')).metadata.status, 'fresh'); clean();
  for (const change of ['revision', 'head']) await t.test(change, async () => {
    reset(); let before;
    modelHook = async () => {
      clean(); assert.equal(db.daily.locks.size, 0);
      if (change === 'revision') db.change(() => {});
      else seedApiPublication(1, [apiEndpoint('concurrent-publication')]);
      before = db.state();
    };
    const response = await post('api_contract'); assert.equal(response.status, 409);
    assert.equal(response.data.error, change === 'revision' ? 'artifact_source_changed' : 'artifact_publication_conflict');
    assert.deepEqual(db.state(), before); assert.equal(db.usage.length, 0);
    assert.equal([...db.daily.attempts.values()][0].state, 'failed');
    assert.equal(db.daily.locks.size, 0); assert.equal(db.modelCalls.length, 1); clean();
  });
});
test('S4D all ten real artifact POSTs reserve and atomically settle shared daily units',async t=>{
  const post=await allowanceHttp(t);
  for(const kind of artifactTypes)await t.test(kind,async()=>{
    reset();modelHook=async()=>{clean();assert.equal(db.daily.locks.size,0,'No quota locks during provider');};
    const oldMap=copy(db.map),oldHistory=copy(db.history);
    assert.equal((await post(kind)).status,201);assert.equal(db.usage.length,1);assert.equal(db.daily.attempts.size,1);
    assert.equal([...db.daily.attempts.values()][0].state,'succeeded');assert.equal([...db.daily.attempts.values()][0].operation,kind);
    assert.equal(db.quotaCalls,0,'Serialized admission replaces the advisory precheck');assert.equal((await resolve(kind)).metadata.status,'fresh');
    assert.deepEqual(db.map,oldMap);assert.deepEqual(db.history,oldHistory);
    assert.equal((await post(kind)).status,201);const denied=await post(kind);
    assert.equal(denied.status,429);assert.equal(denied.data.error,'daily_limit_exceeded');assert.equal(db.modelCalls.length,2);assert.equal(db.usage.length,2);clean();
  });
});
test('S4D artifact source and same-slot conflicts release losing holds without successful usage',async t=>{
  reset();const post=await allowanceHttp(t);modelHook=async()=>db.change(data=>data.product.summary='Changed while generating');
  const changed=await post('readme');assert.equal(changed.status,409);assert.equal(changed.data.error,'artifact_source_changed');
  assert.equal(db.usage.length,0);assert.equal([...db.daily.attempts.values()][0].state,'failed');
  reset();const both=deferred(),release=deferred();let entered=0;
  modelHook=async()=>{if(++entered===2)both.resolve();await release.promise;};
  const first=post('readme'),second=post('readme');await both.promise;clean();assert.equal(db.daily.locks.size,0);release.resolve();
  const results=await Promise.all([first,second]);assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  assert.equal(db.usage.length,1);assert.deepEqual([...db.daily.attempts.values()].map(a=>a.state).sort(),['failed','succeeded']);clean();
});
test('S4D artifact publication rollback and provider errors terminate holds; late workers cannot publish',async t=>{
  const post=await allowanceHttp(t),log=mock.method(console,'error',()=>{});t.after(()=>log.mock.restore());
  for(const stage of ['artifact','usage','provenance','attach','commit'])await t.test(stage,async()=>{
    reset();modelHook=async()=>{db.failAt=stage;};const response=await post('readme');assert.ok(response.status>=500);
    assert.equal(db.records.size,0);assert.equal(db.generations.size,0);assert.equal(db.usage.length,0);
    assert.equal([...db.daily.attempts.values()][0].state,'failed');clean();
  });
  reset();modelHook=async()=>{throw new Error('Private synthetic provider failure');};assert.equal((await post('readme')).status,500);
  assert.equal(db.usage.length,0);assert.equal([...db.daily.attempts.values()][0].state,'failed');
  reset();modelHook=async()=>{db.time+=181000;};const late=await post('readme');assert.equal(late.status,409);assert.equal(late.data.error,'attempt_expired');
  assert.equal(db.records.size,0);assert.equal(db.usage.length,0);assert.equal([...db.daily.attempts.values()][0].state,'failed');clean();
});
test('S4D artifact lost COMMIT retains successful usage and subsequent failure cleanup never refunds it',async t=>{
  reset();const post=await allowanceHttp(t),log=mock.method(console,'error',()=>{});t.after(()=>log.mock.restore());
  modelHook=async()=>{db.uncertainCommit=true;};assert.equal((await post('readme')).status,500);
  assert.equal(db.usage.length,1);assert.equal([...db.daily.attempts.values()][0].state,'succeeded');
  assert.equal((await resolve('readme')).metadata.status,'fresh');await new DailyAdmission(db).recoverExpired();assert.equal(db.usage.length,1);clean();
});

// R6 fixtures model committed publications, not a new schema Apply writer.
const schemaKinds = ['relational_schema','document_schema'];
function seedSchemaPublication(kind, version, value = payload(kind), origin = 'generated') {
  const old = [...db.records.values()].find(entry => entry.kind === kind && entry.row.version === version)?.row;
  const row = old ? { ...copy(old), ...copy(value), updated_at: db.now().toISOString() } : db.seed(kind, value);
  row.version = version;
  const parent = row.generation_id, id = randomUUID(); row.generation_id = id;
  const { generation_id: unused, ...record } = row;
  db.records.set(row.id, { kind, row });
  db.generations.set(id, { id, map_id: mapId, artifact_type: kind, storage_key: String(version), origin,
    source_revision: db.map.current_revision, input_fingerprint: inputFingerprint(kind, JSON.stringify(db.map.data.dataModel)),
    generator_version: `${kind}:s5a-1`, dependency_policy: ARTIFACT_POLICY, payload_fingerprint: digest(JSON.stringify(record)),
    payload: copy(record), parent_id: parent, published_at: db.now().toISOString() });
  return row;
}
for (const kind of schemaKinds) {
  test(`R6 ${kind} binds the older authoritative head, publishes coherently and replays once`, async () => {
    reset(); const old = seedSchemaPublication(kind, 1); db.change(() => {});
    const source = await captureArtifactSource(mapId, owner, kind), before = db.state();
    assert.equal(source.revision, 2); assert.equal(source.key, '2'); assert.equal(source.slotToken, null); assert.ok(source.headToken);
    assert.equal((await resolve(kind)).metadata.generationId, old.generation_id); clean();
    const result = await publishArtifact(source, owner, write(source)); assert.equal(result.version, 2);
    const fresh = await resolve(kind); assert.equal(fresh.metadata.generationId, source.generationId);
    assert.equal(fresh.metadata.sourceRevision, 2); assert.equal(fresh.metadata.status, 'fresh');
    assert.deepEqual(db.map, before.map); assert.deepEqual(db.history, before.history); assert.equal(db.usage.length, 1);
    const committed = db.state();
    await publishArtifact(source, owner, async () => assert.fail('Same work must not write or charge twice'));
    assert.deepEqual(db.state(), committed); clean();
  });
  test(`R6 ${kind} distinguishes missing, unverified-empty and verified-empty heads`, async () => {
    reset(); const missing = await captureArtifactSource(mapId, owner, kind); assert.equal(missing.headToken, null);
    db.seed(kind, payload(kind)); const legacy = await captureArtifactSource(mapId, owner, kind);
    assert.ok(legacy.headToken); assert.ok(legacy.slotToken); assert.equal((await resolve(kind)).metadata.reason, 'provenance_unknown');
    seedSchemaPublication(kind, 1); const verified = await captureArtifactSource(mapId, owner, kind);
    assert.ok(verified.headToken); assert.notEqual(verified.headToken, legacy.headToken);
    assert.equal((await resolve(kind)).metadata.status, 'fresh');
    const before = db.state(); delete verified.headToken;
    await failure(() => publishArtifact(verified, owner, async () => assert.fail('Unbound capture must fail closed')), 'artifact_publication_conflict');
    assert.deepEqual(db.state(), before); clean();
  });
  test(`R6 ${kind} concurrent publication rechecks its head after the winning map lock commits`, async () => {
    reset(); seedSchemaPublication(kind, 1);
    const a = await captureArtifactSource(mapId, owner, kind), b = await captureArtifactSource(mapId, owner, kind);
    assert.equal(a.headToken, b.headToken); assert.equal(a.slotToken, b.slotToken);
    const entered = deferred(), release = deferred(), waiting = deferred();
    const first = publishArtifact(a, owner, async client => { entered.resolve(); await release.promise; return write(a)(client); });
    await entered.promise;
    const lock = db.lock.bind(db); db.lock = async tx => { if (db.lockOwner && db.lockOwner !== tx) waiting.resolve(); return lock(tx); };
    const second = publishArtifact(b, owner, async () => assert.fail('Losing publication must not enter its writer'))
      .then(() => assert.fail('Second publication must conflict'), error => { assert.equal(error.code, 'artifact_publication_conflict'); });
    await waiting.promise; release.resolve(); await first; const committed = db.state(); await second;
    assert.deepEqual(db.state(), committed); assert.equal(db.usage.length, 1);
    assert.equal((await resolve(kind)).metadata.generationId, a.generationId); clean();
  });
  for (const edit of ['identical','unrelated','dataModel']) test(`R6 ${kind} rejects revision advance with ${edit} canonical content`, async () => {
    reset(); seedSchemaPublication(kind, 1); const source = await captureArtifactSource(mapId, owner, kind);
    db.change(data => { if (edit === 'unrelated') data.product.summary = 'Unrelated edit';
      if (edit === 'dataModel') data.dataModel.entities.push({ id: 'new', name: 'New', fields: [] }); });
    const before = db.state();
    await failure(() => publishArtifact(source, owner, async () => assert.fail('Obsolete revision cannot write')), 'artifact_source_changed');
    assert.deepEqual(db.state(), before); if (edit !== 'dataModel') assert.equal((await resolve(kind)).metadata.status, 'fresh'); clean();
  });
  for (const mutation of ['generation','content','raw-extension']) test(`R6 ${kind} cross-slot CAS detects ${mutation} identity drift with unchanged inputs`, async () => {
    reset(); const head = seedSchemaPublication(kind, 1); db.change(() => {});
    const source = await captureArtifactSource(mapId, owner, kind); assert.equal(source.slotToken, null);
    if (mutation === 'generation') {
      const old = db.generations.get(head.generation_id), id = randomUUID(); head.generation_id = id;
      db.generations.set(id, { ...copy(old), id, parent_id: old.id, published_at: db.now().toISOString() });
    } else if (mutation === 'content') head[Object.keys(payload(kind))[0]].push({ private: 'changed exact payload' });
    else head.rawExtension = { preserve: [2,1] };
    const before = db.state();
    await failure(() => publishArtifact(source, owner, async () => assert.fail('Superseded head cannot publish')), 'artifact_publication_conflict');
    assert.deepEqual(db.state(), before); clean();
  });
  test(`R6 ${kind} same-slot CAS protects a stale target even when an older fresh head stays unchanged`, async () => {
    reset(); seedSchemaPublication(kind, 1); db.change(() => {}); const stale = db.seed(kind, payload(kind));
    const source = await captureArtifactSource(mapId, owner, kind); assert.ok(source.slotToken);
    assert.equal((await resolve(kind)).row.record.version, 1); stale.privateExtension = 'modified stale slot';
    const before = db.state();
    await failure(() => publishArtifact(source, owner, async () => assert.fail('Slot CAS remains required')), 'artifact_publication_conflict');
    assert.deepEqual(db.state(), before); clean();
  });
  test(`R6 ${kind} authoritative head replacement can move to a lower version without allowing obsolete replay`, async () => {
    reset(); seedSchemaPublication(kind, 1); db.change(() => {}); const source = await generate(kind);
    const replacement = seedSchemaPublication(kind, 1), before = db.state();
    assert.equal((await resolve(kind)).metadata.generationId, replacement.generation_id);
    await failure(() => publishArtifact(source, owner, async () => assert.fail('Obsolete replay cannot republish')), 'artifact_publication_conflict');
    assert.deepEqual(db.state(), before); clean();
  });
  test(`R6 ${kind} revision is re-read after waiting for a synthetic other-mode R+1 edit lock`, async () => {
    reset(); const old = seedSchemaPublication(kind, 1), otherKind = schemaKinds.find(value => value !== kind);
    const source = await captureArtifactSource(mapId, owner, kind), oldSlot = copy(old);
    const blocker = await db.connect(); await blocker.query('BEGIN'); await blocker.query('/* artifacts:lock */ SELECT id FROM maps WHERE id=$1 FOR UPDATE', [mapId]);
    const entered = deferred(), lock = db.lock.bind(db); db.lock = async tx => { entered.resolve(); return lock(tx); };
    const pending = publishArtifact(source, owner, async () => assert.fail('Cannot publish after the map lock reveals R+1'));
    const rejected = failure(() => pending, 'artifact_source_changed'); await entered.promise;
    db.change(() => {}); const edited = seedSchemaPublication(otherKind, 2, payload(otherKind), 'review_edit');
    await blocker.query('COMMIT'); blocker.release(); const before = db.state(); await rejected;
    assert.deepEqual(db.state(), before); assert.deepEqual(db.records.get(old.id).row, oldSlot);
    assert.equal((await resolve(otherKind)).metadata.generationId, edited.generation_id); clean();
  });
  test(`R6 ${kind} real route returns unchanged generated-empty success, provenance and one usage`, async t => {
    reset(); const post = await allowanceHttp(t), before = db.state();
    modelHook = async () => { clean(); assert.equal(db.daily.locks.size, 0); };
    const response = await post(kind), field = Object.keys(payload(kind))[0]; assert.equal(response.status, 201);
    assert.deepEqual(Object.keys(response.data).sort(), ['createdAt',field,'mapId','updatedAt','version'].sort());
    assert.deepEqual(response.data[field], []); assert.equal(response.data.version, 1);
    assert.equal(response.data.mapId, mapId); assert.ok(Number.isFinite(Date.parse(response.data.createdAt)));
    const fresh = await resolve(kind), attempt = [...db.daily.attempts.values()][0];
    assert.equal(fresh.metadata.generationId, attempt.id); assert.match(attempt.id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    assert.equal(fresh.metadata.status, 'fresh'); assert.equal(fresh.metadata.generatorVersion, `${kind}:s5a-1`);
    assert.equal(db.generations.size, 1); assert.equal(db.usage.length, 1); assert.equal(attempt.state, 'succeeded');
    assert.deepEqual(db.map, before.map); assert.deepEqual(db.history, before.history); clean();
  });
  for (const conflict of ['revision','other-mode-edit','head-generation','head-content','cross-version-head']) test(`R6 ${kind} real pending route rejects ${conflict} and releases its daily hold`, async t => {
    reset(); const post = await allowanceHttp(t); seedSchemaPublication(kind, 1); db.change(() => {});
    if (conflict === 'cross-version-head') { seedSchemaPublication(kind, 2); db.change(() => {}); }
    const entered = deferred(), release = deferred();
    modelHook = async () => { clean(); assert.equal(db.daily.locks.size, 0); entered.resolve(); await release.promise; };
    const pending = post(kind); await entered.promise;
    if (conflict === 'revision' || conflict === 'other-mode-edit') {
      db.change(() => {});
      if (conflict === 'other-mode-edit') seedSchemaPublication(schemaKinds.find(value => value !== kind), db.map.current_revision, undefined, 'review_edit');
    } else if (conflict === 'head-generation') {
      const head = [...db.records.values()].find(entry => entry.kind === kind).row;
      const old = db.generations.get(head.generation_id), id = randomUUID(); head.generation_id = id;
      db.generations.set(id, { ...copy(old), id, published_at: db.now().toISOString() });
    } else if (conflict === 'head-content') [...db.records.values()].find(entry => entry.kind === kind).row.extension = 'changed content with same UUID';
    else seedSchemaPublication(kind, 1);
    const before = db.state(); release.resolve(); const response = await pending;
    assert.equal(response.status, 409); assert.deepEqual(response.data, { error: ['revision','other-mode-edit'].includes(conflict) ? 'artifact_source_changed' : 'artifact_publication_conflict' });
    assert.deepEqual(db.state(), before); assert.equal(db.usage.length, 0); assert.equal(db.modelCalls.length, 1);
    assert.equal([...db.daily.attempts.values()][0].state, 'failed'); assert.equal(db.daily.locks.size, 0); clean();
  });
  test(`R6 ${kind} two overlapping HTTP generations keep only the newer successful winner`, async t => {
    reset(); const post = await allowanceHttp(t); seedSchemaPublication(kind, 1);
    const firstEntered = deferred(), secondEntered = deferred(), firstRelease = deferred(), secondRelease = deferred(); let calls = 0;
    modelHook = async () => { clean(); assert.equal(db.daily.locks.size, 0);
      if (++calls === 1) { firstEntered.resolve(); await firstRelease.promise; } else { secondEntered.resolve(); await secondRelease.promise; } };
    const first = post(kind); await firstEntered.promise; const second = post(kind); await secondEntered.promise;
    secondRelease.resolve(); const winner = await second; assert.equal(winner.status, 201);
    const committed = db.state(), generationId = (await resolve(kind)).metadata.generationId;
    firstRelease.resolve(); const loser = await first; assert.equal(loser.status, 409); assert.equal(loser.data.error, 'artifact_publication_conflict');
    assert.deepEqual(db.state(), committed); assert.equal((await resolve(kind)).metadata.generationId, generationId);
    assert.equal(db.generations.size, 2); assert.equal(db.usage.length, 1);
    assert.deepEqual([...db.daily.attempts.values()].map(attempt => attempt.state).sort(), ['failed','succeeded']); clean();
  });
  for (const stage of ['artifact','usage','provenance','attach','commit']) test(`R6 ${kind} HTTP ${stage} failure rolls back artifact, provenance and daily settlement`, async t => {
    reset(); const post = await allowanceHttp(t), log = mock.method(console, 'error', () => {}); t.after(() => log.mock.restore());
    seedSchemaPublication(kind, 1); const before = db.state(); modelHook = async () => { db.failAt = stage; };
    const response = await post(kind); assert.equal(response.status, stage === 'usage' ? 503 : 500);
    assert.equal(response.data.error, stage === 'usage' ? 'daily_admission_not_ready' : 'internal_error');
    assert.deepEqual(db.state(), before);
    assert.equal([...db.daily.attempts.values()][0].state, 'failed'); clean();
  });
  test(`R6 ${kind} lost HTTP commit acknowledgment retains the successful publication and allowance`, async t => {
    reset(); const post = await allowanceHttp(t), log = mock.method(console, 'error', () => {}); t.after(() => log.mock.restore());
    modelHook = async () => { db.uncertainCommit = true; }; const response = await post(kind); assert.equal(response.status, 500);
    const committed = db.state(); assert.equal(db.usage.length, 1); assert.equal(db.generations.size, 1);
    assert.equal([...db.daily.attempts.values()][0].state, 'succeeded'); assert.equal((await resolve(kind)).metadata.status, 'fresh');
    await new DailyAdmission(db).recoverExpired(); assert.deepEqual(db.state(), committed); clean();
  });
}
for (const firstKind of schemaKinds) test(`R6 ${firstKind} overlaps the other schema route without an invented dependency conflict`, async t => {
  reset(); const post = await allowanceHttp(t), secondKind = schemaKinds.find(value => value !== firstKind), before = db.state();
  const entered = new Map(schemaKinds.map(kind => [kind, deferred()])), release = new Map(schemaKinds.map(kind => [kind, deferred()]));
  modelHook = async config => { clean(); assert.equal(db.daily.locks.size, 0); entered.get(config.groqSchemaName).resolve(); await release.get(config.groqSchemaName).promise; };
  const first = post(firstKind); await entered.get(firstKind).promise; const second = post(secondKind); await entered.get(secondKind).promise;
  release.get(secondKind).resolve(); assert.equal((await second).status, 201); release.get(firstKind).resolve(); assert.equal((await first).status, 201);
  for (const kind of schemaKinds) { const fresh = await resolve(kind); assert.equal(fresh.metadata.status, 'fresh'); assert.equal(fresh.metadata.sourceRevision, 1); }
  assert.equal(db.usage.length, 2); assert.equal(db.generations.size, 2); assert.deepEqual([...db.daily.attempts.values()].map(attempt => attempt.state), ['succeeded','succeeded']);
  assert.deepEqual(db.map, before.map); assert.deepEqual(db.history, before.history); clean();
});

// ADR D1 exercises the actual generator, router and S5 publisher over this same
// offline SQL/provider boundary; no application database or provider is reachable.
async function adrHttp(t) {
  process.env.MAPPR_DAILY_ADMISSION_ENABLED = 'true';
  t.after(() => { delete process.env.MAPPR_DAILY_ADMISSION_ENABLED; modelHook = null; adrOutput = null; });
  const server = createApp().listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
  return async (method, path = '/adrs', actor = owner, origin = process.env.FRONTEND_ORIGIN) => {
    const headers = {};
    if (actor) headers.Cookie = `mappr_anon=${actor}.${createHmac('sha256', process.env.COOKIE_SECRET).update(actor).digest('hex')}`;
    if (method === 'POST') Object.assign(headers, { Origin: origin, 'Content-Type': 'application/json' });
    const response = await fetch(`http://127.0.0.1:${server.address().port}/maps/${mapId}${path}`, {
      method, headers, ...(method === 'POST' ? { body: '{}' } : {}),
    });
    const text = await response.text(); return { status: response.status, text, headers: response.headers,
      data: response.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : undefined };
  };
}
const setAdrSource = () => db.change(data => { data.techStack = [{ category: 'Database', choice: 'PostgreSQL', rationale: 'Need transactions.' }]; });
const validAdrOutput = () => ({ adrs: [{ subjectType: 'tech_stack', subjectId: 'Database', title: 'PostgreSQL explanation',
  context: 'Need transactions.', decision: 'PostgreSQL', alternatives: [], consequences: ['Potential: Operational complexity may increase.'] }] });

test('ADR D1 generated HTTP JSON, Markdown and provenance retain the existing publication contract', async t => {
  reset(); setAdrSource(); const request = await adrHttp(t), before = db.state(); adrOutput = validAdrOutput();
  modelHook = async () => { clean(); assert.equal(db.daily.locks.size, 0); };
  const generated = await request('POST'); assert.equal(generated.status, 201);
  assert.deepEqual(Object.keys(generated.data).sort(), ['adrs','createdAt','mapId','techArchHash','updatedAt']);
  assert.deepEqual(generated.data.adrs, adrOutput.adrs);
  const tracked = await request('GET', '/adrs?freshness=tracked'); assert.equal(tracked.status, 200);
  assert.equal(tracked.data.generatorVersion, 'adrs:derived-d1-v1'); assert.equal(tracked.data.sourceRevision, 2);
  assert.deepEqual(tracked.data.freshness, { status: 'fresh', reason: 'inputs_unchanged' });
  const stored = db.generations.get(tracked.data.generationId); assert.equal(stored.origin, 'generated'); assert.equal(stored.parent_id, null);
  assert.deepEqual(stored.payload.adrs, adrOutput.adrs); assert.equal(db.usage.length, 1);
  assert.equal([...db.daily.attempts.values()][0].state, 'succeeded');
  const markdown = await request('GET', '/adrs/markdown'); assert.equal(markdown.status, 200);
  assert.match(markdown.text, /Generated architectural explanation/); assert.match(markdown.text, /Canonical source facts/);
  assert.match(markdown.text, /> Need transactions\./); assert.doesNotMatch(markdown.text, /\*\*Status:\*\* Accepted/);
  assert.ok(markdown.headers.get('x-mappr-render-fingerprint')); assert.equal(markdown.headers.get('cache-control'), 'no-store');
  assert.deepEqual(db.map, before.map); assert.deepEqual(db.history, before.history); assert.equal(db.modelCalls.length, 1); clean();
});

for (const problem of ['duplicate','unknown','missing','history','empty']) test(`ADR D1 ${problem} generation fails without publication or successful usage`, async t => {
  reset(); setAdrSource(); const request = await adrHttp(t); const legacy = db.seed('adrs', { adrs: validAdrOutput().adrs });
  const before = db.state(); adrOutput = validAdrOutput();
  if (problem === 'duplicate') adrOutput.adrs.push(copy(adrOutput.adrs[0]));
  if (problem === 'unknown') adrOutput.adrs[0].subjectId = 'Other';
  if (problem === 'missing') adrOutput.adrs = [];
  if (problem === 'history') adrOutput.adrs[0].alternatives = [{ option: 'MongoDB', reasonRejected: 'The team rejected it.' }];
  if (problem === 'empty') adrOutput.adrs[0].context = '';
  const response = await request('POST'); assert.equal(response.status, 502); assert.equal(response.data.error, 'adr_failed');
  assert.deepEqual(db.state(), before); assert.deepEqual(db.records.get(legacy.id).row.adrs, before.records.get(legacy.id).row.adrs);
  assert.equal([...db.daily.attempts.values()][0].state, 'failed'); assert.equal(db.daily.locks.size, 0); clean();
});

test('ADR D1 old semantic versions remain readable and inspectable without being promoted current', async t => {
  reset(); const source = await generate('adrs', { adrs: [{ subjectType: 'tech_stack', subjectId: 'Old category', title: 'Legacy',
    context: 'Old explanation', decision: 'Old choice', alternatives: [{ option: 'Old alternative', reasonRejected: 'Old claim' }], consequences: [] }] });
  db.generations.get(source.generationId).generator_version = 'adrs:s5a-1';
  const request = await adrHttp(t), before = db.state();
  assert.equal((await request('GET')).status, 200);
  const tracked = await request('GET', '/adrs?freshness=tracked'); assert.equal(tracked.status, 409); assert.equal(tracked.data.freshness.reason, 'generator_changed');
  const inspection = await request('GET', '/adrs?freshness=tracked&includeStale=true'); assert.equal(inspection.status, 200);
  assert.equal(inspection.data.generationId, source.generationId); assert.equal(inspection.data.inspectionOnly, true);
  assert.equal(inspection.data.adrs[0].alternatives[0].reasonRejected, 'Old claim');
  assert.equal((await request('GET', '/adrs/markdown')).status, 409);
  assert.deepEqual(db.state(), before); assert.equal(db.modelCalls.length, 0); clean();
});

test('ADR D1 source freshness stays selective and unrelated artifact writers retain their behavior', async t => {
  reset(); setAdrSource(); const request = await adrHttp(t); adrOutput = validAdrOutput();
  assert.equal((await request('POST')).status, 201); const first = (await request('GET', '/adrs?freshness=tracked')).data;
  db.change(data => { data.dataModel.entities.push({ id: 'entity', name: 'Entity', fields: [] }); });
  const retained = await request('GET', '/adrs?freshness=tracked'); assert.equal(retained.status, 200);
  assert.equal(retained.data.generationId, first.generationId); assert.equal(retained.data.sourceRevision, 2);
  db.change(data => { data.architecture.nodes.push({ id: 'api', label: 'API', type: 'service', description: 'API' }); });
  assert.equal((await request('GET', '/adrs?freshness=tracked')).status, 409);
  const before = db.state(); assert.equal(db.modelCalls.length, 1);
  for (const path of ['/env-vars','/deployment','/readme']) {
    db.time += 86400000; // Separate synthetic allowance days; keep the actual two-unit policy.
    assert.equal((await request('POST', path)).status, 201);
  }
  assert.deepEqual(db.map, before.map); assert.deepEqual(db.history, before.history); assert.equal(db.usage.length, 4); clean();
});

test('ADR D1 keeps ownership, Origin and existing source publication guards', async t => {
  reset(); setAdrSource(); const request = await adrHttp(t); adrOutput = validAdrOutput();
  assert.equal((await request('POST', '/adrs', null)).status, 401);
  assert.equal((await request('POST', '/adrs', other)).status, 404);
  assert.equal((await request('POST', '/adrs', owner, 'https://wrong.mappr.test')).status, 403);
  assert.equal(db.modelCalls.length, 0);
  modelHook = async () => db.change(data => { data.techStack[0].choice = 'MongoDB'; });
  const before = copy(db.records), conflict = await request('POST'); assert.equal(conflict.status, 409);
  assert.equal(conflict.data.error, 'artifact_source_changed'); assert.deepEqual(db.records, before); assert.equal(db.usage.length, 0);
  assert.equal([...db.daily.attempts.values()][0].state, 'failed'); clean();
});

test('ADR D1 overlapping same-slot regeneration has one publication and one successful usage', async t => {
  reset(); setAdrSource(); const request = await adrHttp(t); adrOutput = validAdrOutput();
  const both = deferred(), release = deferred(); let entered = 0;
  modelHook = async () => { clean(); assert.equal(db.daily.locks.size, 0); if (++entered === 2) both.resolve(); await release.promise; };
  const beforeMap = copy(db.map), beforeHistory = copy(db.history);
  const a = request('POST'), b = request('POST'); await both.promise; release.resolve();
  const results = await Promise.all([a, b]); assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  assert.equal(results.find(result => result.status === 409).data.error, 'artifact_publication_conflict');
  assert.equal(db.usage.length, 1); assert.equal(db.generations.size, 1);
  assert.deepEqual([...db.daily.attempts.values()].map(attempt => attempt.state).sort(), ['failed', 'succeeded']);
  assert.deepEqual(db.map, beforeMap); assert.deepEqual(db.history, beforeHistory); clean();
});

// D2 characterizes ADR's existing selective-input protocol. Strict R6 revision /
// authoritative-head CAS is intentionally NOT added to this hash-keyed kind.
const adrValueFor = source => ({ adrs: source.system.techStack.map(item => ({ subjectType: 'tech_stack', subjectId: item.category,
  title: item.choice + ' explanation', context: item.rationale, decision: item.choice, alternatives: [], consequences: [] })) });
const changeAdrChoice = choice => db.change(data => { data.techStack[0].choice = choice; });

test('ADR D2 capture binds coherent source, exact slot identity and unchanged D1 versions without a strict head token', async () => {
  reset(); setAdrSource(); const original = await generate('adrs', validAdrOutput());
  const source = await captureArtifactSource(mapId, owner, 'adrs'), row = (await resolve('adrs')).row;
  assert.equal(source.revision, 2); assert.deepEqual(source.system, db.map.data);
  assert.equal(source.key, legacyTechArchHash(source.system)); assert.equal(source.actorId, owner);
  assert.match(source.generationId, /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/);
  assert.notEqual(source.generationId, original.generationId);
  assert.equal(source.fingerprint, inputFingerprint('adrs', JSON.stringify({ techStack: source.system.techStack, architecture: source.system.architecture })));
  assert.equal(source.slotToken, digest(JSON.stringify([row.generation_id, row.payload_text])));
  assert.equal(Object.hasOwn(source, 'headToken'), false); assert.equal(row.provenance.generator_version, 'adrs:derived-d1-v1');
  db.change(data => { data.meta.productName = 'Different current title'; });
  assert.equal(source.system.meta.productName, 'Original fixture'); clean();
});

test('ADR D2 publication checks source after parent lock and commits snapshot, pointer and usage together', async () => {
  reset(); setAdrSource(); const source = await captureArtifactSource(mapId, owner, 'adrs'), before = db.state(), start = db.queries.length;
  await publishArtifact(source, owner, write(source, adrValueFor(source)));
  const queries = db.queries.slice(start), find = text => queries.findIndex(query => text === 'COMMIT' ? query === text : query.includes(text));
  const order = ['/* artifacts:lock */','SELECT m.id, m.anon_id','/* artifacts:inputs:adrs */','/* artifacts:lock-rows:adrs */',
    '/* artifacts:rows:adrs */','INSERT INTO adrs','INSERT INTO generations','/* artifacts:save:adrs */','/* artifacts:attach:adrs */','COMMIT'];
  const positions = order.map(find); assert.ok(positions.every(index => index >= 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.ok(queries.some(query => query === 'SET TRANSACTION ISOLATION LEVEL READ COMMITTED'));
  const current = await resolve('adrs'); assert.equal(current.metadata.generationId, source.generationId);
  assert.equal(current.metadata.sourceRevision, 2); assert.equal(current.metadata.status, 'fresh');
  assert.deepEqual(db.generations.get(source.generationId).payload.adrs, adrValueFor(source).adrs);
  assert.deepEqual(db.map, before.map); assert.deepEqual(db.history, before.history); assert.equal(db.usage.length, 1); clean();
});

for (const edit of ['overview','database','artifact-only']) test(`ADR D2 pending generation survives ${edit} revision advancement with its original source revision`, async t => {
  reset(); setAdrSource(); const request = await adrHttp(t); adrOutput = validAdrOutput();
  const entered = deferred(), release = deferred();
  modelHook = async () => { clean(); assert.equal(db.daily.locks.size, 0); entered.resolve(); await release.promise; };
  const pending = request('POST'); await entered.promise;
  db.change(data => {
    if (edit === 'overview') data.product.summary = 'Unrelated summary';
    if (edit === 'database') data.dataModel.entities.push({ id: 'unrelated', name: 'Unrelated', fields: [] });
    // artifact-only: canonical JSON unchanged, as with an unrelated artifact edit.
  });
  const beforeMap = copy(db.map), beforeHistory = copy(db.history); release.resolve();
  assert.equal((await pending).status, 201);
  const result = await request('GET', '/adrs?freshness=tracked'); assert.equal(result.status, 200);
  assert.equal(result.data.sourceRevision, 2); assert.equal(result.data.currentRevision, 3);
  assert.deepEqual(result.data.freshness, { status: 'fresh', reason: 'inputs_unchanged' });
  assert.deepEqual(db.map, beforeMap); assert.deepEqual(db.history, beforeHistory); assert.equal(db.usage.length, 1); clean();
});

for (const change of ['tech-stack','architecture','owner']) test(`ADR D2 ${change} changes during provider work prevent publication and release losing allowance`, async t => {
  reset(); setAdrSource(); const request = await adrHttp(t); adrOutput = validAdrOutput();
  const entered = deferred(), release = deferred(); modelHook = async () => { clean(); entered.resolve(); await release.promise; };
  const pending = request('POST'); await entered.promise;
  if (change === 'owner') db.map.anon_id = other;
  else db.change(data => {
    if (change === 'tech-stack') data.techStack[0].choice = 'MongoDB';
    else data.architecture.nodes.push({ id: 'api', label: 'API', type: 'service', description: 'API' });
  });
  const before = db.state(); release.resolve(); const result = await pending;
  assert.equal(result.status, change === 'owner' ? 404 : 409);
  assert.equal(result.data.error, change === 'owner' ? 'not_found' : 'artifact_source_changed');
  assert.deepEqual(db.state(), before); assert.equal([...db.daily.attempts.values()][0].state, 'failed'); clean();
});

test('ADR D2 different-hash overlapping work cannot publish the old source over the current input set', async () => {
  reset(); setAdrSource(); const a = await captureArtifactSource(mapId, owner, 'adrs'), release = deferred();
  const pendingA = (async () => { await release.promise; return publishArtifact(a, owner, async () => assert.fail('Obsolete source must not enter writer')); })();
  changeAdrChoice('MongoDB'); const b = await captureArtifactSource(mapId, owner, 'adrs');
  assert.notEqual(a.key, b.key); await publishArtifact(b, owner, write(b, adrValueFor(b)));
  const before = db.state(); release.resolve(); await failure(() => pendingA, 'artifact_source_changed');
  assert.deepEqual(db.state(), before); const current = await resolve('adrs'); assert.equal(current.metadata.generationId, b.generationId);
  assert.equal(current.metadata.sourceRevision, 3); assert.equal(db.usage.length, 1); clean();
});

test('ADR D2 an A-B-A input reversion reuses original fresh provenance without generation or decision-history writes', async () => {
  reset(); setAdrSource(); const a = await generate('adrs', validAdrOutput()), saved = copy(db.generations.get(a.generationId));
  changeAdrChoice('MongoDB'); const b = await captureArtifactSource(mapId, owner, 'adrs'); await publishArtifact(b, owner, write(b, adrValueFor(b)));
  changeAdrChoice('PostgreSQL'); const before = db.state(), current = await resolve('adrs');
  assert.equal(current.metadata.generationId, a.generationId); assert.equal(current.metadata.sourceRevision, 2); assert.equal(current.metadata.currentRevision, 4);
  assert.equal(current.metadata.status, 'fresh'); assert.equal(current.row.record.tech_arch_hash, a.key);
  assert.deepEqual(db.generations.get(a.generationId), saved); assert.equal(db.generations.get(b.generationId).parent_id, null);
  assert.deepEqual(db.state(), before); assert.equal(db.usage.length, 2); clean();
});

test('ADR D2 pending A can publish after B and reversion when its own slot is unchanged, retaining captured R', async () => {
  reset(); setAdrSource(); const original = await generate('adrs', validAdrOutput()), prior = copy(db.generations.get(original.generationId));
  const pending = await captureArtifactSource(mapId, owner, 'adrs');
  changeAdrChoice('MongoDB'); const b = await captureArtifactSource(mapId, owner, 'adrs'); await publishArtifact(b, owner, write(b, adrValueFor(b)));
  changeAdrChoice('PostgreSQL'); const beforeMap = copy(db.map), beforeHistory = copy(db.history);
  await publishArtifact(pending, owner, write(pending, adrValueFor(pending)));
  const current = await resolve('adrs'); assert.equal(current.metadata.generationId, pending.generationId);
  assert.equal(current.metadata.sourceRevision, 2); assert.equal(current.metadata.currentRevision, 4); assert.equal(current.metadata.status, 'fresh');
  assert.deepEqual(db.generations.get(original.generationId), prior); assert.equal(db.generations.size, 3);
  assert.equal(current.row.record.id, prior.payload.id); assert.equal(current.row.record.created_at, prior.payload.created_at);
  assert.equal(db.generations.get(pending.generationId).parent_id, null);
  assert.deepEqual(db.map, beforeMap); assert.deepEqual(db.history, beforeHistory); clean();
});

test('ADR D2 a newer A generation after A-B-A reversion blocks the older pending A publication', async () => {
  reset(); setAdrSource(); const old = await captureArtifactSource(mapId, owner, 'adrs');
  changeAdrChoice('MongoDB'); const b = await captureArtifactSource(mapId, owner, 'adrs'); await publishArtifact(b, owner, write(b, adrValueFor(b)));
  changeAdrChoice('PostgreSQL'); const newer = await captureArtifactSource(mapId, owner, 'adrs');
  await publishArtifact(newer, owner, write(newer, adrValueFor(newer))); const before = db.state();
  await failure(() => publishArtifact(old, owner, async () => assert.fail('Superseded slot must not enter writer')), 'artifact_publication_conflict');
  assert.deepEqual(db.state(), before); assert.equal((await resolve('adrs')).metadata.generationId, newer.generationId);
  assert.equal(db.generations.size, 2); assert.equal(db.usage.length, 2); clean();
});

for (const previousKind of ['legacy','verified']) test(`ADR D2 replacing a ${previousKind} current set retains original payload evidence`, async () => {
  reset(); setAdrSource(); let previous, archiveId;
  if (previousKind === 'legacy') previous = db.seed('adrs', { adrs: [{ ...validAdrOutput().adrs[0], legacy: { keep: ['original',17] } }] });
  else { const original = await generate('adrs', validAdrOutput()); archiveId = original.generationId; previous = (await resolve('adrs')).row.record; }
  const beforePayload = copy(previous.adrs), oldGenerations = copy(db.generations), source = await captureArtifactSource(mapId, owner, 'adrs');
  const value = adrValueFor(source); value.adrs[0].title = 'New generated explanation';
  const beforeMap = copy(db.map), beforeHistory = copy(db.history);
  await publishArtifact(source, owner, write(source, value)); const current = await resolve('adrs');
  assert.equal(current.row.record.id, previous.id); assert.equal(current.row.record.created_at, previous.created_at);
  assert.notEqual(current.row.record.updated_at, previous.updated_at); assert.deepEqual(current.row.record.adrs, value.adrs);
  if (previousKind === 'legacy') {
    const legacy = [...db.generations.values()].find(generation => generation.origin === 'legacy');
    assert.deepEqual(legacy.payload.adrs, beforePayload); assert.equal(legacy.source_revision, null); assert.equal(legacy.input_fingerprint, null);
  } else { assert.deepEqual(db.generations.get(archiveId), oldGenerations.get(archiveId)); assert.deepEqual(db.generations.get(archiveId).payload.adrs, beforePayload); }
  assert.equal(db.generations.get(source.generationId).origin, 'generated'); assert.equal(db.generations.get(source.generationId).parent_id, null);
  assert.deepEqual(db.map, beforeMap); assert.deepEqual(db.history, beforeHistory); clean();
});

test('ADR D2 same-work recovery after lost acknowledgment never duplicates publication or usage', async () => {
  reset(); setAdrSource(); const source = await captureArtifactSource(mapId, owner, 'adrs'); db.uncertainCommit = true;
  await assert.rejects(publishArtifact(source, owner, write(source, adrValueFor(source))), /lost acknowledgement/);
  const committed = db.state(); const result = await publishArtifact(source, owner, async () => assert.fail('Same work must replay, not publish'));
  assert.deepEqual(result.adrs, adrValueFor(source).adrs); assert.deepEqual(db.state(), committed); assert.equal(db.usage.length, 1);
  changeAdrChoice('MongoDB'); await failure(() => publishArtifact(source, owner, async () => assert.fail('Changed source cannot replay current output')), 'artifact_source_changed');
  assert.deepEqual(db.generations, committed.generations); assert.equal(db.usage.length, 1); clean();
});

test('ADR D2 a repeated HTTP POST after lost acknowledgment is new work; tracked refetch exposes the original commit', async t => {
  reset(); setAdrSource(); const request = await adrHttp(t); adrOutput = validAdrOutput();
  modelHook = async () => { db.uncertainCommit = true; };
  const uncertain = await request('POST'); assert.equal(uncertain.status, 500);
  assert.equal([...db.daily.attempts.values()][0].state, 'succeeded'); assert.equal(db.usage.length, 1);
  const tracked = await request('GET', '/adrs?freshness=tracked'); assert.equal(tracked.status, 200);
  const firstId = tracked.data.generationId, first = copy(db.generations.get(firstId));
  modelHook = null; assert.equal((await request('POST')).status, 201);
  const second = await request('GET', '/adrs?freshness=tracked'); assert.notEqual(second.data.generationId, firstId);
  assert.equal(db.usage.length, 2); assert.deepEqual(db.generations.get(firstId), first);
  assert.equal((await request('POST')).status, 429); assert.equal(db.modelCalls.length, 2); assert.equal(db.generations.size, 2); clean();
});

for (const stage of ['artifact','usage','provenance','attach','commit']) test(`ADR D2 ${stage} failure rolls back replacement, archival, provenance and usage`, async t => {
  reset(); setAdrSource(); const request = await adrHttp(t); adrOutput = validAdrOutput(); db.seed('adrs', { adrs: validAdrOutput().adrs });
  const before = db.state(); modelHook = async () => { db.failAt = stage; };
  const response = await request('POST'); assert.ok(response.status >= 500);
  assert.deepEqual(db.state(), before); assert.equal([...db.daily.attempts.values()][0].state, 'failed'); assert.equal(db.daily.locks.size, 0); clean();
});
