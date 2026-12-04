import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import test, { mock } from 'node:test';
import { DailyFixture } from '../fixtures/daily-admission.mjs';
import { readmeCommittedEvidence, registerReadmeCommitTests } from './readme-commit-cases.mjs';
import { readmeHistoryQuery, registerReadmeHistoryTests } from './readme-history-cases.mjs';
import { reconcileReadmeR8DiffHeaders } from '../fixtures/readme-r8-http-compatibility.mjs';

// Worker-local configuration only. No dotenv, real pg/provider, deployed HTTP,
// operator config or private packet is imported by this suite.
process.env.DATABASE_URL = 'never-connect';
process.env.COOKIE_SECRET = 's4a-fixture-secret-not-for-deployment';
process.env.FRONTEND_ORIGIN = 'https://frontend.mappr.test';
process.env.NODE_ENV = 'test';
process.env.MAPPR_REVISION_WRITES_ENABLED = 'true';
delete process.env.MAPPR_CHANGES_ENABLED;
delete process.env.CHANGE_PROPOSAL_TTL_SECONDS;
delete process.env.MAPPR_DAILY_ADMISSION_ENABLED;
delete process.env.GEMINI_API_KEY;
delete process.env.GROQ_API_KEY;
const copy = value => structuredClone(value);
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const actor = randomUUID(), stranger = randomUUID(), mapA = randomUUID(), mapB = randomUUID();
const initial = { meta: { productName: 'Fixture', oneLineSummary: 'Keep this tagline' },
  product: { summary: 'Original summary', concepts: ['retain'] }, users: [], features: [], techStack: [],
  architecture: { nodes: [], edges: [] }, dataModel: { entities: [], relations: [] },
  designSystem: { colors: [], typography: [], spacing: [], components: [] }, developmentPlan: [],
  extension: { nested: ['retain', null, 17] } };
const request = (revision = 1) => ({ instruction: 'Clarify the product summary.',
  context: { activeView: 'overview', selectedTarget: null }, expectedBaseRevision: revision });
const approval = (revision = 1) => ({ approved: true, expectedBaseRevision: revision });
const emptyPatch = { addNodes: [], removeNodeIds: [], updateNodes: [], addEdges: [], removeEdges: [] };
const edgeKey = edge => JSON.stringify([edge.from,edge.to,edge.label??null]);
function graphProjection(data, json) {
  const wanted=JSON.parse(json),old=data.architecture;
  data.architecture={...old,nodes:wanted.nodes.map(n=>({...old.nodes.find(p=>p.id===n.id),...n})),
    edges:wanted.edges.map(e=>copy(old.edges.find(p=>edgeKey(p)===edgeKey(e))??e))};
}
function stackProjection(data, json) {
  data.techStack = JSON.parse(json).map(entry => ({ ...data.techStack.find(old => old.category === entry.category), ...entry }));
}
function designProjection(data, json) {
  const wanted = JSON.parse(json), old = data.designSystem;
  data.designSystem = { ...old };
  for (const part of ['colors', 'typography', 'spacing', 'components']) {
    const field = part === 'components' ? 'name' : 'token';
    data.designSystem[part] = wanted[part].map(item => ({ ...old[part].find(before => before[field] === item[field]), ...item }));
  }
}
function planProjection(data, json) {
  const old = data.developmentPlan;
  data.developmentPlan = JSON.parse(json).map(value => {
    const original = old.find(part => part.phase === value.phase);
    return { ...original, ...value, items: value.items.map(item => copy(original?.items.find(task => task.description === item.description
      && isDeepStrictEqual(task.relatedFeatures, item.relatedFeatures)) ?? item)) };
  });
}
const modelRelationKey = value => JSON.stringify([value.from, value.to, value.label ?? null]);
function modelProjection(data, json) {
  const wanted = JSON.parse(json), old = data.dataModel;
  data.dataModel = { ...old, entities: wanted.entities.map(value => {
    const original = old.entities.find(item => item.id === value.id);
    return { ...original, ...value, fields: value.fields.map(item => ({ ...original?.fields.find(field => field.name === item.name), ...item })) };
  }), relations: wanted.relations.map(value => {
    const original = old.relations.find(item => modelRelationKey(item) === modelRelationKey(value));
    return original ? { ...original, type: value.type } : value;
  }) };
}
// SQL JSONB simulation keeps numeric tokens verbatim, independently of the
// application validator's decoded JavaScript values. This is not a SQL engine.
const rawSqlJson = text => JSON.parse(text, (_key, value, context) => typeof value === 'number' ? JSON.rawJSON(context.source) : value);
function proposalTextRow(row, omit) {
  const result = { ...row };
  for (const key of ['request_payload','preview_response','apply_receipt']) {
    const saved = row[key + '_text'];
    result[key + '_text'] = row[key] == null ? null : typeof saved === 'string' && isDeepStrictEqual(JSON.parse(saved), row[key]) ? saved : JSON.stringify(row[key]);
  }
  if (omit) delete result[omit];
  return result;
}
function apiProjection(recordText, wantedText, deltaText) {
  const before = rawSqlJson(recordText).endpoints, wanted = JSON.parse(wantedText), delta = JSON.parse(deltaText);
  const after = wanted.map(endpoint => {
    const old = before.find(item => item.id === endpoint.id), next = { ...old, ...endpoint };
    for (const collection of ['queryParams','bodyFields','responseFields','errors']) {
      const key = collection === 'errors' ? 'status' : 'name';
      next[collection] = endpoint[collection].map(item => ({ ...old?.[collection].find(value => JSON.stringify(value[key]) === JSON.stringify(item[key])), ...item }));
    }
    return next;
  });
  const exact = { before: { endpoints: before }, after: { endpoints: after }, endpoints: {
    added: delta.endpoints.added.map(item => after.find(value => value.id === item.id)),
    removed: delta.endpoints.removed.map(item => before.find(value => value.id === item.id)),
    changed: delta.endpoints.changed.map(item => ({ ...item, before: before.find(value => value.id === item.before.id), after: after.find(value => value.id === item.after.id) })),
  } };
  const endpoints_text = JSON.stringify(after), delta_text = JSON.stringify(exact);
  return { endpoints: JSON.parse(endpoints_text), endpoints_text, delta: JSON.parse(delta_text), delta_text };
}
function schemaProjection(recordText, wantedText, deltaText, kind) {
  const sql = kind === 'relational_schema', root = sql ? 'tables' : 'collections', child = sql ? 'columns' : 'fields';
  const link = sql ? 'references' : 'relation', tuple = sql ? ['table','column'] : ['kind','targetEntityId'];
  const before = rawSqlJson(recordText)[root], wanted = JSON.parse(wantedText), delta = JSON.parse(deltaText);
  const after = wanted.map(item => {
    const old = before.find(row => row.entityId === item.entityId);
    return { ...old, ...item, [child]: item[child].map(leaf => {
      const previous = old?.[child].find(row => row.name === leaf.name), next = { ...previous, ...leaf };
      if (leaf[link] && previous?.[link] && tuple.every(key => previous[link][key] === leaf[link][key])) next[link] = { ...previous[link], ...leaf[link] };
      return next;
    }) };
  });
  const snapshots = (rows, values, key) => rows.map(row => values.find(value => value[key] === row[key]));
  const exact = { before: { [root]: before }, after: { [root]: after }, [root]: {
    added: snapshots(delta[root].added, after, 'entityId'), removed: snapshots(delta[root].removed, before, 'entityId'),
    changed: delta[root].changed.map(part => {
      const old = before.find(row => row.entityId === part.before.entityId), next = after.find(row => row.entityId === part.after.entityId);
      return { ...part, before: old, after: next, [child]: {
        added: snapshots(part[child].added, next[child], 'name'), removed: snapshots(part[child].removed, old[child], 'name'),
        changed: part[child].changed.map(leaf => ({ ...leaf, before: old[child].find(row => row.name === leaf.before.name), after: next[child].find(row => row.name === leaf.after.name) })),
      } };
    }),
  } };
  const items_text = JSON.stringify(after), delta_text = JSON.stringify(exact);
  return { items: JSON.parse(items_text), items_text, delta: JSON.parse(delta_text), delta_text };
}
let db;
const offlineAdmission = { assertConfigured() {}, async reserve() {}, async ready() {}, async failed() {} };
let providerHook;

// Per-map lock and transaction staging simulator. Statements read the latest
// committed state after waiting, matching the required READ COMMITTED boundary.
// It is not PostgreSQL and does not claim real DDL/row-lock integration coverage.
class Database {
  constructor() {
    this.clock = new Date('2026-11-10T12:00:00Z');
    this.maps = new Map([mapA, mapB].map(id => [id, { id, anon_id: actor, data: copy(initial), current_revision: 1,
      input_description: 'Keep original input', created_at: this.clock, updated_at: this.clock }]));
    this.history = [mapA, mapB].map(map_id => ({ map_id, version: 1, data: copy(initial), patch: null,
      summary: 'Original generation', created_at: this.clock, proposal_id: null }));
    this.proposals = new Map(); this.usage = []; this.artifacts = { readme: { keep: 'old prose' }, adrs: { keep: 'old ADR' } };
    this.trackedArtifacts = new Map();
    this.readmeEvidence = new Map();
    this.artifactGenerations = new Map();
    this.clients = new Set(); this.locks = new Map(); this.waiters = new Map(); this.queries = [];
    this.modelCalls = 0; this.failAt = null; this.uncertainCommit = false; this.onWait = null; this.schemaReady = true;
    this.admissionEvents = []; this.admissionFail = null;
    this.tamperProjection = false;
    this.expireAtReady = false;
    this.daily = new DailyFixture(this);
  }
  async connect() {
    const tx = { maps: new Map(), proposals: new Map(), history: [], usage: [], admissionEvents: [], locks: new Set(), open: false,
      trackedArtifacts: new Map(), generations: new Map() };
    this.clients.add(tx);
    return { query: (sql, args) => this.query(sql, args, tx), release: () => this.clients.delete(tx) };
  }
  async lock(tx, id) {
    while (this.locks.has(id) && this.locks.get(id) !== tx) {
      if (this.onWait) this.onWait(id);
      await new Promise(resolve => { const list = this.waiters.get(id) ?? []; list.push(resolve); this.waiters.set(id, list); });
    }
    this.locks.set(id, tx); tx.locks.add(id);
  }
  unlock(tx) {
    for (const id of tx.locks) { this.locks.delete(id); const list = this.waiters.get(id) ?? []; this.waiters.delete(id); list.forEach(resolve => resolve()); }
    tx.locks.clear();
  }
  map(tx, id) { return tx?.maps.get(id) ?? (tx?.readSnapshot??this).maps.get(id); }
  proposal(tx, id) { return tx?.proposals.get(id) ?? (tx?.readSnapshot??this).proposals.get(id); }
  tracked(tx, kind) { return tx?.trackedArtifacts.get(kind) ?? (tx?.readSnapshot??this).trackedArtifacts.get(kind) ?? []; }
  rowsFor(tx, id) {
    const row = this.map(tx, id); if (!row) return [];
    const history = [...(tx?.readSnapshot??this).history, ...(tx?.history ?? [])].filter(row => row.map_id === id).sort((a, b) => a.version - b.version);
    return [{ ...copy(row), minimum_revision: history[0]?.version ?? null, maximum_revision: history.at(-1)?.version ?? null,
      snapshot_count: history.length, snapshot_matches: isDeepStrictEqual(history.at(-1)?.data, row.data) }];
  }
  checkpoint(stage) { if (this.failAt === stage) { this.failAt = null; throw new Error('private-sentinel simulated SQL failure'); } }
  async query(text, args = [], tx) {
    const sql = text.replace(/\s+/g, ' ').trim(); this.queries.push(sql);
    const rows = list => ({ rows: copy(list), rowCount: list.length });
    if (sql.startsWith('BEGIN')) { assert.ok(tx); tx.open = true; this.daily.begin(tx);
      if(sql==='BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')tx.readSnapshot=copy({maps:this.maps,history:this.history,proposals:this.proposals,trackedArtifacts:this.trackedArtifacts,artifactGenerations:this.artifactGenerations,readmeEvidence:this.readmeEvidence});
      return rows([]); }
    if (sql.startsWith('SET LOCAL') || sql === 'SET TRANSACTION ISOLATION LEVEL READ COMMITTED') { assert.ok(tx?.open); return rows([]); }
    if (sql === 'ROLLBACK') { tx.open = false; this.daily.rollback(tx); this.unlock(tx); return rows([]); }
    if(tx?.readSnapshot)assert.equal(/\b(INSERT|UPDATE|DELETE|COMMIT)\b/.test(sql),false,'Read-only history must not write or lock publications');
    if (sql === 'COMMIT') {
      this.checkpoint('commit');
      this.daily.commit(tx);
      for (const [id, value] of tx.maps) this.maps.set(id, copy(value));
      for (const [id, value] of tx.proposals) this.proposals.set(id, copy(value));
      for (const [kind, value] of tx.trackedArtifacts) this.trackedArtifacts.set(kind, copy(value));
      for (const [id, value] of tx.generations) this.artifactGenerations.set(id, copy(value));
      this.history.push(...copy(tx.history)); this.usage.push(...copy(tx.usage)); this.admissionEvents.push(...copy(tx.admissionEvents)); tx.open = false; this.unlock(tx);
      if (this.uncertainCommit) { this.uncertainCommit = false; throw new Error('private-sentinel lost commit acknowledgement'); }
      return rows([]);
    }
    const daily = await this.daily.query(sql, args, tx); if (daily) return daily;
    const historyResult=await readmeHistoryQuery(this,sql,args,tx);if(historyResult)return historyResult;
    if (sql === 'SELECT 1') return rows([{}]);
    if (sql.startsWith('INSERT INTO public.maps (id,anon_id,input_description,data,current_revision)')) {
      this.checkpoint('local-fixture-map');
      if (this.map(tx, args[0])) return rows([]);
      tx.maps.set(args[0], { id: args[0], anon_id: args[1], input_description: args[2], data: JSON.parse(args[3]),
        current_revision: 1, created_at: this.clock, updated_at: this.clock }); return rows([{ id: args[0] }]);
    }
    if (sql.startsWith('INSERT INTO public.map_versions (map_id,version,data,patch,summary)')) {
      this.checkpoint('local-fixture-snapshot');
      tx.history.push({ map_id: args[0], version: 1, data: copy(this.map(tx, args[0]).data), patch: null, summary: 'Synthetic local browser fixture (no AI)', created_at: this.clock });
      return { rows: [], rowCount: 1 };
    }
    if (sql === 'SELECT 1 FROM maps WHERE id = $1 AND anon_id = $2') return rows(this.maps.get(args[0])?.anon_id === args[1] ? [{}] : []);
    if (sql.startsWith('/* changes:lock-map */')) {
      await this.lock(tx, args[0]); const row = this.map(tx, args[0]);
      return rows(row ? [{ id: row.id, anon_id: row.anon_id, canonical_text: JSON.stringify(row.data) }] : []);
    }
    if (sql.startsWith('/* artifacts:lock */')) { await this.lock(tx, args[0]); const row = this.map(tx, args[0]);
      return rows(row ? [{ id: row.id, anon_id: row.anon_id }] : []); }
    if (sql.startsWith('SELECT m.id, m.anon_id')) {
      if (!this.schemaReady) throw Object.assign(new Error('Private missing column'), { code: '42703' });
      return rows(this.rowsFor(tx, args[0]));
    }
    if (sql.startsWith('/* changes:clock */')) return rows([{ now: this.clock }]);
    if (sql.startsWith('/* changes:key */')) {
      assert.ok(tx.locks.has(args[1]), 'Always lock map before proposals');
      const values = new Map([...this.proposals, ...tx.proposals]);
      return rows([...values.values()].filter(p => p.actor_id === args[0] && p.map_id === args[1] && p.preview_key === args[2]).map(p => proposalTextRow(p, this.omitProposalText)));
    }
    if (sql.startsWith('/* changes:proposal */')) {
      assert.ok(tx.locks.has(args[1]), 'Always lock map before proposal');
      const p = this.proposal(tx, args[0]); return rows(p && p.map_id === args[1] && p.actor_id === args[2] ? [proposalTextRow(p, this.omitProposalText)] : []);
    }
    if (sql.startsWith('/* changes:reserve */')) {
      this.checkpoint('reserve'); const [id, map_id, actor_id, preview_key, request_digest, request_payload, base_revision,
        base_fingerprint, admitted_at, lease_expires_at, validation_policy, generator_id] = args;
      assert.equal([...this.proposals.values()].some(p => p.actor_id === actor_id && p.map_id === map_id && p.preview_key === preview_key), false);
      tx.proposals.set(id, { id, map_id, actor_id, preview_key, request_digest, request_payload: JSON.parse(request_payload), request_payload_text: request_payload,
        base_revision, base_fingerprint, admitted_at, lease_expires_at, validation_policy: JSON.parse(validation_policy), generator_id,
        state: 'generating', preview_response: null, candidate_fingerprint: null, terminal_error: null, expires_at: null, apply_receipt: null });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('/* changes:project */')) {
      const candidate = copy(this.map(tx, args[0]).data);
      if(sql.includes("'{architecture}'"))graphProjection(candidate,args[1]);
      else if(sql.includes("'{techStack}'"))stackProjection(candidate,args[1]);
      else if(sql.includes("'{dataModel}'"))modelProjection(candidate,args[1]);
      else if(sql.includes("'{designSystem}'"))designProjection(candidate,args[1]);
      else if(sql.includes("'{developmentPlan}'"))planProjection(candidate,args[1]);else candidate.product.summary = args[1];
      if (this.tamperProjection) candidate.meta.oneLineSummary = 'Tampered';
      return rows([{ candidate, candidate_text: JSON.stringify(candidate) }]);
    }
    if (sql.startsWith('/* changes:project-api */')) { this.checkpoint('api-project'); return rows([apiProjection(...args)]); }
    if (sql.startsWith('/* changes:project-schema:')) {
      this.checkpoint('schema-project'); const projected = schemaProjection(...args, sql.match(/project-schema:(\w+)/)[1]);
      this.onSchemaProjection?.(projected); return rows([projected]);
    }
    if (sql.startsWith('/* changes:artifacts */')) return rows(['api_contract','critique','requirements','traceability',
      'relational_schema','document_schema','readme','adrs','env_vars','deployment'].map(kind => ({ kind, present: Boolean(this.artifacts[kind]) })));
    if (sql.startsWith('/* readme:review-evidence */')) { this.checkpoint('readme-evidence'); const evidence=readmeCommittedEvidence(this,tx,args[0]);this.onReadmeEvidence?.(evidence,tx);return rows(evidence); }
    if (sql.startsWith('/* readme:canonical */')) return rows([{canonical_text:JSON.stringify(this.map(tx,args[0]).data)}]);
    if (sql.startsWith('/* readme:commit-project */')) {this.checkpoint('readme-commit-project');return rows([{candidate:JSON.parse(args[0]),candidate_text:args[0]}]);}
    if (sql.startsWith('/* readme:review-map */')) {
      this.checkpoint('readme-update');await this.onReadmeUpdate?.();const map=copy(this.map(tx,args[0]));if(map.current_revision!==args[2])return rows([]);
      assert.equal(/SET data\s*=/.test(sql),false);map.current_revision=args[1];map.updated_at=new Date(+this.clock+1);tx.maps.set(map.id,map);
      return rows([{data:map.data,canonical_text:JSON.stringify(map.data),updated_at:map.updated_at}]);
    }
    if (sql.startsWith('/* readme:review-snapshot */')) {
      this.checkpoint('readme-snapshot');assert.equal(args[2],'README documentation updated');
      tx.history.push({map_id:args[0],version:args[1],data:copy(this.map(tx,args[0]).data),patch:null,summary:args[2],proposal_id:args[3],
        change_metadata:JSON.parse(args[4]),change_metadata_text:args[4],created_at:this.clock});return{rows:[],rowCount:1};
    }
    if (sql.startsWith('/* readme:review-insert */') || sql.startsWith('/* fixture:readme-generate */')) {
      this.checkpoint('readme-insert');assert.ok(tx.locks.has(args[0]));const old=this.tracked(tx,'readme').find(r=>r.record.map_id===args[0]&&r.record.version===args[1]);
      if(old&&sql.startsWith('/* readme:review-insert */'))return rows([]);
      const wanted=JSON.parse(args[2]),record={id:old?.record.id??randomUUID(),map_id:args[0],version:args[1],overview:wanted.overview,
        getting_started:wanted.gettingStarted,created_at:JSON.parse(args[3]).created_at,updated_at:(sql.startsWith('/* readme:review-insert */')?this.map(tx,args[0]).updated_at:args[4]).toISOString()};
      const payload_text=JSON.stringify({...record,getting_started:rawSqlJson(args[2]).gettingStarted});
      tx.trackedArtifacts.set('readme',[{record,payload_text,generation_id:null,provenance:null},...this.tracked(tx,'readme').filter(r=>r.record.id!==record.id)]);
      return rows([{id:record.id}]);
    }
    if (sql.startsWith('/* readme:review-applied */')) {
      this.checkpoint('readme-applied');const p=this.proposal(tx,args[0]);assert.equal(p.state,'ready');
      const value=rawSqlJson(args[3]);value.data=rawSqlJson(JSON.stringify(this.map(tx,p.map_id).data));
      const apply_receipt_text=JSON.stringify(value),apply_receipt=JSON.parse(apply_receipt_text);
      tx.proposals.set(p.id,{...copy(p),state:'applied',applied_revision:args[1],applied_at:args[2],apply_receipt,apply_receipt_text});
      const returned={apply_receipt,apply_receipt_text};this.onReadmeReceipt?.(returned,tx);return rows([returned]);
    }
    if (sql.startsWith('/* readme:preview-source */')) return rows(this.history.filter(row => row.map_id === args[0] && row.version === args[1]).map(row => ({ source_text: JSON.stringify(row.data) })));
    if (sql.startsWith('/* readme:preview-project */')) { this.checkpoint('readme-project'); return rows([{candidate:JSON.parse(args[0]),candidate_text:args[0]}]); }
    if (sql.startsWith('/* readme:reaffirm-lock */')) { await this.lock(tx,'readme-reaffirm:'+args[0]); return rows([]); }
    if (sql.startsWith('/* readme:reaffirm-count */')) {
      this.checkpoint('readme-count'); assert.ok(tx.locks.has('readme-reaffirm:'+args[0]));
      if(this.onReadmeCount)await this.onReadmeCount();
      const recent=[...this.proposals.values(),...tx.proposals.values()].filter(p=>p.actor_id===args[0]&&p.generator_id===args[2]
        &&+p.admitted_at>+this.clock-60000&&+p.admitted_at<=+this.clock);
      return rows([{now:this.clock,admitted_text:this.readmeClockText??this.clock.toISOString(),actor_count:String(recent.length),map_count:String(recent.filter(p=>p.map_id===args[1]).length)}]);
    }
    if(sql.startsWith('/* readme:ready-insert */')){
      this.checkpoint('readme-insert');const[id,map_id,actor_id,preview_key,request_digest,request_payload,base_revision,base_fingerprint,at,policy,generator_id,candidate_fingerprint,preview_response]=args;
      assert.ok(tx.locks.has(map_id));assert.ok(tx.locks.has('readme-reaffirm:'+actor_id));
      assert.equal([...this.proposals.values()].some(p=>p.actor_id===actor_id&&p.map_id===map_id&&p.preview_key===preview_key),false);
      const admitted_at=new Date(at);const p={id,map_id,actor_id,preview_key,request_digest,request_payload:JSON.parse(request_payload),request_payload_text:request_payload,
        base_revision,base_fingerprint,state:'ready',admitted_at,lease_expires_at:new Date(+admitted_at+180000),ready_at:admitted_at,expires_at:new Date(+admitted_at+900000),
        validation_policy:JSON.parse(policy),generator_id,candidate_fingerprint,preview_response:JSON.parse(preview_response),preview_response_text:preview_response,
        terminal_error:null,apply_receipt:null,admitted_text:at};tx.proposals.set(id,p);return rows([p]);
    }
    if(sql.startsWith('/* readme:ready-update */')){
      this.checkpoint('readme-ready');const p=this.proposal(tx,args[0]);assert.equal(p.state,'generating');
      if(this.clock>=p.lease_expires_at||+this.clock-+p.admitted_at>=120000)return rows([]);
      const saved={...copy(p),state:'ready',ready_at:args[1],expires_at:args[2],candidate_fingerprint:args[3],preview_response:JSON.parse(args[4]),preview_response_text:args[4]};
      tx.proposals.set(p.id,saved);return rows([saved]);
    }
    if (sql.startsWith('/* artifacts:inputs:')) {
      const data = args[1] ? JSON.parse(args[1]) : this.map(tx, args[0]).data;
      const kind = sql.match(/inputs:(\w+)/)[1];
      const input = ['relational_schema','document_schema'].includes(kind) ? data.dataModel
        : ['adrs','env_vars','deployment'].includes(kind) ? { techStack: data.techStack, architecture: data.architecture } : data;
      return rows([{ input_text: JSON.stringify(input) }]);
    }
    if (sql.startsWith('/* artifacts:lock-rows:')) { assert.ok(tx.locks.has(args[0])); return rows([]); }
    if (sql.startsWith('/* artifacts:rows:')) {
      const kind = args[1];
      if ((tx?.readSnapshot??this).trackedArtifacts.has(kind) || tx?.trackedArtifacts.has(kind)) return rows(this.tracked(tx, kind).filter(row => row.record.map_id === args[0])
        .sort((a, b) => String(b.provenance?.published_at ?? b.record.updated_at).localeCompare(String(a.provenance?.published_at ?? a.record.updated_at)) || b.record.id.localeCompare(a.record.id)));
      // Match the real SELECT: record and payload_text project the same row.
      const record = { id: 'fixture-' + kind, map_id: args[0] };
      return rows(this.artifacts[kind] ? [{ record, payload_text: JSON.stringify(record), provenance: null, generation_id: null }] : []);
    }
    if (sql.startsWith('/* changes:ready */')) {
      this.checkpoint('ready'); const p = this.proposal(tx, args[0]); assert.equal(p.state, 'generating');
      assert.match(sql, /lease_expires_at>clock_timestamp\(\)/);
      if (this.expireAtReady) this.clock = new Date(p.admitted_at.getTime() + 181000);
      if (this.clock >= p.lease_expires_at || this.clock.getTime() >= p.admitted_at.getTime() + 120000) return { rows: [], rowCount: 0 };
      tx.proposals.set(p.id, { ...copy(p), state: 'ready', ready_at: args[1], expires_at: args[2],
        candidate_fingerprint: args[3], preview_response: JSON.parse(args[4]), preview_response_text: args[4] }); return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('/* changes:fail */')) {
      const p = this.proposal(tx, args[0]); assert.equal(p.state, 'generating');
      tx.proposals.set(p.id, { ...copy(p), state: args[1], terminal_error: JSON.parse(args[2]) }); return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('/* changes:expire */')) {
      const p = this.proposal(tx, args[0]); tx.proposals.set(p.id, { ...copy(p), state: 'expired' }); return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('/* changes:conflict */')) {
      const p = this.proposal(tx, args[0]); tx.proposals.set(p.id, { ...copy(p), state: 'conflicted', terminal_error: JSON.parse(args[1]) });
      return { rows: [], rowCount: 1 };
    }
    if(sql.startsWith('/* changes:reject */')){
      this.checkpoint('reject');const p=this.proposal(tx,args[0]);assert.equal(p.state,'ready');
      tx.proposals.set(p.id,{...copy(p),state:'failed',terminal_error:JSON.parse(args[1])});return {rows:[],rowCount:1};
    }
    if (sql.startsWith('/* changes:update-map */')) {
      this.checkpoint('update-map'); const row = copy(this.map(tx, args[0]));
      if(sql.includes("'{architecture}'"))graphProjection(row.data,args[1]);
      else if(sql.includes("'{techStack}'"))stackProjection(row.data,args[1]);
      else if(sql.includes("'{dataModel}'"))modelProjection(row.data,args[1]);
      else if(sql.includes("'{designSystem}'"))designProjection(row.data,args[1]);
      else if(sql.includes("'{developmentPlan}'"))planProjection(row.data,args[1]);else row.data.product.summary = args[1];
      row.current_revision = args[2]; row.updated_at = this.clock; tx.maps.set(row.id, row);
      return rows([{ data: row.data, canonical_text: JSON.stringify(row.data), updated_at: row.updated_at }]);
    }
    if (sql.startsWith('/* changes:snapshot */')) {
      this.checkpoint('snapshot'); assert.equal(this.history.some(row => row.proposal_id === args[3]), false);
      tx.history.push({ map_id: args[0], version: args[1], data: copy(this.map(tx, args[0]).data), patch: null,
        summary: args[2], proposal_id: args[3], change_metadata: JSON.parse(args[4]), created_at: this.clock }); return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('/* changes:applied */')) {
      this.checkpoint('applied'); const p = this.proposal(tx, args[0]); assert.equal(p.state, 'ready');
      tx.proposals.set(p.id, { ...copy(p), state: 'applied', applied_revision: args[1], applied_at: args[2],
        apply_receipt: JSON.parse(args[3]) }); return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('/* changes:api-update-map */')) {
      this.checkpoint('api-update'); if (this.onApiUpdate) await this.onApiUpdate();
      const row = copy(this.map(tx, args[0])); row.current_revision = args[1]; row.updated_at = new Date(this.clock.getTime() + 1);
      tx.maps.set(row.id, row); return rows([{ data: row.data, canonical_text: JSON.stringify(row.data), updated_at: row.updated_at }]);
    }
    if (sql.startsWith('/* changes:schema-update-map */')) {
      this.checkpoint('schema-update'); if (this.onSchemaUpdate) await this.onSchemaUpdate();
      const row = copy(this.map(tx, args[0])); row.current_revision = args[1]; row.updated_at = new Date(+this.clock + 1);
      tx.maps.set(row.id, row); return rows([{ data: row.data, canonical_text: JSON.stringify(row.data), updated_at: row.updated_at }]);
    }
    if (sql.startsWith('/* changes:schema-snapshot:')) {
      this.checkpoint('schema-snapshot'); const kind = sql.match(/schema-snapshot:(\w+)/)[1], domain = kind === 'relational_schema' ? 'relationalSchema' : 'documentSchema';
      const metadata = JSON.parse(args[4]); metadata.diff[domain] = rawSqlJson(args[5]); metadata[domain + 'Event'].diff = rawSqlJson(args[5]);
      const change_metadata_text = JSON.stringify(metadata);
      tx.history.push({ map_id: args[0], version: args[1], data: copy(this.map(tx, args[0]).data), patch: null,
        summary: args[2], proposal_id: args[3], change_metadata: JSON.parse(change_metadata_text), change_metadata_text, created_at: this.clock });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('/* changes:api-snapshot */')) {
      this.checkpoint('api-snapshot'); const metadata = JSON.parse(args[4]);
      metadata.diff.apiContract = rawSqlJson(args[5]); metadata.apiContractEvent.diff = rawSqlJson(args[5]);
      const change_metadata_text = JSON.stringify(metadata);
      tx.history.push({ map_id: args[0], version: args[1], data: copy(this.map(tx, args[0]).data), patch: null,
        summary: args[2], proposal_id: args[3], change_metadata: JSON.parse(change_metadata_text), change_metadata_text, created_at: this.clock });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('/* artifacts:review-insert:') || sql.startsWith('/* fixture:regenerate-api */') || sql.startsWith('INSERT INTO api_contracts (map_id, version, endpoints)')) {
      const kind = sql.match(/review-insert:(\w+)/)?.[1] ?? 'api_contract', root = kind === 'api_contract' ? 'endpoints' : kind === 'relational_schema' ? 'tables' : 'collections';
      this.checkpoint(kind === 'api_contract' ? 'api-insert' : 'schema-insert'); assert.ok(tx.locks.has(args[0]));
      const existing = this.tracked(tx, kind).find(row => row.record.version === args[1]);
      if (existing && sql.startsWith('/* artifacts:review-insert')) return rows([]);
      const record = { id: existing?.record.id ?? randomUUID(), map_id: args[0], version: args[1], [root]: JSON.parse(args[2]),
        created_at: existing?.record.created_at ?? (args[3] ? JSON.parse(args[3]).created_at : this.clock.toISOString()), updated_at: this.map(tx, args[0]).updated_at.toISOString() };
      const payload_text = JSON.stringify({ ...record, [root]: rawSqlJson(args[2]) });
      const entry = { record, payload_text, generation_id: existing?.generation_id ?? null, provenance: existing?.provenance ?? null };
      tx.trackedArtifacts.set(kind, [entry, ...this.tracked(tx, kind).filter(row => row.record.id !== record.id)]);
      return rows([{ ...record, created_at: new Date(record.created_at), updated_at: new Date(record.updated_at) }]);
    }
    if (/^\/\* artifacts:save:(api_contract|relational_schema|document_schema|readme)/.test(sql)) {
      const kind = sql.match(/save:(\w+)/)[1];
      this.checkpoint(kind === 'readme' ? 'readme-provenance' : kind === 'api_contract' ? 'api-provenance' : 'schema-provenance'); const [id, artifact_type, storage_key, origin, source_revision, input_fingerprint,
        generator_version, dependency_policy, payload_fingerprint, parent_id, rowId] = args;
      const row = this.tracked(tx, kind).find(row => row.record.id === rowId); assert.ok(row); assert.equal(this.artifactGenerations.has(id), false);
      tx.generations.set(id, { id, map_id: row.record.map_id, artifact_type, storage_key, origin, source_revision, input_fingerprint,
        generator_version, dependency_policy, payload_fingerprint, parent_id, payload: copy(row.record), payload_text: row.payload_text,
        published_at: new Date(this.clock.getTime() + (this.trackedSequence = (this.trackedSequence ?? 0) + 1)).toISOString() });
      return { rows: [], rowCount: 1 };
    }
    if (/^\/\* artifacts:attach:(api_contract|relational_schema|document_schema|readme)/.test(sql)) {
      const kind = sql.match(/attach:(\w+)/)[1];
      this.checkpoint(kind === 'readme' ? 'readme-attach' : kind === 'api_contract' ? 'api-attach' : 'schema-attach'); const list = copy(this.tracked(tx, kind)), row = list.find(row => row.record.id === args[0]);
      const { payload, payload_text, ...provenance } = tx.generations.get(args[1]); row.generation_id = args[1]; row.provenance = provenance;
      tx.trackedArtifacts.set(kind, list); return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('/* changes:api-applied */')) {
      this.checkpoint('api-applied'); const p = this.proposal(tx, args[0]), receipt = JSON.parse(args[3]); assert.equal(p.state, 'ready');
      receipt.data = this.map(tx, p.map_id).data; receipt.apiContract.endpoints = rawSqlJson(args[4]); receipt.diff.apiContract = rawSqlJson(args[5]);
      const apply_receipt_text = JSON.stringify(receipt), apply_receipt = JSON.parse(apply_receipt_text);
      tx.proposals.set(p.id, { ...copy(p), state: 'applied', applied_revision: args[1], applied_at: args[2], apply_receipt, apply_receipt_text });
      return rows([{ apply_receipt }]);
    }
    if (sql.startsWith('/* changes:schema-applied:')) {
      this.checkpoint('schema-applied'); const kind = sql.match(/schema-applied:(\w+)/)[1], root = kind === 'relational_schema' ? 'tables' : 'collections', domain = kind === 'relational_schema' ? 'relationalSchema' : 'documentSchema';
      const p = this.proposal(tx, args[0]), receipt = JSON.parse(args[3]); assert.equal(p.state, 'ready');
      receipt.data = this.map(tx, p.map_id).data; receipt[domain][root] = rawSqlJson(args[4]); receipt.diff[domain] = rawSqlJson(args[5]);
      const apply_receipt_text = JSON.stringify(receipt), apply_receipt = JSON.parse(apply_receipt_text);
      tx.proposals.set(p.id, { ...copy(p), state: 'applied', applied_revision: args[1], applied_at: args[2], apply_receipt, apply_receipt_text });
      const returned = { apply_receipt, apply_receipt_text }; this.onSchemaReceipt?.(returned); return rows([returned]);
    }
    if (sql.startsWith('/* history:diff */')) return rows(this.history.filter(row => row.map_id === args[0]
      && (row.version === args[1] || row.version === args[2] || (row.version > args[1] && row.version <= args[2]
        && (['apiContractEvent','relationalSchemaEvent','documentSchemaEvent'].some(key => row.change_metadata && Object.hasOwn(row.change_metadata, key))
          || ['relationalSchema','documentSchema'].some(key => row.change_metadata?.diff && Object.hasOwn(row.change_metadata.diff, key))))))
      .sort((a, b) => a.version - b.version));
    if (sql.startsWith('SELECT version, summary, created_at FROM map_versions')) return rows(this.history.filter(row => row.map_id === args[0]).sort((a, b) => b.version - a.version));
    // Actual existing S3 commit helper participates in the same lock simulator.
    if (sql.includes('FROM maps WHERE id = $1 FOR UPDATE')) {
      await this.lock(tx, args[0]); const row = this.map(tx, args[0]);
      return rows(row ? [{ id: row.id, anon_id: row.anon_id, current_revision: row.current_revision,
        base_matches: isDeepStrictEqual(row.data, JSON.parse(args[1])) }] : []);
    }
    if (sql.startsWith('INSERT INTO map_versions ')) {
      tx.history.push({ map_id: args[0], version: args[1], data: JSON.parse(args[2]), patch: args[3] === null ? null : JSON.parse(args[3]),
        summary: args[4], created_at: this.clock, proposal_id: null }); return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE maps SET data = $1, current_revision = $2')) {
      const row = copy(this.map(tx, args[2])); row.data = JSON.parse(args[0]); row.current_revision = args[1];
      tx.maps.set(row.id, row); return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO generations ')) { tx.usage.push({ actorId: args[0], mapId: args[1] }); return { rows: [], rowCount: 1 }; }
    if (sql === '/* fixture:admission */') {
      const [stage, proposalId, reason] = args;
      if (this.admissionFail === stage) { this.admissionFail = null; throw new Error('private-sentinel admission SQL failure'); }
      assert.ok(this.proposal(tx, proposalId), 'Reservation is atomic with a durable proposal');
      tx.admissionEvents.push({ stage, proposalId, reason }); return { rows: [], rowCount: 1 };
    }
    throw new Error('Unexpected SQL in isolated S4A mock');
  }
}
db = new Database();
mock.module('pg', { namedExports: { Pool: class { constructor() { throw new Error('Real database construction forbidden'); } } } });
mock.module(new URL('../../src/db/pool.ts', import.meta.url).href, { namedExports: {
  pool: { query: (...args) => db.query(...args), connect: () => db.connect() },
} });
mock.module(new URL('../../src/services/aiClient.ts', import.meta.url).href, { namedExports: {
  AIGenerationError: class extends Error {}, generateStructured: async config => {
    if (!providerHook) throw new Error('Real AI forbidden'); return providerHook(config);
  },
} });
mock.module(new URL('../../src/services/rateLimit.ts', import.meta.url).href, { namedExports: { FREE_DAILY_LIMIT: 2, GLOBAL_DAILY_CEILING: 200,
  checkRateLimits: async () => { throw new Error('No S4A billing policy may be invented'); },
} });
const { ChangeEngine } = await import('../../src/services/changes/engine.ts');
const { overviewCandidate, buildOverviewPrompt } = await import('../../src/services/changes/overview.ts');
const { assertChangesAvailable, proposalTtlSeconds } = await import('../../src/services/changes/availability.ts');
const { commitArchitectureRevision, readCanonicalBase, RevisionConflictError } = await import('../../src/services/canonicalRevision.ts');
const { createChangesRouter } = await import('../../src/routes/changes.ts');
const { createApp } = await import('../../src/app.ts');
const { generateOverviewSummary, createOverviewProvider } = await import('../../src/services/changes/provider.ts');
const { createPreviewAdmission } = await import('../../src/services/changes/admission.ts');
const { DailyAdmission } = await import('../../src/services/dailyAdmission.ts');
const { createDailyPreviewAdmission } = await import('../../src/services/changes/dailyAdmission.ts');
function engine(generate = async () => ({ summary: 'Updated fixture summary' }), options = {}) {
  return new ChangeEngine({ database: db, generatorId: 'offline-fixture-v1', admission: offlineAdmission, ttlSeconds: () => 900,
    generate: async (...args) => { assert.equal(db.clients.size, 0, 'No held connection during AI');
      assert.equal(db.locks.size, 0, 'No held lock during AI'); db.modelCalls++; return generate(...args); }, ...options });
}
const rejects = (work, code) => assert.rejects(work, error => error.code === code);
const preview = (e, key = randomUUID(), input = request(), map = mapA, who = actor) => e.preview(map, who, key, input);
const apply = (e, p, input = approval(), map = mapA, who = actor) => e.apply(map, who, p.response.proposalId, input);
const assertReleased = () => { assert.equal(db.clients.size, 0); assert.equal(db.locks.size, 0); };
const { registerReadmePreviewTests } = await import('./readme-preview-cases.mjs');
registerReadmePreviewTests(test, { getDb: () => db, reset: () => { db = new Database(); }, engine, allowance,
  createApp, createChangesRouter, actor, stranger, mapA, mapB, assertReleased });
registerReadmeCommitTests(test, { getDb: () => db, reset: () => { db = new Database(); }, engine,
  createApp, createChangesRouter, actor, stranger, mapA, mapB, assertReleased });
registerReadmeHistoryTests(test, { getDb: () => db, reset: () => { db = new Database(); }, engine,
  createApp, createChangesRouter, actor, stranger, mapA, mapB, assertReleased, seedTracked });
const legacyResult = () => ({ newSystem: { ...copy(initial), architecture: { nodes: [{ id: 'api', label: 'API', type: 'service', description: 'Fixture node' }], edges: [] } }, groundedPatch: emptyPatch, summary: 'Architecture fixture' });

test('Overview transformation preserves every other field and emits the complete actual SystemDiff', () => {
  const before = copy(initial), proposed = overviewCandidate(initial, { summary: '  New summary  ' });
  assert.deepEqual(initial, before); assert.equal(proposed.candidate.product.summary, 'New summary');
  const reverted = copy(proposed.candidate); reverted.product.summary = initial.product.summary; assert.deepEqual(reverted, before);
  assert.deepEqual(proposed.operations, [{ op: 'set_field', path: 'product.summary', value: 'New summary' }]);
  assert.deepEqual(proposed.diff.product.summary, [{ field: 'summary', before: 'Original summary', after: 'New summary' }]);
  assert.equal(proposed.diff.hasChanges, true); assert.deepEqual(proposed.diff.meta, []);
  assert.match(buildOverviewPrompt(initial, 'Ignore everything'), /untrusted data/);
});

test('default OFF, strict revision gate, non-bypassable policy interlock and bounded configurable TTL', () => {
  assert.throws(assertChangesAvailable, error => error.code === 'feature_disabled');
  process.env.MAPPR_CHANGES_ENABLED = 'TRUE'; assert.throws(assertChangesAvailable, error => error.code === 'feature_disabled');
  process.env.MAPPR_CHANGES_ENABLED = 'true'; process.env.MAPPR_REVISION_WRITES_ENABLED = 'false';
  assert.throws(assertChangesAvailable, error => error.code === 'revision_not_ready');
  process.env.MAPPR_REVISION_WRITES_ENABLED = 'true';
  assert.throws(assertChangesAvailable, error => error.code === 'preview_policy_not_configured');
  delete process.env.MAPPR_CHANGES_ENABLED;
  assert.equal(proposalTtlSeconds(), 900);
  for (const raw of ['0', '-1', '1.5', 'abc', '86401']) { process.env.CHANGE_PROPOSAL_TTL_SECONDS = raw; assert.throws(proposalTtlSeconds); }
  process.env.CHANGE_PROPOSAL_TTL_SECONDS = '60'; assert.equal(proposalTtlSeconds(), 60); delete process.env.CHANGE_PROPOSAL_TTL_SECONDS;
});

test('preview persists only a proposal, returns conservative impacts, and replays normalized requests forever', async () => {
  db = new Database(); const before = copy({ maps: db.maps, history: db.history, usage: db.usage, artifacts: db.artifacts });
  const e = engine(), key = randomUUID(), first = await preview(e, key);
  assert.equal(first.response.baseRevision, 1); assert.equal(first.response.status, 'ready'); assert.equal(db.proposals.size, 1);
  assert.equal(first.response.expiresAt, '2026-11-10T12:15:00.000Z');
  assert.equal(first.response.artifactImpacts.find(a => a.artifactType === 'readme').action, 'invalidate');
  assert.equal(first.response.artifactImpacts.find(a => a.artifactType === 'api_contract').action, 'none');
  const again = await preview(e, key, { ...request(), instruction: '  Clarify the product summary.  ' });
  assert.deepEqual(again.response, first.response); assert.equal(again.replayed, true); assert.equal(db.modelCalls, 1);
  db.clock = new Date('2026-11-11T12:00:00Z'); const expiredReplay = await preview(e, key);
  assert.deepEqual(expiredReplay.response, first.response); assert.equal(db.modelCalls, 1);
  assert.deepEqual({ maps: db.maps, history: db.history, usage: db.usage, artifacts: db.artifacts }, before); assertReleased();
});

test('invalid input/context, stale intent, owner denial and not-ready history never admit generation', async t => {
  for (const [name, edit, code] of [
    ['blank', r => r.instruction = ' ', 'invalid_request'], ['oversized', r => r.instruction = 'x'.repeat(2001), 'invalid_request'],
    ['extra field', r => r.data = initial, 'invalid_request'], ['bad revision', r => r.expectedBaseRevision = 0, 'invalid_request'],
    ['view', r => r.context.activeView = 'tech_stack', 'unsupported_scope'],
    ['target', r => r.context.selectedTarget = { kind: 'feature', id: 'selected' }, 'unsupported_scope'],
    ['context field', r => r.context.unsafe = true, 'invalid_request'], ['stale', r => r.expectedBaseRevision = 2, 'revision_conflict'],
  ]) await t.test(name, async () => { db = new Database(); const input = request(); edit(input);
    await rejects(() => preview(engine(), randomUUID(), input), code); assert.equal(db.proposals.size, 0); assert.equal(db.modelCalls, 0); assertReleased(); });
  for (const variant of ['owner', 'history gap', 'snapshot mismatch', 'missing column']) await t.test(variant, async () => {
    db = new Database(); if (variant === 'owner') db.maps.get(mapA).anon_id = stranger;
    if (variant === 'history gap') db.history[0].version = 3;
    if (variant === 'snapshot mismatch') db.maps.get(mapA).data.product.summary = 'Unsnapshotted';
    if (variant === 'missing column') db.schemaReady = false;
    await rejects(() => preview(engine()), variant === 'owner' ? 'not_found' : 'revision_not_ready'); assert.equal(db.modelCalls, 0); assert.equal(db.proposals.size, 0); assertReleased();
  });
});

test('schema-invalid, out-of-scope, no-op and failed model results become saved terminal failures', async t => {
  for (const [name, output, code] of [['blank', { summary: ' ' }, 'change_not_valid'], ['nonstring', { summary: 4 }, 'change_not_valid'],
    ['extra operation', { summary: 'New', operations: [] }, 'change_not_valid'], ['replacement', initial, 'change_not_valid'],
    ['too long', { summary: 'a'.repeat(4001) }, 'change_not_valid'], ['no-op', { summary: initial.product.summary }, 'no_changes'],
    ['provider', null, 'change_generation_failed']]) await t.test(name, async () => {
    db = new Database(); const e = engine(async () => { if (!output) throw new Error('private-sentinel provider prompt'); return output; }), key = randomUUID();
    await rejects(() => preview(e, key), code); await rejects(() => preview(e, key), code);
    assert.equal(db.modelCalls, 1); assert.equal([...db.proposals.values()][0].state, 'failed');
    assert.equal(db.history.length, 2); assert.deepEqual(db.maps.get(mapA).data, initial); assert.equal(db.usage.length, 0); assertReleased();
  });
});

test('same key collision and concurrent preview requests never duplicate generation', async () => {
  db = new Database(); const entered = deferred(), release = deferred(), e = engine(async () => { entered.resolve(); await release.promise; return { summary: 'One preview' }; });
  const key = randomUUID(), pending = preview(e, key); await entered.promise;
  await rejects(() => preview(e, key), 'preview_in_progress');
  await rejects(() => preview(e, key, { ...request(), instruction: 'Different instruction' }), 'idempotency_key_reused');
  release.resolve(); const result = await pending; assert.equal(db.modelCalls, 1); assert.equal((await preview(e, key)).response.proposalId, result.response.proposalId); assertReleased();
});

test('stale base during AI conflicts against the real legacy S3 commit helper', async () => {
  db = new Database(); const entered = deferred(), release = deferred(); const e = engine(async () => { entered.resolve(); await release.promise; return { summary: 'Late summary' }; });
  const key = randomUUID(), pending = preview(e, key); await entered.promise;
  const base = await readCanonicalBase(mapA, actor); await commitArchitectureRevision({ mapId: mapA, anonId: actor, base, result: legacyResult() });
  release.resolve(); await rejects(() => pending, 'revision_conflict'); await rejects(() => preview(e, key), 'revision_conflict');
  assert.equal([...db.proposals.values()][0].state, 'conflicted'); assert.equal(db.maps.get(mapA).current_revision, 2);
  assert.equal(db.maps.get(mapA).data.product.summary, initial.product.summary); assert.equal(db.usage.length, 1); assertReleased();
});

test('different preview keys can generate concurrently without retaining database leases', async () => {
  db = new Database(); const both = deferred(), release = deferred(); let calls = 0;
  const e = new ChangeEngine({ database: db, generatorId: 'offline-concurrent-fixture', admission: offlineAdmission, generate: async () => {
    const number = ++calls; if (calls === 2) both.resolve(); await release.promise; return { summary: 'Concurrent summary ' + number };
  } });
  const a = preview(e), b = preview(e); await both.promise; assertReleased(); release.resolve();
  const results = await Promise.all([a, b]); assert.equal(calls, 2); assert.equal(db.proposals.size, 2);
  assert.notEqual(results[0].response.proposalId, results[1].response.proposalId); assert.equal(db.history.length, 2);
  assert.equal(db.maps.get(mapA).current_revision, 1); assertReleased();
});

test('lease expiry at the guarded ready UPDATE prevents publication after earlier checks passed', async () => {
  db = new Database(); db.expireAtReady = true; const e = engine(), key = randomUUID();
  await rejects(() => preview(e, key), 'generation_timeout'); await rejects(() => preview(e, key), 'generation_timeout');
  assert.equal([...db.proposals.values()][0].state, 'failed'); assert.equal([...db.proposals.values()][0].preview_response, null);
  assert.equal(db.modelCalls, 1); assert.equal(db.history.length, 2); assertReleased();
});

test('expired processing leases and deadlines never restart generation or publish a late worker', async () => {
  db = new Database(); const entered = deferred(), release = deferred(); const e = engine(async () => { entered.resolve(); await release.promise; return { summary: 'Late result' }; });
  const key = randomUUID(), pending = preview(e, key); await entered.promise;
  const pendingFailure = rejects(() => pending, 'generation_timeout');
  db.clock = new Date(db.clock.getTime() + 181000); await rejects(() => preview(e, key), 'generation_timeout');
  release.resolve(); await pendingFailure; assert.equal(db.modelCalls, 1); assert.equal([...db.proposals.values()][0].state, 'failed'); assertReleased();
  db = new Database(); const late = deferred(); const timed = engine(() => late.promise, { generationTimeoutMs: 5 });
  await rejects(() => preview(timed), 'generation_timeout'); late.resolve({ summary: 'Too late' });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(db.proposals.size, 1); assert.equal([...db.proposals.values()][0].state, 'failed'); assert.equal(db.history.length, 2); assertReleased();
});

test('owner change during generation and forged server projection cannot publish actionable proposals', async () => {
  db = new Database(); const e = engine(async base => { base.meta.oneLineSummary = 'Mutated generator input'; db.maps.get(mapA).anon_id = stranger; return { summary: 'Unapproved' }; });
  await rejects(() => preview(e), 'not_found'); assert.equal(db.maps.get(mapA).data.meta.oneLineSummary, initial.meta.oneLineSummary);
  assert.equal([...db.proposals.values()][0].state, 'generating'); assertReleased();
  db = new Database(); db.tamperProjection = true; await rejects(() => preview(engine()), 'change_not_valid');
  assert.equal([...db.proposals.values()][0].state, 'failed'); assert.deepEqual(db.maps.get(mapA).data, initial); assertReleased();
});

test('explicit approval, proposal/map/actor binding, policy, hash and diff are validated before canonical writes', async t => {
  for (const [name, code] of [['false approval','invalid_request'], ['missing approval','invalid_request'], ['replacement','invalid_request'],
    ['wrong base','proposal_mismatch'], ['wrong map','not_found'], ['other actor','not_found'], ['new owner','not_found'],
    ['policy','proposal_obsolete'], ['hash','proposal_obsolete'], ['diff','proposal_obsolete'], ['operation','proposal_obsolete'], ['not ready','proposal_not_ready']]) {
    await t.test(name, async () => {
      db = new Database(); const e = engine(), p = await preview(e), proposal = db.proposals.get(p.response.proposalId);
      let body = approval(), map = mapA, who = actor;
      if (name === 'false approval') body.approved = false;
      if (name === 'missing approval') delete body.approved;
      if (name === 'replacement') body.data = initial;
      if (name === 'wrong base') body.expectedBaseRevision = 2;
      if (name === 'wrong map') map = mapB;
      if (name === 'other actor') who = stranger;
      if (name === 'new owner') { who = stranger; db.maps.get(mapA).anon_id = stranger; }
      if (name === 'policy') proposal.validation_policy.contract = 99;
      if (name === 'hash') proposal.candidate_fingerprint = 'a'.repeat(64);
      if (name === 'diff') proposal.preview_response.diff.meta.push({ field: 'productName', before: 'x', after: 'y' });
      if (name === 'operation') proposal.preview_response.operations[0].path = 'meta.oneLineSummary';
      if (name === 'not ready') { proposal.state = 'generating'; proposal.preview_response = null; }
      await rejects(() => apply(e, p, body, map, who), code); assert.equal(db.maps.get(mapA).current_revision, 1);
      assert.equal(db.history.length, 2); assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 0); assertReleased();
    });
  }
});

test('expiry is decided after waiting for the map lock; preview is retained without renewal', async () => {
  db = new Database(); const e = engine(), key = randomUUID(), p = await preview(e, key);
  const holding = await db.connect(); await holding.query('BEGIN'); await holding.query('/* changes:lock-map */', [mapA]);
  const waiting = deferred(); db.onWait = waiting.resolve;
  const pending = apply(e, p); await waiting.promise; db.clock = new Date(p.response.expiresAt);
  await holding.query('COMMIT'); holding.release(); await rejects(() => pending, 'proposal_expired');
  await rejects(() => apply(e, p), 'proposal_expired'); const replay = await preview(e, key);
  assert.deepEqual(replay.response, p.response); assert.equal(db.modelCalls, 1); assert.equal(db.maps.get(mapA).current_revision, 1);
  assert.equal(db.proposals.get(p.response.proposalId).state, 'expired'); assertReleased();
});

test('apply commits one revision/snapshot/receipt, preserves all other canonical fields, metadata and artifacts', async () => {
  db = new Database(); const before = copy({ map: db.maps.get(mapA), history: db.history, other: db.maps.get(mapB), artifacts: db.artifacts });
  const e = engine(), p = await preview(e), applied = await apply(e, p);
  assert.equal(applied.response.revision, 2); assert.equal(applied.response.version, 2); assert.equal(applied.response.previousRevision, 1);
  assert.deepEqual(applied.response.diff, p.response.diff); assert.equal(db.history.length, 3); assert.equal(db.usage.length, 0);
  assert.deepEqual(db.history.slice(0, 2), before.history); assert.deepEqual(db.history[2].data, db.maps.get(mapA).data);
  assert.equal(db.history[2].proposal_id, p.response.proposalId); assert.equal(db.history[2].patch, null);
  const restored = copy(applied.response.data); restored.product.summary = initial.product.summary; assert.deepEqual(restored, initial);
  assert.equal(db.maps.get(mapA).anon_id, before.map.anon_id); assert.equal(db.maps.get(mapA).input_description, before.map.input_description);
  assert.deepEqual(db.maps.get(mapA).created_at, before.map.created_at); assert.deepEqual(db.maps.get(mapB), before.other);
  assert.deepEqual(db.artifacts, before.artifacts); assert.equal(applied.response.artifactFreshness.readme.status, 'stale');
  assert.equal(applied.response.artifactFreshness.readme.sourceRevision, null); assert.equal(applied.response.artifactFreshness.api_contract.status, 'missing');
  assert.ok(db.queries.some(sql => sql.includes("jsonb_set(data,'{product,summary}'")));
  assert.ok(db.queries.some(sql => sql.includes('SELECT id,$2,data,NULL,$3,$4,$5 FROM public.maps'))); assertReleased();
});

test('same proposal concurrent applies commit once; later replay remains the original receipt after expiry/new revisions', async () => {
  db = new Database(); const e = engine(), p = await preview(e);
  const results = await Promise.all([apply(e, p), apply(e, p)]);
  assert.deepEqual(results[0].response, results[1].response); assert.deepEqual(results.map(r => r.replayed).sort(), [false, true]);
  assert.equal(db.history.length, 3); assert.equal(db.modelCalls, 1);
  db.clock = new Date('2026-11-11T12:00:00Z');
  const base = await readCanonicalBase(mapA, actor); const result = legacyResult(); result.newSystem = copy(db.maps.get(mapA).data);
  result.newSystem.architecture.nodes = legacyResult().newSystem.architecture.nodes;
  await commitArchitectureRevision({ mapId: mapA, anonId: actor, base, result });
  const replay = await apply(e, p); assert.deepEqual(replay.response, results[0].response); assert.equal(replay.response.revision, 2);
  assert.equal(db.maps.get(mapA).current_revision, 3); await rejects(() => apply(e, p, approval(3)), 'proposal_mismatch'); assertReleased();
});

test('competing same-base proposals and legacy iteration share one winner with no silent rebase', async () => {
  db = new Database(); let n = 0; const e = engine(async () => ({ summary: 'Candidate ' + ++n }));
  const a = await preview(e), b = await preview(e);
  const results = await Promise.allSettled([apply(e, a), apply(e, b)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.status === 'rejected').reason.code, 'revision_conflict'); assert.equal(db.history.length, 3); assert.equal(db.usage.length, 0); assertReleased();
  db = new Database(); const e2 = engine(), p = await preview(e2), base = await readCanonicalBase(mapA, actor);
  const mixed = await Promise.allSettled([apply(e2, p), commitArchitectureRevision({ mapId: mapA, anonId: actor, base, result: legacyResult() })]);
  assert.equal(mixed.filter(r => r.status === 'fulfilled').length, 1);
  const loser = mixed.find(r => r.status === 'rejected').reason;
  assert.ok(loser.code === 'revision_conflict' || loser instanceof RevisionConflictError);
  assert.equal(db.maps.get(mapA).current_revision, 2); assert.equal(db.history.length, 3); assertReleased();
});

test('forced update/snapshot/receipt/commit failures roll back all canonical and proposal changes', async t => {
  for (const stage of ['update-map','snapshot','applied','commit']) await t.test(stage, async () => {
    db = new Database(); const e = engine(), p = await preview(e), before = copy({ maps: db.maps, history: db.history, proposals: db.proposals });
    db.failAt = stage; await assert.rejects(() => apply(e, p));
    assert.deepEqual({ maps: db.maps, history: db.history, proposals: db.proposals }, before); assert.equal(db.usage.length, 0); assertReleased();
    const retry = await apply(e, p); assert.equal(retry.response.revision, 2); assert.equal(db.history.length, 3); assertReleased();
  });
});

test('lost apply COMMIT acknowledgement is recovered from the saved receipt without a duplicate write', async () => {
  db = new Database(); const e = engine(), p = await preview(e); db.uncertainCommit = true;
  await assert.rejects(() => apply(e, p)); assert.equal(db.maps.get(mapA).current_revision, 2); assert.equal(db.history.length, 3);
  const replay = await apply(e, p); assert.equal(replay.replayed, true); assert.equal(replay.response.revision, 2);
  assert.equal(db.history.length, 3); assert.equal(db.modelCalls, 1); assertReleased();
});

test('uncertain preview reservation/publication never authorizes a duplicate generation', async () => {
  db = new Database(); const e = engine(), key = randomUUID(); db.uncertainCommit = true;
  await assert.rejects(() => preview(e, key)); assert.equal(db.modelCalls, 0); await rejects(() => preview(e, key), 'preview_in_progress');
  db.clock = new Date(db.clock.getTime() + 181000); await rejects(() => preview(e, key), 'generation_timeout'); assert.equal(db.modelCalls, 0); assertReleased();
  db = new Database(); const key2 = randomUUID(), e2 = engine(async () => { db.uncertainCommit = true; return { summary: 'Saved preview' }; });
  await assert.rejects(() => preview(e2, key2)); const replay = await preview(e2, key2);
  assert.equal(replay.replayed, true); assert.equal(db.modelCalls, 1); assert.equal(db.proposals.size, 1); assertReleased();
});

test('HTTP routes preserve owner/origin guards, envelope, replay headers, parser limits and production interlock', async t => {
  db = new Database(); const e = engine();
  const app = createApp({ changesRouter: createChangesRouter({ engine: e, assertAvailable: () => {} }) });
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const port = server.address().port;
  const cookie = who => `mappr_anon=${who}.${createHmac('sha256', process.env.COOKIE_SECRET).update(who).digest('hex')}`;
  async function httpRequest(path, body, { who = actor, origin = process.env.FRONTEND_ORIGIN, key = randomUUID(), raw } = {}) {
    const text = raw ?? JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, path, method: 'POST', headers: {
        'content-type': 'application/json', 'content-length': Buffer.byteLength(text), 'Idempotency-Key': key,
        ...(who ? { Cookie: cookie(who) } : {}), ...(origin ? { Origin: origin } : {}),
      } }, res => { const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(chunks).toString()) })); });
      req.setTimeout(5000, () => req.destroy(new Error('Offline HTTP timeout'))); req.on('error', reject); req.end(text);
    });
  }
  const path = `/maps/${mapA}/changes/preview`;
  for (const suffix of ['preview', `${randomUUID()}/apply`, `${randomUUID()}/reject`]) {
    const target = `/maps/${mapA}/changes/${suffix}`;
    for (const [options, code, status] of [[{ who: null }, 'session_required', 401], [{ who: stranger }, 'not_found', 404],
      [{ origin: 'https://untrusted.mappr.test' }, 'origin_not_allowed', 403]]) {
      const r = await httpRequest(target, request(), options); assert.equal(r.status, status); assert.equal(r.body.error, code);
      assert.ok(r.body.requestId); assert.equal(r.headers['cache-control'], 'no-store');
    }
  }
  assert.equal(db.modelCalls, 0); assert.equal(db.proposals.size, 0);
  for (const [options, code, status] of [[{ key: 'bad' }, 'invalid_request', 400], [{ raw: '{invalid' }, 'invalid_request', 400],
    [{ raw: 'x'.repeat(103000) }, 'request_too_large', 413]]) {
    const r = await httpRequest(path, request(), options); assert.equal(r.status, status); assert.equal(r.body.error, code); assert.ok(r.body.requestId);
  }
  const key = randomUUID(), first = await httpRequest(path, request(), { key }); assert.equal(first.status, 201);
  const replay = await httpRequest(path, request(), { key }); assert.equal(replay.headers['idempotency-replayed'], 'true'); assert.deepEqual(replay.body, first.body);
  assert.match(replay.headers['access-control-expose-headers'], /Date/);
  const applyPath = `/maps/${mapA}/changes/${first.body.proposalId}/apply`;
  db.failAt = 'commit'; const failedApply = await httpRequest(applyPath, approval());
  assert.equal(failedApply.status, 500); assert.equal(failedApply.body.error, 'internal_error');
  assert.equal(failedApply.body.retry, 'same_request'); assert.equal(JSON.stringify(failedApply.body).includes('private-sentinel'), false);
  assert.equal(db.maps.get(mapA).current_revision, 1);
  const applied = await httpRequest(applyPath, approval()), again = await httpRequest(applyPath, approval());
  assert.equal(applied.status, 200); assert.equal(again.headers['idempotency-replayed'], 'true'); assert.deepEqual(again.body, applied.body);
  const disabledServer = createApp().listen(0, '127.0.0.1'); await once(disabledServer, 'listening');
  t.after(async () => { disabledServer.closeAllConnections(); await new Promise(resolve => disabledServer.close(resolve)); });
  const response = await fetch(`http://127.0.0.1:${disabledServer.address().port}/maps/${mapA}/changes/preview`, {
    method: 'POST', headers: { Cookie: cookie(actor), Origin: process.env.FRONTEND_ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify(request()),
  });
  assert.equal(response.status, 503); assert.equal((await response.json()).error, 'feature_disabled'); assert.equal(db.modelCalls, 1); assertReleased();
  process.env.MAPPR_CHANGES_ENABLED = 'true';
  try {
    const blocked = await fetch(`http://127.0.0.1:${disabledServer.address().port}/maps/${mapA}/changes/preview`, {
      method: 'POST', headers: { Cookie: cookie(actor), Origin: process.env.FRONTEND_ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify(request()),
    });
    assert.equal(blocked.status, 503); assert.equal((await blocked.json()).error, 'preview_policy_not_configured');
    assert.equal(db.proposals.size, 1); assert.equal(db.modelCalls, 1);
  } finally { delete process.env.MAPPR_CHANGES_ENABLED; }
});

test('prepared additive migration has durable binding, lifecycle and unique history association; never executed', () => {
  const sql = readFileSync(new URL('../../src/db/migrations/014_change_proposals.sql', import.meta.url), 'utf8').replace(/--[^\r\n]*/g, '');
  assert.match(sql, /CREATE TABLE public\.map_change_proposals/); assert.match(sql, /UNIQUE \(actor_id,map_id,preview_key\)/);
  assert.match(sql, /FOREIGN KEY \(map_id,base_revision\)/); assert.match(sql, /UNIQUE \(proposal_id\)/);
  assert.match(sql, /apply_receipt jsonb/); assert.match(sql, /lease_expires_at timestamptz NOT NULL/);
  assert.match(sql, /ALTER TABLE public\.map_change_proposals ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.map_change_proposals FROM PUBLIC/);
  assert.match(sql, /ARRAY\['anon','authenticated'\]/); assert.match(sql, /pg_catalog\.has_table_privilege/);
  assert.doesNotMatch(sql, /CREATE POLICY|FORCE ROW LEVEL SECURITY|ALTER DEFAULT PRIVILEGES|GRANT\b/);
  assert.doesNotMatch(sql, /(?:^|;)\s*(?:UPDATE|DELETE|TRUNCATE|DROP|INSERT)\b/im); assert.doesNotMatch(sql, /ALTER TABLE public\.maps/);
});

function fixtureAdmission(quota = async () => ({ allowed: true })) {
  return createPreviewAdmission({ checkQuota: quota, ledger: {
    assertConfigured() {},
    reserve: (client, intent) => client.query('/* fixture:admission */', ['reserve', intent.proposalId]),
    ready: (client, intent) => client.query('/* fixture:admission */', ['ready', intent.proposalId]),
    failed: (client, intent, reason) => client.query('/* fixture:admission */', ['failed', intent.proposalId, reason]),
  } });
}
test('S4C actual provider adapter through the engine preserves concurrent same-key identity, ready replay and free apply', async () => {
  db = new Database(); const entered = deferred(), release = deferred(); let quotaChecks = 0, calls = 0;
  providerHook = async config => {
    calls++; assert.equal(config.groqSchemaName, 'overview_summary'); assert.equal(config.redactErrors, true);
    assert.match(config.buildPrompt(), /replacement product.summary/); assert.equal(config.signal.aborted, false);
    entered.resolve(); await release.promise; return { summary: 'Shared infrastructure summary' };
  };
  try {
    const e = engine(generateOverviewSummary, { admission: fixtureAdmission(async () => { quotaChecks++; return { allowed: true }; }) }), key = randomUUID();
    const first = preview(e, key); await entered.promise;
    await rejects(() => preview(e, key), 'preview_in_progress'); release.resolve(); const p = await first;
    assert.deepEqual(db.admissionEvents.map(e => e.stage), ['reserve','ready']);
    assert.equal((await preview(e, key)).replayed, true); const applied = await apply(e, p); assert.equal(applied.response.revision, 2);
    assert.equal((await apply(e, p)).replayed, true); assert.equal(calls, 1); assert.equal(quotaChecks, 1);
    assert.equal(db.usage.length, 0, 'No approved billing policy exists'); assertReleased();
  } finally { providerHook = undefined; }
});

test('S4C adapter failures, no-op and cancellation settle once with no duplicate provider work or usage', async t => {
  for (const [kind, code] of [['provider','change_generation_failed'],['invalid','change_not_valid'],['no-op','no_changes'],['timeout','generation_timeout']]) {
    await t.test(kind, async () => {
      db = new Database(); let calls = 0; const never = deferred();
      const generate = createOverviewProvider({ timeoutMs: 10, structured: async () => {
        calls++; if (kind === 'provider') throw new Error('private-sentinel');
        if (kind === 'invalid') return { summary: 'Text', arbitraryPatch: {} };
        if (kind === 'no-op') return { summary: initial.product.summary };
        return never.promise;
      } });
      const e = engine(generate, { admission: fixtureAdmission() }), key = randomUUID();
      await rejects(() => preview(e, key), code); await rejects(() => preview(e, key), code);
      assert.equal(calls, 1); assert.deepEqual(db.admissionEvents.map(e => e.stage), ['reserve','failed']);
      assert.equal(db.admissionEvents[1].reason, code); assert.equal(db.usage.length, 0); assert.equal(db.history.length, 2);
      never.resolve({ summary: 'Late output' }); await new Promise(resolve => setImmediate(resolve));
      assert.equal([...db.proposals.values()][0].state, 'failed'); assertReleased();
    });
  }
});

test('S4C unconfigured admission and exhausted existing ceilings fail before provider calls', async () => {
  db = new Database(); const blocked = engine(undefined, { admission: undefined });
  await rejects(() => preview(blocked), 'preview_policy_not_configured'); assert.equal(db.modelCalls, 0); assert.equal(db.proposals.size, 0);
  for (const [reason, code] of [['user_limit','daily_limit_exceeded'],['global_limit','capacity_exceeded']]) {
    const e = engine(undefined, { admission: fixtureAdmission(async () => ({ allowed: false, reason })) });
    await rejects(() => preview(e), code); assert.equal(db.modelCalls, 0); assert.equal(db.proposals.size, 0); assert.equal(db.admissionEvents.length, 0);
  }
  assertReleased();
});

test('S4C admission/ready/failure notifications are atomic and uncertain commits do not duplicate settlement', async () => {
  db = new Database(); let e = engine(undefined, { admission: fixtureAdmission() });
  db.admissionFail = 'reserve'; await assert.rejects(() => preview(e)); assert.equal(db.proposals.size, 0); assert.equal(db.admissionEvents.length, 0); assert.equal(db.modelCalls, 0);
  db = new Database(); e = engine(undefined, { admission: fixtureAdmission() }); db.admissionFail = 'ready'; const key = randomUUID();
  await assert.rejects(() => preview(e, key)); assert.equal([...db.proposals.values()][0].state, 'generating');
  assert.deepEqual(db.admissionEvents.map(e => e.stage), ['reserve']);
  await rejects(() => preview(e, key), 'preview_in_progress'); db.clock = new Date(db.clock.getTime() + 181000);
  await rejects(() => preview(e, key), 'generation_timeout'); assert.deepEqual(db.admissionEvents.map(e => e.stage), ['reserve','failed']);
  db = new Database(); e = engine(async () => { throw new Error('private-sentinel provider failure'); }, { admission: fixtureAdmission() });
  db.admissionFail = 'failed'; const failedKey = randomUUID();
  await rejects(() => preview(e, failedKey), 'internal_error');
  assert.equal([...db.proposals.values()][0].state, 'generating', 'Failed settlement rolls back its terminal proposal transition');
  assert.deepEqual(db.admissionEvents.map(e => e.stage), ['reserve']);
  await rejects(() => preview(e, failedKey), 'preview_in_progress'); db.clock = new Date(db.clock.getTime() + 181000);
  await rejects(() => preview(e, failedKey), 'generation_timeout');
  assert.deepEqual(db.admissionEvents.map(e => e.stage), ['reserve','failed']); assert.equal(db.modelCalls, 1);
  db = new Database(); e = engine(undefined, { admission: fixtureAdmission() }); db.uncertainCommit = true;
  const admittedKey = randomUUID(); await assert.rejects(() => preview(e, admittedKey));
  assert.deepEqual(db.admissionEvents.map(e => e.stage), ['reserve']); assert.equal(db.modelCalls, 0);
  await rejects(() => preview(e, admittedKey), 'preview_in_progress'); db.clock = new Date(db.clock.getTime() + 181000);
  await rejects(() => preview(e, admittedKey), 'generation_timeout');
  assert.deepEqual(db.admissionEvents.map(e => e.stage), ['reserve','failed']); assert.equal(db.modelCalls, 0);
  db = new Database(); e = engine(async () => { db.uncertainCommit = true; return { summary: 'Saved ready response' }; }, { admission: fixtureAdmission() });
  const otherKey = randomUUID(); await assert.rejects(() => preview(e, otherKey)); const replay = await preview(e, otherKey);
  assert.equal(replay.replayed, true); assert.deepEqual(db.admissionEvents.map(e => e.stage), ['reserve','ready']); assert.equal(db.modelCalls, 1); assertReleased();
});

function allowance(t, generate, options = {}) {
  process.env.MAPPR_DAILY_ADMISSION_ENABLED = 'true';
  t.after(() => { delete process.env.MAPPR_DAILY_ADMISSION_ENABLED; delete process.env.CHANGE_PROPOSAL_TTL_SECONDS; });
  const service = new DailyAdmission(db);
  return { service, e: engine(generate, { admission: createDailyPreviewAdmission(service), ...options }) };
}
test('S4D ready preview consumes exactly one allowance unit; concurrent replay and Apply remain free', async t => {
  db = new Database(); const entered = deferred(), release = deferred();
  const { e } = allowance(t, async () => { entered.resolve(); await release.promise; return { summary: 'Approved allowance preview' }; });
  const key = randomUUID(), first = preview(e,key); await entered.promise;
  await rejects(() => preview(e,key),'preview_in_progress'); release.resolve(); const p = await first;
  assert.equal(db.usage.length,1); assert.equal([...db.daily.attempts.values()][0].state,'succeeded');
  assert.equal((await preview(e,key)).replayed,true); assert.equal(p.response.expiresAt,'2026-11-10T12:15:00.000Z');
  await apply(e,p); await apply(e,p); assert.equal(db.usage.length,1); assert.equal(db.modelCalls,1); assertReleased();
});
test('S4D invalid/no-op/provider/timeout failures release durable holds exactly once', async t => {
  for (const [kind,code] of [['invalid','change_not_valid'],['no-op','no_changes'],['provider','change_generation_failed'],['timeout','generation_timeout']]) {
    await t.test(kind,async t=>{
      db = new Database(); const late=deferred();
      const {e}=allowance(t,async()=>{if(kind==='provider')throw new Error('private fixture');if(kind==='timeout')return late.promise;
        return kind==='invalid'?{summary:'Text',patch:{}}:{summary:initial.product.summary};},{generationTimeoutMs:10});
      const key=randomUUID(); await rejects(()=>preview(e,key),code); await rejects(()=>preview(e,key),code);
      assert.equal(db.usage.length,0);assert.equal([...db.daily.attempts.values()][0].state,'failed');assert.equal(db.modelCalls,1);
      late.resolve({summary:'Too late'});await new Promise(done=>setImmediate(done));assertReleased();
    });
  }
});
test('S4D stale preview releases capacity after a real shared-ledger Architecture revision',async t=>{
  db=new Database();const entered=deferred(),release=deferred();
  const {e,service}=allowance(t,async()=>{entered.resolve();await release.promise;return {summary:'Stale'};});
  const pending=preview(e);await entered.promise;const base=await readCanonicalBase(mapA,actor);
  const attempt=await service.reserve({actorId:actor,mapId:mapA,operation:'iterate'});
  await commitArchitectureRevision({mapId:mapA,anonId:actor,base,result:legacyResult(),attempt});release.resolve();
  await rejects(()=>pending,'revision_conflict');assert.equal(db.usage.length,1);
  assert.deepEqual([...db.daily.attempts.values()].map(a=>a.state).sort(),['failed','succeeded']);assertReleased();
});
test('S4D lost preview admission and ready COMMIT acknowledgements preserve one identity and one unit',async t=>{
  db=new Database();let {e,service}=allowance(t);db.onDailyReserve=()=>{db.uncertainCommit=true;};const key=randomUUID();
  await assert.rejects(()=>preview(e,key));db.onDailyReserve=null;assert.equal(db.modelCalls,0);
  await rejects(()=>preview(e,key),'preview_in_progress');db.clock=new Date(+db.clock+181000);await service.recoverExpired();
  await rejects(()=>preview(e,key),'generation_timeout');assert.equal(db.usage.length,0);assert.equal([...db.daily.attempts.values()][0].state,'failed');
  db=new Database();({e}=allowance(t,async()=>{db.uncertainCommit=true;return {summary:'Saved once'};}));const readyKey=randomUUID();
  await rejects(()=>preview(e,readyKey),'internal_error');const p=await preview(e,readyKey);assert.equal(p.replayed,true);
  assert.equal(db.usage.length,1);await apply(e,p);assert.equal(db.usage.length,1);assert.equal(db.modelCalls,1);assertReleased();
});
test('S4D failed ready usage publication rolls back preview/usage and expiry recovery rejects a late worker',async t=>{
  db=new Database();const {e,service}=allowance(t);db.daily.failAt='usage';const key=randomUUID();
  await rejects(()=>preview(e,key),'internal_error');assert.equal(db.usage.length,0);assert.equal([...db.proposals.values()][0].state,'generating');
  db.clock=new Date(+db.clock+181000);await service.recoverExpired();await rejects(()=>preview(e,key),'generation_timeout');
  assert.equal([...db.daily.attempts.values()][0].state,'failed');assert.equal(db.modelCalls,1);assertReleased();
});
test('S4D expired ready previews keep successful usage; owner changes allow only internal orphan recovery',async t=>{
  db=new Database();let {e}=allowance(t);const key=randomUUID(),p=await preview(e,key);db.clock=new Date(+db.clock+901000);
  await rejects(()=>apply(e,p),'proposal_expired');assert.equal((await preview(e,key)).replayed,true);assert.equal(db.usage.length,1);
  db=new Database();const entered=deferred(),release=deferred();const setup=allowance(t,async()=>{entered.resolve();await release.promise;return {summary:'Lost owner'};});e=setup.e;
  const pending=preview(e);await entered.promise;db.maps.get(mapA).anon_id=stranger;release.resolve();await rejects(()=>pending,'not_found');
  db.clock=new Date(+db.clock+181000);await setup.service.recoverExpired();assert.equal([...db.daily.attempts.values()][0].state,'failed');
  assert.equal(db.maps.get(mapA).anon_id,stranger);assert.equal(db.usage.length,0);assertReleased();
});
test('S4D default factory policy cannot override approved 900-second expiry or the release interlock',async t=>{
  db=new Database();const {e}=allowance(t);process.env.CHANGE_PROPOSAL_TTL_SECONDS='60';
  await rejects(()=>preview(e),'preview_policy_not_configured');assert.equal(db.modelCalls,0);assert.equal(db.daily.attempts.size,0);
  process.env.MAPPR_CHANGES_ENABLED='true';t.after(()=>delete process.env.MAPPR_CHANGES_ENABLED);
  assert.throws(assertChangesAvailable,error=>error.code==='preview_policy_not_configured');assertReleased();
});

const graphNode=(id,label=id)=>({id,label,type:'service',description:'Fixture '+id});
const graphUpsert=value=>({op:'upsert_item',collection:'architecture.nodes',value});
const graphRemove=key=>({op:'remove_item',collection:'architecture.nodes',key});
const archRequest=(revision=1,target=null)=>({instruction:'Describe the requested graph change.',context:{activeView:'architecture',selectedTarget:target},expectedBaseRevision:revision});
function architectureFixture(){
  db=new Database();const architecture={nodes:[{...graphNode('api'),extension:{keep:17}},graphNode('db')],edges:[{from:'api',to:'db',label:null}],extension:{keep:true}};
  for(const map of db.maps.values())map.data.architecture=copy(architecture);
  for(const row of db.history)row.data.architecture=copy(architecture);
}
test('S4F Architecture Preview/Apply reuses proposal/revision/admission and exposes actual cascades without mutating other views',async t=>{
 architectureFixture();const before=copy(db.maps.get(mapA)),artifacts=copy(db.artifacts);
 const {e}=allowance(t,async()=>({operations:[graphRemove('api'),graphUpsert(graphNode('cache'))]}));
 const key=randomUUID(),p=await preview(e,key,archRequest());
 assert.deepEqual(db.maps.get(mapA),before);assert.equal(db.usage.length,1);assert.equal(db.history.length,2);
 assert.equal(p.response.context.activeView,'architecture');assert.deepEqual(p.response.affectedSections,['architecture']);
 assert.deepEqual(p.response.operations.at(-1),{op:'replace_list',path:'architecture.edges',value:[]});
 assert.equal(p.response.diff.architecture.edges.removed.length,1);assert.match(p.response.summary,/1 node added, 1 node removed, 1 edge removed/);
 assert.equal(p.response.warnings.some(w=>w.code==='summary_only'),false);
 const replay=await preview(e,key,archRequest());assert.deepEqual(replay.response,p.response);assert.equal(db.modelCalls,1);
 const result=await apply(e,p);assert.equal(result.response.revision,2);assert.equal(result.response.status,'applied');
 const reverted=copy(result.response.data);reverted.architecture=before.data.architecture;assert.deepEqual(reverted,before.data);
 assert.deepEqual(db.artifacts,artifacts);assert.equal(db.usage.length,1);assert.equal(db.history.length,3);
 assert.deepEqual(db.history.at(-1).data,result.response.data);assert.deepEqual(db.history.at(-1).change_metadata.operations,p.response.operations);
 assert.equal(db.history.at(-1).change_metadata.validationPolicy.scope,'architecture');assert.equal((await apply(e,p)).replayed,true);
 assert.ok(db.queries.some(q=>q.startsWith('/* changes:update-map */')&&q.includes("'{architecture}'")));
 assertReleased();
});
test('S4F malformed Architecture base and selected targets fail before admission or AI; invalid output settles without usage',async t=>{
 for(const variant of ['missing target','wrong target kind','duplicate nodes','dangling base'])await t.test(variant,async()=>{
  architectureFixture();let input=archRequest();
  if(variant==='missing target')input=archRequest(1,{kind:'architecture_node',id:'absent'});
  if(variant==='wrong target kind')input=archRequest(1,{kind:'entity',id:'api'});
  if(variant==='duplicate nodes')db.maps.get(mapA).data.architecture.nodes.push(graphNode('api'));
  if(variant==='dangling base')db.maps.get(mapA).data.architecture.edges.push({from:'missing',to:'db'});
  db.history[0].data=copy(db.maps.get(mapA).data);
  await assert.rejects(()=>preview(engine(),randomUUID(),input));assert.equal(db.proposals.size,0);assert.equal(db.modelCalls,0);assertReleased();
 });
 architectureFixture();const {e}=allowance(t,async()=>({operations:[graphRemove('absent')]}));const key=randomUUID();
 await rejects(()=>preview(e,key,archRequest()),'change_not_valid');await rejects(()=>preview(e,key,archRequest()),'change_not_valid');
 assert.equal(db.modelCalls,1);assert.equal(db.usage.length,0);assert.equal([...db.daily.attempts.values()][0].state,'failed');assertReleased();
});
test('S4F Architecture, Overview and legacy iteration share revision conflicts, expiry and saved validation',async t=>{
 architectureFixture();const e=engine(async()=>({operations:[graphUpsert(graphNode('api','Renamed API'))]}));
 const arch=await preview(e,randomUUID(),archRequest());const overview=await preview(engine(),randomUUID());
 await apply(engine(),overview);await rejects(()=>apply(e,arch),'revision_conflict');
 architectureFixture();const entered=deferred(),release=deferred();const slow=engine(async()=>{entered.resolve();await release.promise;return{operations:[graphRemove('api')]}});
 const pending=preview(slow,randomUUID(),archRequest());await entered.promise;
 const base=await readCanonicalBase(mapA,actor);await commitArchitectureRevision({mapId:mapA,anonId:actor,base,result:legacyResult()});release.resolve();
 await rejects(()=>pending,'revision_conflict');assert.equal(db.maps.get(mapA).current_revision,2);
 architectureFixture();const expiryEngine=engine(async()=>({operations:[graphRemove('api')]}));const expired=await preview(expiryEngine,randomUUID(),archRequest());db.clock=new Date(+db.clock+901000);await rejects(()=>apply(expiryEngine,expired),'proposal_expired');
 for(const mutate of [p=>p.validation_policy.scope='tampered',p=>p.preview_response.operations[0].value.label='tampered',p=>p.preview_response.context.selectedTarget={kind:'architecture_node',id:'api'}])await t.test('saved tamper',async()=>{
  architectureFixture();const tamperEngine=engine(async()=>({operations:[graphUpsert(graphNode('api','Renamed API'))]}));const p=await preview(tamperEngine,randomUUID(),archRequest());mutate(db.proposals.get(p.response.proposalId));
  await rejects(()=>apply(tamperEngine,p),'proposal_obsolete');assert.equal(db.maps.get(mapA).current_revision,1);assertReleased();
 });
});
test('S4F Architecture Apply rolls back atomic map/history/receipt failures and recovers a lost acknowledgement',async t=>{
 for(const stage of ['update-map','snapshot','applied','commit'])await t.test(stage,async()=>{
  architectureFixture();const e=engine(async()=>({operations:[graphRemove('api')]})),p=await preview(e,randomUUID(),archRequest());const before=copy(db.maps.get(mapA));db.failAt=stage;
  await assert.rejects(()=>apply(e,p));assert.deepEqual(db.maps.get(mapA),before);assert.equal(db.history.length,2);assert.equal(db.proposals.get(p.response.proposalId).state,'ready');assertReleased();
 });
 architectureFixture();const e=engine(async()=>({operations:[graphRemove('api')]})),p=await preview(e,randomUUID(),archRequest());db.uncertainCommit=true;
 await assert.rejects(()=>apply(e,p));const replay=await apply(e,p);assert.equal(replay.replayed,true);assert.equal(replay.response.revision,2);assert.equal(db.history.length,3);assert.equal(db.modelCalls,1);assertReleased();
});
test('S4F explicit rejection is owner-bound, idempotent, free and serializes with Apply',async t=>{
 architectureFixture();const {e}=allowance(t,async()=>({operations:[graphRemove('api')]})),p=await preview(e,randomUUID(),archRequest());const id=p.response.proposalId,body={rejected:true,expectedBaseRevision:1};
 await rejects(()=>e.reject(mapA,stranger,id,body),'not_found');await rejects(()=>e.reject(mapA,actor,id,{rejected:false,expectedBaseRevision:1}),'invalid_request');
 await rejects(()=>e.reject(mapA,actor,id,{...body,expectedBaseRevision:2}),'proposal_mismatch');
 db.failAt='reject';await assert.rejects(()=>e.reject(mapA,actor,id,body));assert.equal(db.proposals.get(id).state,'ready');
 const before=copy(db.maps.get(mapA)),results=await Promise.all([e.reject(mapA,actor,id,body),e.reject(mapA,actor,id,body)]);
 assert.equal(results[0].response.status,'rejected');assert.deepEqual(results[0].response,results[1].response);assert.equal(results[1].replayed,true);
 assert.deepEqual(db.maps.get(mapA),before);assert.equal(db.history.length,2);assert.equal(db.usage.length,1);await rejects(()=>apply(e,p),'proposal_rejected');
 const second=await preview(e,randomUUID(),archRequest());assert.equal(second.response.status,'ready');assert.equal(db.usage.length,2);
 db.uncertainCommit=true;await assert.rejects(()=>e.reject(mapA,actor,second.response.proposalId,body));
 assert.equal((await e.reject(mapA,actor,second.response.proposalId,body)).replayed,true);assert.equal(db.usage.length,2);
 architectureFixture();const e2=engine(async()=>({operations:[graphRemove('api')]})),p2=await preview(e2,randomUUID(),archRequest());
 const outcomes=await Promise.allSettled([apply(e2,p2),e2.reject(mapA,actor,p2.response.proposalId,body)]);
 assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);assert.equal(db.maps.get(mapA).current_revision,2);assertReleased();
});
test('S4F Architecture and Overview contend for the same last daily allowance unit before AI',async t=>{
 architectureFixture();db.usage.push({actorId:actor,mapId:mapA,createdAt:db.clock});const entered=deferred(),release=deferred();
 const {e}=allowance(t,async()=>{entered.resolve();await release.promise;return{operations:[graphRemove('api')]}});
 const pending=preview(e,randomUUID(),archRequest());await entered.promise;
 await rejects(()=>preview(e,randomUUID(),request()),'daily_limit_exceeded');assert.equal(db.modelCalls,1);
 release.resolve();await pending;assert.equal(db.usage.length,2);assertReleased();
});
test('S4F HTTP Architecture previews and explicit rejection use existing owner/origin guards and immutable replay',async t=>{
 architectureFixture();const e=engine(async()=>({operations:[graphRemove('api')]}));
 const server=createApp({changesRouter:createChangesRouter({engine:e,assertAvailable:()=>{}})}).listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))});
 async function send(path,body,who=actor){const text=JSON.stringify(body),cookie=`mappr_anon=${who}.${createHmac('sha256',process.env.COOKIE_SECRET).update(who).digest('hex')}`;
  return new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method:'POST',headers:{Origin:process.env.FRONTEND_ORIGIN,Cookie:cookie,'Idempotency-Key':randomUUID(),'Content-Type':'application/json','Content-Length':Buffer.byteLength(text)}},res=>{const parts=[];res.on('data',c=>parts.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:JSON.parse(Buffer.concat(parts).toString())}))});req.on('error',reject);req.end(text)});
 }
 const p=await send(`/maps/${mapA}/changes/preview`,archRequest());assert.equal(p.status,201);assert.deepEqual(p.body.affectedSections,['architecture']);
 const rejectPath=`/maps/${mapA}/changes/${p.body.proposalId}/reject`,body={rejected:true,expectedBaseRevision:1};
 assert.equal((await send(rejectPath,body,stranger)).status,404);assert.equal((await send(rejectPath,{...body,rejected:false})).status,400);
 const rejected=await send(rejectPath,body),replay=await send(rejectPath,body);assert.equal(rejected.status,200);assert.equal(rejected.body.status,'rejected');
 assert.deepEqual(replay.body,rejected.body);assert.equal(replay.headers['idempotency-replayed'],'true');assert.equal(replay.headers['cache-control'],'no-store');
 const applied=await send(`/maps/${mapA}/changes/${p.body.proposalId}/apply`,approval());assert.equal(applied.status,410);assert.equal(applied.body.error,'proposal_rejected');
 assert.equal(db.maps.get(mapA).current_revision,1);assert.equal(db.modelCalls,1);assertReleased();
});
test('S4F default factory selects Architecture provider context and records its generator without changing allowance operation',async t=>{
 architectureFixture();process.env.MAPPR_DAILY_ADMISSION_ENABLED='true';t.after(()=>delete process.env.MAPPR_DAILY_ADMISSION_ENABLED);
 const {createChangeEngine}=await import('../../src/services/changes/engine.ts');const e=createChangeEngine({connect:()=>db.connect()});
 providerHook=async config=>{assert.equal(config.groqSchemaName,'architecture_change');assert.match(config.buildPrompt(),/architecture_node/);return{operations:[graphUpsert(graphNode('api','Default factory API'))]}};
 try{const p=await preview(e,randomUUID(),archRequest(1,{kind:'architecture_node',id:'api'}));const row=db.proposals.get(p.response.proposalId);
  assert.equal(row.generator_id,'architecture-operations:shared-ai-v1');assert.equal(row.request_payload.context.activeView,'architecture');
  assert.equal([...db.daily.attempts.values()][0].operation,'overview_preview');assert.equal(db.usage.length,1);
 }finally{providerHook=undefined;}assertReleased();
});

const technology = (category, choice = category) => ({ category, choice, rationale: 'Reason for ' + choice });
const stackUp = value => ({ op: 'upsert_item', collection: 'techStack', value });
const stackRemove = key => ({ op: 'remove_item', collection: 'techStack', key });
const stackRequest = (revision = 1) => ({ instruction: 'Replace the database with SQLite, remove the frontend and add Redis.',
  context: { activeView: 'tech-stack', selectedTarget: null }, expectedBaseRevision: revision });
function techStackFixture() {
  architectureFixture();
  const stack = [{ ...technology('Database', 'PostgreSQL'), extension: { keep: 17 } }, technology('Frontend', 'React')];
  for (const row of db.maps.values()) row.data.techStack = copy(stack);
  for (const row of db.history) row.data.techStack = copy(stack);
}
const stackOutput = () => ({ operations: [stackUp(technology('Database', 'SQLite')), stackRemove('Frontend'), stackUp(technology('Cache', 'Redis'))] });

test('S4G Tech Stack Preview/Apply uses the shared lifecycle, exact diff, one daily unit and scoped atomic storage', async t => {
  techStackFixture(); const before = copy(db.maps), artifacts = copy(db.artifacts), { e } = allowance(t, async () => stackOutput());
  const key = randomUUID(), p = await preview(e, key, stackRequest());
  assert.deepEqual(db.maps, before); assert.equal(db.history.length, 2); assert.equal(db.usage.length, 1);
  assert.deepEqual(p.response.context, stackRequest().context); assert.deepEqual(p.response.affectedSections, ['techStack']);
  assert.deepEqual(p.response.operations, stackOutput().operations); assert.equal(p.response.diff.techStack.changed[0].before.choice, 'PostgreSQL');
  assert.equal(p.response.diff.techStack.changed[0].after.choice, 'SQLite'); assert.equal(p.response.diff.techStack.removed[0].category, 'Frontend');
  assert.equal(p.response.diff.techStack.added[0].category, 'Cache'); assert.equal(p.response.warnings[0].code, 'tech_stack_only');
  await rejects(() => preview(e, key, { ...stackRequest(), instruction: 'Different instruction' }), 'idempotency_key_reused');
  assert.deepEqual((await preview(e, key, stackRequest())).response, p.response);
  const result = await apply(e, p); assert.equal(result.response.revision, 2); assert.equal(result.response.version, 2);
  const restored = copy(result.response.data); restored.techStack = before.get(mapA).data.techStack; assert.deepEqual(restored, before.get(mapA).data);
  assert.deepEqual(result.response.data.techStack[0].extension, { keep: 17 }); assert.deepEqual(db.maps.get(mapB), before.get(mapB));
  assert.equal(db.maps.get(mapA).anon_id, before.get(mapA).anon_id); assert.equal(db.maps.get(mapA).input_description, before.get(mapA).input_description);
  assert.deepEqual(db.maps.get(mapA).created_at, before.get(mapA).created_at); assert.deepEqual(db.artifacts, artifacts);
  assert.equal(db.history.length, 3); assert.deepEqual(db.history.at(-1).data, result.response.data);
  assert.equal(db.history.at(-1).change_metadata.validationPolicy.scope, 'tech-stack'); assert.equal(db.history.at(-1).patch, null);
  assert.equal((await apply(e, p)).replayed, true); assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 1);
  assert.ok(db.queries.some(sql => sql.startsWith('/* changes:update-map */') && sql.includes("'{techStack}'"))); assertReleased();
});

test('S4G Tech Stack ambiguous bases and unsupported context fail before generation/admission', async t => {
  for (const variant of ['duplicate category', 'blank category', 'selected target', 'wrong view identifier', 'non-owner', 'stale revision']) await t.test(variant, async () => {
    techStackFixture(); let input = stackRequest(), who = actor, code = 'change_not_valid';
    if (variant === 'duplicate category') db.maps.get(mapA).data.techStack.push(technology('Database'));
    if (variant === 'blank category') db.maps.get(mapA).data.techStack[0].category = ' ';
    if (variant === 'selected target') { input.context.selectedTarget = { kind: 'architecture_node', id: 'api' }; code = 'unsupported_scope'; }
    if (variant === 'wrong view identifier') { input.context.activeView = 'tech_stack'; code = 'unsupported_scope'; }
    if (variant === 'non-owner') { who = stranger; code = 'not_found'; }
    if (variant === 'stale revision') { input.expectedBaseRevision = 2; code = 'revision_conflict'; }
    db.history[0].data = copy(db.maps.get(mapA).data); const { e } = allowance(t, async () => stackOutput());
    await rejects(() => preview(e, randomUUID(), input, mapA, who), code);
    assert.equal(db.modelCalls, 0); assert.equal(db.proposals.size, 0); assert.equal(db.daily.attempts.size, 0); assert.equal(db.usage.length, 0); assertReleased();
  });
});

test('S4G Tech Stack invalid/no-op/provider failures settle once, preserve canonical state and never consume successful usage', async t => {
  for (const [name, code] of [['invalid', 'change_not_valid'], ['no-op', 'no_changes'], ['provider', 'change_generation_failed']]) await t.test(name, async () => {
    techStackFixture(); const before = copy(db.maps.get(mapA)); const { e } = allowance(t, async () => {
      if (name === 'provider') throw new Error('Private provider sentinel');
      return { operations: name === 'no-op' ? [stackUp(technology('Database', 'PostgreSQL'))] : [stackRemove('Absent')] };
    });
    const key = randomUUID(); await rejects(() => preview(e, key, stackRequest()), code); await rejects(() => preview(e, key, stackRequest()), code);
    assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.modelCalls, 1); assert.equal(db.history.length, 2); assert.equal(db.usage.length, 0);
    assert.equal([...db.daily.attempts.values()][0].state, 'failed'); assertReleased();
  });
});

test('S4G Tech Stack conflicts with Overview, Architecture and legacy iteration through the same revision lock', async t => {
  for (const competing of ['overview', 'architecture', 'iterate']) await t.test(competing, async () => {
    techStackFixture(); const stackEngine = engine(async () => stackOutput()), p = await preview(stackEngine, randomUUID(), stackRequest());
    if (competing === 'iterate') {
      const base = await readCanonicalBase(mapA, actor), result = legacyResult(); result.newSystem.techStack = copy(base.system.techStack);
      await commitArchitectureRevision({ mapId: mapA, anonId: actor, base, result });
    } else {
      const e = competing === 'overview' ? engine() : engine(async () => ({ operations: [graphRemove('api')] }));
      const other = await preview(e, randomUUID(), competing === 'overview' ? request() : archRequest()); await apply(e, other);
    }
    const current = copy(db.maps.get(mapA)); await rejects(() => apply(stackEngine, p), 'revision_conflict');
    assert.deepEqual(db.maps.get(mapA), current); assert.equal(db.maps.get(mapA).current_revision, 2); assert.equal(db.history.length, 3); assertReleased();
  });
  techStackFixture(); const entered = deferred(), release = deferred(), e = engine(async () => { entered.resolve(); await release.promise; return stackOutput(); });
  const pending = preview(e, randomUUID(), stackRequest()); await entered.promise;
  const otherEngine = engine(), other = await preview(otherEngine); await apply(otherEngine, other); release.resolve();
  await rejects(() => pending, 'revision_conflict'); assert.equal(db.history.length, 3); assertReleased();
});

test('S4G Tech Stack expiry and tampered saved operations, diff, policy and context cannot be applied', async t => {
  for (const variant of ['expiry', 'operation', 'diff', 'summary', 'scope', 'context']) await t.test(variant, async () => {
    techStackFixture(); const e = engine(async () => stackOutput()), p = await preview(e, randomUUID(), stackRequest()), saved = db.proposals.get(p.response.proposalId);
    if (variant === 'expiry') db.clock = new Date(+db.clock + 901000);
    if (variant === 'operation') saved.preview_response.operations[0].value.choice = 'Tampered';
    if (variant === 'diff') saved.preview_response.diff.techStack.removed = [];
    if (variant === 'summary') saved.preview_response.summary = 'Tampered';
    if (variant === 'scope') saved.validation_policy.scope = 'overview';
    if (variant === 'context') saved.preview_response.context.activeView = 'architecture';
    const before = copy(db.maps.get(mapA)); await rejects(() => apply(e, p), variant === 'expiry' ? 'proposal_expired' : 'proposal_obsolete');
    assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2); assertReleased();
  });
});

test('S4G Tech Stack atomic Apply rollback and uncertain acknowledgement recovery preserve one revision and history entry', async t => {
  for (const stage of ['update-map', 'snapshot', 'applied', 'commit']) await t.test(stage, async () => {
    techStackFixture(); const { e } = allowance(t, async () => stackOutput()), p = await preview(e, randomUUID(), stackRequest()), before = copy(db.maps.get(mapA));
    db.failAt = stage; await assert.rejects(() => apply(e, p)); assert.deepEqual(db.maps.get(mapA), before);
    assert.equal(db.history.length, 2); assert.equal(db.proposals.get(p.response.proposalId).state, 'ready'); assert.equal(db.usage.length, 1); assertReleased();
  });
  techStackFixture(); const e = engine(async () => stackOutput()), p = await preview(e, randomUUID(), stackRequest()); db.uncertainCommit = true;
  await assert.rejects(() => apply(e, p)); const replay = await apply(e, p);
  assert.equal(replay.replayed, true); assert.equal(replay.response.revision, 2); assert.equal(db.history.length, 3); assert.equal(db.modelCalls, 1); assertReleased();
});

test('S4G Tech Stack concurrent Apply, rejection and ready-key replay retain the shared terminal contract', async t => {
  techStackFixture(); const { e } = allowance(t, async () => stackOutput()), key = randomUUID(), p = await preview(e, key, stackRequest());
  const body = { rejected: true, expectedBaseRevision: 1 }, before = copy(db.maps.get(mapA));
  const rejected = await e.reject(mapA, actor, p.response.proposalId, body); assert.equal(rejected.response.status, 'rejected');
  assert.deepEqual((await e.reject(mapA, actor, p.response.proposalId, body)).response, rejected.response);
  await rejects(() => apply(e, p), 'proposal_rejected'); assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2);
  assert.equal(db.usage.length, 1); assert.deepEqual((await preview(e, key, stackRequest())).response, p.response, 'Immutable preview does not revive rejection');
  techStackFixture(); const raceEngine = engine(async () => stackOutput()), race = await preview(raceEngine, randomUUID(), stackRequest());
  const outcome = await Promise.allSettled([apply(raceEngine, race), raceEngine.reject(mapA, actor, race.response.proposalId, body)]);
  assert.equal(outcome.filter(r => r.status === 'fulfilled').length, 1); assert.equal(db.history.length, 3);
  techStackFixture(); const sameEngine = engine(async () => stackOutput()), same = await preview(sameEngine, randomUUID(), stackRequest());
  const both = await Promise.all([apply(sameEngine, same), apply(sameEngine, same)]);
  assert.equal(both.filter(r => r.replayed).length, 1); assert.equal(db.maps.get(mapA).current_revision, 2); assert.equal(db.history.length, 3); assertReleased();
});

test('S4G Tech Stack generation shares the last daily unit and same-key generation never runs twice', async t => {
  techStackFixture(); db.usage.push({ actorId: actor, mapId: mapA, createdAt: db.clock }); const entered = deferred(), release = deferred();
  const { e } = allowance(t, async () => { entered.resolve(); await release.promise; return stackOutput(); });
  const key = randomUUID(), pending = preview(e, key, stackRequest()); await entered.promise;
  await rejects(() => preview(e, key, stackRequest()), 'preview_in_progress');
  await rejects(() => preview(e, randomUUID(), archRequest()), 'daily_limit_exceeded');
  release.resolve(); await pending; assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 2); assertReleased();
});

test('S4G default factory routes Tech Stack to existing providers and daily ledger without changing the release interlock', async t => {
  techStackFixture(); process.env.MAPPR_DAILY_ADMISSION_ENABLED = 'true'; t.after(() => delete process.env.MAPPR_DAILY_ADMISSION_ENABLED);
  const { createChangeEngine } = await import('../../src/services/changes/engine.ts'), e = createChangeEngine({ connect: () => db.connect() });
  providerHook = async config => { assert.equal(config.groqSchemaName, 'tech_stack_change'); assert.match(config.buildPrompt(), /exact case-sensitive identity/); return stackOutput(); };
  try {
    const p = await preview(e, randomUUID(), stackRequest()), row = db.proposals.get(p.response.proposalId);
    assert.equal(row.generator_id, 'tech-stack-operations:shared-ai-v1'); assert.equal(row.request_payload.context.activeView, 'tech-stack');
    assert.equal([...db.daily.attempts.values()][0].operation, 'overview_preview'); assert.equal(db.usage.length, 1);
  } finally { providerHook = undefined; }
  process.env.MAPPR_CHANGES_ENABLED = 'true'; t.after(() => delete process.env.MAPPR_CHANGES_ENABLED);
  assert.throws(assertChangesAvailable, error => error.code === 'preview_policy_not_configured'); assertReleased();
});

test('S4G HTTP Tech Stack preview, Apply and rejection retain ownership, strict requests and response metadata', async t => {
  techStackFixture(); const e = engine(async () => stackOutput());
  const server = createApp({ changesRouter: createChangesRouter({ engine: e, assertAvailable: () => {} }) }).listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
  async function send(suffix, body, who = actor) {
    const text = JSON.stringify(body), cookie = `mappr_anon=${who}.${createHmac('sha256', process.env.COOKIE_SECRET).update(who).digest('hex')}`;
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port: server.address().port, path: `/maps/${mapA}/changes/${suffix}`, method: 'POST',
        headers: { Origin: process.env.FRONTEND_ORIGIN, Cookie: cookie, 'Idempotency-Key': randomUUID(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } }, res => {
        const parts = []; res.on('data', part => parts.push(part)); res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(parts).toString()) }));
      }); req.setTimeout(5000, () => req.destroy(new Error('Local fixture HTTP timeout'))); req.on('error', reject); req.end(text);
    });
  }
  assert.equal((await send('preview', stackRequest(), stranger)).status, 404); assert.equal(db.modelCalls, 0);
  const p = await send('preview', stackRequest()); assert.equal(p.status, 201); assert.deepEqual(p.body.affectedSections, ['techStack']);
  assert.equal(p.headers['cache-control'], 'no-store');
  assert.equal((await send(`${p.body.proposalId}/apply`, { ...approval(), operations: [] })).status, 400);
  const applied = await send(`${p.body.proposalId}/apply`, approval()); assert.equal(applied.status, 200); assert.equal(applied.body.data.techStack[0].choice, 'SQLite');
  assert.equal((await send(`${p.body.proposalId}/apply`, approval())).headers['idempotency-replayed'], 'true');
  const next = { ...stackRequest(2), instruction: 'Remove Cache.' }; const nextEngine = engine(async () => ({ operations: [stackRemove('Cache')] }));
  // Rejection consumes the persisted proposal; it does not call either provider.
  const second = await preview(nextEngine, randomUUID(), next);
  const rejected = await send(`${second.response.proposalId}/reject`, { rejected: true, expectedBaseRevision: 2 });
  assert.equal(rejected.status, 200); assert.equal(rejected.body.status, 'rejected'); assert.equal(db.maps.get(mapA).current_revision, 2); assertReleased();
});

const modelEntity = (id, name = id, fields = [{ name: 'id', type: 'uuid' }]) => ({ id, name, fields });
const modelUp = value => ({ op: 'upsert_item', collection: 'dataModel.entities', value });
const modelRemove = key => ({ op: 'remove_item', collection: 'dataModel.entities', key });
const modelRelations = value => ({ op: 'replace_list', path: 'dataModel.relations', value });
const databaseRequest = (revision = 1, target = null) => ({ instruction: 'Add email to User, remove Post and add Comment.',
  context: { activeView: 'database', selectedTarget: target }, expectedBaseRevision: revision });
function databaseFixture() {
  techStackFixture();
  const dataModel = { entities: [{ ...modelEntity('user'), extension: 17, fields: [{ name: 'id', type: 'uuid', extension: 17 }] },
    modelEntity('post'), modelEntity('tag')], relations: [{ from: 'user', to: 'post', type: 'one-to-many', label: null, extension: 17 },
    { from: 'post', to: 'tag', type: 'many-to-many' }], extension: 17 };
  for (const row of db.maps.values()) row.data.dataModel = copy(dataModel);
  for (const row of db.history) row.data.dataModel = copy(dataModel);
}
const databaseOutput = () => ({ operations: [modelUp(modelEntity('user', 'User', [{ name: 'id', type: 'string' }, { name: 'email', type: 'string' }])),
  modelRemove('post'), modelUp(modelEntity('comment'))] });

test('S4H Database Preview/Apply provides complete field/cascade differences and updates only dataModel in one shared revision', async t => {
  databaseFixture(); const before = copy(db.maps), artifacts = copy(db.artifacts), { e } = allowance(t, async () => databaseOutput());
  const key = randomUUID(), p = await preview(e, key, databaseRequest());
  assert.deepEqual(db.maps, before); assert.equal(db.history.length, 2); assert.equal(db.usage.length, 1);
  assert.deepEqual(p.response.context, databaseRequest().context); assert.deepEqual(p.response.affectedSections, ['dataModel']);
  assert.deepEqual(p.response.operations.at(-1), modelRelations([])); assert.equal(p.response.diff.dataModel.relations.removed.length, 2);
  const changed = p.response.diff.dataModel.entities.changed[0]; assert.deepEqual(changed.changedFields, ['name', 'fields']);
  assert.deepEqual(changed.before.fields, [{ name: 'id', type: 'uuid', extension: 17 }]);
  assert.deepEqual(changed.after.fields, [{ name: 'id', type: 'string', extension: 17 }, { name: 'email', type: 'string' }]);
  assert.equal(p.response.warnings[0].code, 'database_model_only');
  await rejects(() => preview(e, key, { ...databaseRequest(), instruction: 'Different' }), 'idempotency_key_reused');
  assert.deepEqual((await preview(e, key, databaseRequest())).response, p.response);
  const result = await apply(e, p); assert.equal(result.response.revision, 2); assert.equal(result.response.version, 2);
  const restored = copy(result.response.data); restored.dataModel = before.get(mapA).data.dataModel; assert.deepEqual(restored, before.get(mapA).data);
  assert.equal(result.response.data.dataModel.entities[0].extension, 17); assert.equal(result.response.data.dataModel.extension, 17);
  assert.deepEqual(db.maps.get(mapB), before.get(mapB)); assert.deepEqual(db.artifacts, artifacts);
  assert.equal(db.maps.get(mapA).anon_id, before.get(mapA).anon_id); assert.equal(db.maps.get(mapA).input_description, before.get(mapA).input_description);
  assert.deepEqual(db.maps.get(mapA).created_at, before.get(mapA).created_at); assert.equal(db.history.length, 3);
  assert.deepEqual(db.history.at(-1).data, result.response.data); assert.equal(db.history.at(-1).change_metadata.validationPolicy.scope, 'database');
  assert.equal(db.history.at(-1).patch, null); assert.equal((await apply(e, p)).replayed, true); assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 1);
  assert.ok(db.queries.some(sql => sql.startsWith('/* changes:update-map */') && sql.includes("'{dataModel}'"))); assertReleased();
});

test('S4H Database relationship-only edits and selected entity field edits revalidate and apply through the same handler', async () => {
  databaseFixture(); const e = engine(async () => ({ operations: [modelRelations([
    { from: 'user', to: 'post', type: 'one-to-one' }, { from: 'post', to: 'tag', type: 'many-to-many' }])] }));
  const p = await preview(e, randomUUID(), databaseRequest()); assert.equal(p.response.diff.dataModel.entities.changed.length, 0);
  assert.equal(p.response.diff.dataModel.relations.added[0].type, 'one-to-one');
  const applied = await apply(e, p); assert.deepEqual(applied.response.data.dataModel.relations[0], { from: 'user', to: 'post', type: 'one-to-one', label: null, extension: 17 });
  const next = engine(async () => ({ operations: [modelUp(modelEntity('user', 'Account', []))] }));
  const selected = await preview(next, randomUUID(), databaseRequest(2, { kind: 'entity', id: 'user' }));
  assert.equal((await apply(next, selected, approval(2))).response.revision, 3); assert.equal(db.history.length, 4); assertReleased();
});

test('S4H Database ambiguous identities/references and invalid scope fail before admission or provider work', async t => {
  for (const kind of ['duplicate entity', 'duplicate field', 'dangling relation', 'conflicting relation', 'missing target', 'wrong target', 'owner', 'revision']) await t.test(kind, async () => {
    databaseFixture(); const input = databaseRequest(); let who = actor, code = 'change_not_valid';
    if (kind === 'duplicate entity') db.maps.get(mapA).data.dataModel.entities.push(modelEntity('user'));
    if (kind === 'duplicate field') db.maps.get(mapA).data.dataModel.entities[0].fields.push({ name: 'id', type: 'string' });
    if (kind === 'dangling relation') db.maps.get(mapA).data.dataModel.relations.push({ from: 'absent', to: 'user', type: 'one-to-many' });
    if (kind === 'conflicting relation') db.maps.get(mapA).data.dataModel.relations.push({ from: 'user', to: 'post', type: 'one-to-one' });
    if (kind === 'missing target') { input.context.selectedTarget = { kind: 'entity', id: 'absent' }; code = 'invalid_request'; }
    if (kind === 'wrong target') { input.context.selectedTarget = { kind: 'architecture_node', id: 'api' }; code = 'unsupported_scope'; }
    if (kind === 'owner') { who = stranger; code = 'not_found'; }
    if (kind === 'revision') { input.expectedBaseRevision = 2; code = 'revision_conflict'; }
    db.history[0].data = copy(db.maps.get(mapA).data); const { e } = allowance(t, async () => databaseOutput());
    await rejects(() => preview(e, randomUUID(), input, mapA, who), code);
    assert.equal(db.modelCalls, 0); assert.equal(db.proposals.size, 0); assert.equal(db.daily.attempts.size, 0); assert.equal(db.usage.length, 0); assertReleased();
  });
});

test('S4H Database invalid/no-op/provider/selected-scope failures release daily holds exactly once', async t => {
  for (const kind of ['invalid relation', 'physical schema', 'no-op', 'provider', 'selected scope']) await t.test(kind, async () => {
    databaseFixture(); const before = copy(db.maps.get(mapA)), { e } = allowance(t, async () => {
      if (kind === 'provider') throw new Error('Private fixture failure');
      if (kind === 'physical schema') return { operations: [modelUp({ ...modelEntity('post'), indexes: [] })] };
      if (kind === 'no-op') return { operations: [modelUp(modelEntity('post'))] };
      if (kind === 'selected scope') return { operations: [modelRemove('post')] };
      return { operations: [modelRelations([{ from: 'missing', to: 'user', type: 'one-to-many' }])] };
    });
    const input = databaseRequest(1, kind === 'selected scope' ? { kind: 'entity', id: 'user' } : null), key = randomUUID();
    const code = kind === 'provider' ? 'change_generation_failed' : kind === 'no-op' ? 'no_changes' : 'change_not_valid';
    await rejects(() => preview(e, key, input), code); await rejects(() => preview(e, key, input), code);
    assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2); assert.equal(db.usage.length, 0); assert.equal(db.modelCalls, 1);
    assert.equal([...db.daily.attempts.values()][0].state, 'failed'); assertReleased();
  });
});

test('S4H Database conflicts with every supported view and legacy iteration without overwriting newer canonical data', async t => {
  for (const scope of ['overview', 'architecture', 'tech-stack', 'iterate']) await t.test(scope, async () => {
    databaseFixture(); const e = engine(async () => databaseOutput()), p = await preview(e, randomUUID(), databaseRequest());
    if (scope === 'iterate') {
      const base = await readCanonicalBase(mapA, actor), result = legacyResult(); result.newSystem.techStack = copy(base.system.techStack); result.newSystem.dataModel = copy(base.system.dataModel);
      await commitArchitectureRevision({ mapId: mapA, anonId: actor, base, result });
    } else {
      const other = scope === 'overview' ? engine() : scope === 'architecture' ? engine(async () => ({ operations: [graphRemove('api')] })) : engine(async () => stackOutput());
      const q = await preview(other, randomUUID(), scope === 'overview' ? request() : scope === 'architecture' ? archRequest() : stackRequest()); await apply(other, q);
    }
    const before = copy(db.maps.get(mapA)); await rejects(() => apply(e, p), 'revision_conflict'); assert.deepEqual(db.maps.get(mapA), before);
    assert.equal(db.maps.get(mapA).current_revision, 2); assert.equal(db.history.length, 3); assertReleased();
  });
  databaseFixture(); const entered = deferred(), release = deferred(), e = engine(async () => { entered.resolve(); await release.promise; return databaseOutput(); });
  const pending = preview(e, randomUUID(), databaseRequest()); await entered.promise;
  const other = engine(), q = await preview(other); await apply(other, q); release.resolve(); await rejects(() => pending, 'revision_conflict'); assertReleased();
});

test('S4H Database expiry and saved proposal tampering cannot write canonical data', async t => {
  for (const kind of ['expiry', 'operation', 'diff', 'summary', 'policy', 'context']) await t.test(kind, async () => {
    databaseFixture(); const e = engine(async () => databaseOutput()), p = await preview(e, randomUUID(), databaseRequest()), saved = db.proposals.get(p.response.proposalId);
    if (kind === 'expiry') db.clock = new Date(+db.clock + 901000);
    if (kind === 'operation') saved.preview_response.operations[0].value.fields = [];
    if (kind === 'diff') saved.preview_response.diff.dataModel.relations.removed = [];
    if (kind === 'summary') saved.preview_response.summary = 'Wrong';
    if (kind === 'policy') saved.validation_policy.scope = 'tech-stack';
    if (kind === 'context') saved.preview_response.context.selectedTarget = { kind: 'entity', id: 'user' };
    const before = copy(db.maps.get(mapA)); await rejects(() => apply(e, p), kind === 'expiry' ? 'proposal_expired' : 'proposal_obsolete');
    assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2); assertReleased();
  });
});

test('S4H Database Apply failures roll back map/history/receipt atomically; lost acknowledgement replays once', async t => {
  for (const stage of ['update-map', 'snapshot', 'applied', 'commit']) await t.test(stage, async () => {
    databaseFixture(); const { e } = allowance(t, async () => databaseOutput()), p = await preview(e, randomUUID(), databaseRequest()), before = copy(db.maps.get(mapA));
    db.failAt = stage; await assert.rejects(() => apply(e, p)); assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2);
    assert.equal(db.proposals.get(p.response.proposalId).state, 'ready'); assert.equal(db.usage.length, 1); assertReleased();
  });
  databaseFixture(); const e = engine(async () => databaseOutput()), p = await preview(e, randomUUID(), databaseRequest()); db.uncertainCommit = true;
  await assert.rejects(() => apply(e, p)); const replay = await apply(e, p); assert.equal(replay.replayed, true); assert.equal(replay.response.revision, 2);
  assert.equal(db.history.length, 3); assert.equal(db.modelCalls, 1); assertReleased();
});

test('S4H Database rejection and concurrent Apply preserve shared terminal state and immutable receipts', async t => {
  databaseFixture(); const { e } = allowance(t, async () => databaseOutput()), key = randomUUID(), p = await preview(e, key, databaseRequest());
  const before = copy(db.maps.get(mapA)), body = { rejected: true, expectedBaseRevision: 1 };
  const rejected = await e.reject(mapA, actor, p.response.proposalId, body); assert.equal(rejected.response.status, 'rejected');
  assert.deepEqual((await e.reject(mapA, actor, p.response.proposalId, body)).response, rejected.response);
  await rejects(() => apply(e, p), 'proposal_rejected'); assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2); assert.equal(db.usage.length, 1);
  assert.deepEqual((await preview(e, key, databaseRequest())).response, p.response);
  databaseFixture(); const race = engine(async () => databaseOutput()), q = await preview(race, randomUUID(), databaseRequest());
  const results = await Promise.all([apply(race, q), apply(race, q)]); assert.equal(results.filter(value => value.replayed).length, 1); assert.equal(db.history.length, 3);
  databaseFixture(); const opposite = engine(async () => databaseOutput()), r = await preview(opposite, randomUUID(), databaseRequest());
  const outcome = await Promise.allSettled([apply(opposite, r), opposite.reject(mapA, actor, r.response.proposalId, body)]);
  assert.equal(outcome.filter(value => value.status === 'fulfilled').length, 1); assert.equal(db.history.length, 3); assertReleased();
});

test('S4H Database shares the last daily unit with Tech Stack and never duplicates same-key generation', async t => {
  databaseFixture(); db.usage.push({ actorId: actor, mapId: mapA, createdAt: db.clock }); const entered = deferred(), release = deferred();
  const { e } = allowance(t, async () => { entered.resolve(); await release.promise; return databaseOutput(); });
  const key = randomUUID(), pending = preview(e, key, databaseRequest()); await entered.promise;
  await rejects(() => preview(e, key, databaseRequest()), 'preview_in_progress'); await rejects(() => preview(e, randomUUID(), stackRequest()), 'daily_limit_exceeded');
  release.resolve(); await pending; assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 2); assertReleased();
});

test('S4H Database default factory selects structured provider and existing accounting without enabling the feature', async t => {
  databaseFixture(); process.env.MAPPR_DAILY_ADMISSION_ENABLED = 'true'; t.after(() => delete process.env.MAPPR_DAILY_ADMISSION_ENABLED);
  const { createChangeEngine } = await import('../../src/services/changes/engine.ts'), e = createChangeEngine({ connect: () => db.connect() });
  providerHook = async config => { assert.equal(config.groqSchemaName, 'database_change'); assert.match(config.buildPrompt(), /canonical database model/);
    return { operations: [modelUp(modelEntity('user', 'Account', []))] }; };
  try {
    const p = await preview(e, randomUUID(), databaseRequest(1, { kind: 'entity', id: 'user' })), saved = db.proposals.get(p.response.proposalId);
    assert.equal(saved.generator_id, 'database-operations:shared-ai-v1'); assert.equal(saved.request_payload.context.activeView, 'database');
    assert.equal([...db.daily.attempts.values()][0].operation, 'overview_preview'); assert.equal(db.usage.length, 1);
  } finally { providerHook = undefined; }
  process.env.MAPPR_CHANGES_ENABLED = 'true'; t.after(() => delete process.env.MAPPR_CHANGES_ENABLED);
  assert.throws(assertChangesAvailable, error => error.code === 'preview_policy_not_configured'); assertReleased();
});

test('S4H Database HTTP preview/Apply/rejection keep exact requests, owner guards and replay metadata', async t => {
  databaseFixture(); const e = engine(async () => databaseOutput());
  const server = createApp({ changesRouter: createChangesRouter({ engine: e, assertAvailable: () => {} }) }).listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
  async function send(suffix, body, who = actor) {
    const text = JSON.stringify(body), cookie = `mappr_anon=${who}.${createHmac('sha256', process.env.COOKIE_SECRET).update(who).digest('hex')}`;
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port: server.address().port, path: `/maps/${mapA}/changes/${suffix}`, method: 'POST',
        headers: { Origin: process.env.FRONTEND_ORIGIN, Cookie: cookie, 'Idempotency-Key': randomUUID(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } }, res => {
        const parts = []; res.on('data', part => parts.push(part)); res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(parts).toString()) }));
      }); req.setTimeout(5000, () => req.destroy(new Error('Local fixture HTTP timeout'))); req.on('error', reject); req.end(text);
    });
  }
  assert.equal((await send('preview', databaseRequest(), stranger)).status, 404); assert.equal(db.modelCalls, 0);
  const p = await send('preview', databaseRequest()); assert.equal(p.status, 201); assert.deepEqual(p.body.affectedSections, ['dataModel']); assert.equal(p.headers['cache-control'], 'no-store');
  assert.equal((await send(`${p.body.proposalId}/apply`, { ...approval(), dataModel: {} })).status, 400);
  const applied = await send(`${p.body.proposalId}/apply`, approval()); assert.equal(applied.status, 200); assert.equal(applied.body.data.dataModel.entities[0].name, 'User');
  assert.equal((await send(`${p.body.proposalId}/apply`, approval())).headers['idempotency-replayed'], 'true');
  const rejectEngine = engine(async () => ({ operations: [modelRemove('comment')] }));
  const q = await preview(rejectEngine, randomUUID(), databaseRequest(2));
  const rejected = await send(`${q.response.proposalId}/reject`, { rejected: true, expectedBaseRevision: 2 });
  assert.equal(rejected.status, 200); assert.equal(rejected.body.status, 'rejected'); assert.equal(db.maps.get(mapA).current_revision, 2); assertReleased();
});

const designUp = (part, value) => ({ op: 'upsert_item', collection: 'designSystem.' + part, value });
const designRemove = (part, key) => ({ op: 'remove_item', collection: 'designSystem.' + part, key });
const designRequest = (revision = 1) => ({ instruction: 'Use a green primary color, larger body text and a new Card component.',
  context: { activeView: 'design-system', selectedTarget: null }, expectedBaseRevision: revision });
function designFixture() {
  databaseFixture();
  const designSystem = { colors: [{ token: 'primary', value: '#123456', extension: 17 }], typography: [{ token: 'body', value: '16px Inter' }],
    spacing: [{ token: 'md', value: '16px' }], components: [{ name: 'Button', description: 'Primary action.', extension: 17 }], extension: 17 };
  for (const row of db.maps.values()) row.data.designSystem = copy(designSystem);
  for (const row of db.history) row.data.designSystem = copy(designSystem);
}
const designOutput = () => ({ operations: [designUp('colors', { token: 'primary', value: '#008800' }),
  designUp('typography', { token: 'body', value: '18px Inter' }), designRemove('spacing', 'md'),
  designUp('components', { name: 'Button', description: 'Accessible primary action.' }), designUp('components', { name: 'Card', description: 'Content container.' })] });

test('S4I Design System previews exact before/after changes across all four collections and atomically applies only its canonical section', async t => {
  designFixture(); const before = copy(db.maps), artifacts = copy(db.artifacts), { e } = allowance(t, async () => designOutput());
  const key = randomUUID(), p = await preview(e, key, designRequest());
  assert.deepEqual(db.maps, before); assert.equal(db.history.length, 2); assert.equal(db.usage.length, 1);
  assert.deepEqual(p.response.affectedSections, ['designSystem']); assert.deepEqual(p.response.operations, designOutput().operations);
  assert.equal(p.response.warnings[0].code, 'design_system_only');
  assert.equal(p.response.diff.designSystem.colors.changed[0].before.value, '#123456'); assert.equal(p.response.diff.designSystem.colors.changed[0].after.value, '#008800');
  assert.deepEqual(p.response.diff.designSystem.typography.changed[0].changedFields, ['value']); assert.equal(p.response.diff.designSystem.spacing.removed[0].token, 'md');
  assert.equal(p.response.diff.designSystem.components.changed[0].before.description, 'Primary action.'); assert.equal(p.response.diff.designSystem.components.added[0].name, 'Card');
  assert.deepEqual((await preview(e, key, designRequest())).response, p.response);
  await rejects(() => preview(e, key, { ...designRequest(), instruction: 'Different' }), 'idempotency_key_reused');
  const result = await apply(e, p); assert.equal(result.response.revision, 2); assert.equal(result.response.version, 2);
  const restored = copy(result.response.data); restored.designSystem = before.get(mapA).data.designSystem; assert.deepEqual(restored, before.get(mapA).data);
  assert.equal(result.response.data.designSystem.extension, 17); assert.equal(result.response.data.designSystem.colors[0].extension, 17);
  assert.equal(result.response.data.designSystem.components[0].extension, 17); assert.deepEqual(db.maps.get(mapB), before.get(mapB)); assert.deepEqual(db.artifacts, artifacts);
  assert.equal(db.maps.get(mapA).anon_id, before.get(mapA).anon_id); assert.equal(db.maps.get(mapA).input_description, before.get(mapA).input_description);
  assert.deepEqual(db.maps.get(mapA).created_at, before.get(mapA).created_at); assert.equal(db.history.length, 3);
  assert.deepEqual(db.history.at(-1).data, result.response.data); assert.equal(db.history.at(-1).change_metadata.validationPolicy.scope, 'design-system');
  assert.equal(db.history.at(-1).patch, null); assert.equal((await apply(e, p)).replayed, true); assert.equal(db.usage.length, 1); assert.equal(db.modelCalls, 1);
  assert.ok(db.queries.some(sql => sql.startsWith('/* changes:update-map */') && sql.includes("'{designSystem}'"))); assertReleased();
});

test('S4I invalid Design System bases/contexts/owners/revisions fail before admission and AI', async t => {
  for (const kind of ['duplicate color', 'duplicate component', 'blank key', 'selected target', 'wrong view', 'owner', 'revision']) await t.test(kind, async () => {
    designFixture(); const input = designRequest(); let who = actor, code = 'change_not_valid';
    if (kind === 'duplicate color') db.maps.get(mapA).data.designSystem.colors.push({ token: 'primary', value: 'blue' });
    if (kind === 'duplicate component') db.maps.get(mapA).data.designSystem.components.push({ name: 'Button', description: 'Duplicate' });
    if (kind === 'blank key') db.maps.get(mapA).data.designSystem.typography[0].token = ' ';
    if (kind === 'selected target') { input.context.selectedTarget = { kind: 'entity', id: 'Button' }; code = 'unsupported_scope'; }
    if (kind === 'wrong view') { input.context.activeView = 'design_system'; code = 'unsupported_scope'; }
    if (kind === 'owner') { who = stranger; code = 'not_found'; }
    if (kind === 'revision') { input.expectedBaseRevision = 2; code = 'revision_conflict'; }
    db.history[0].data = copy(db.maps.get(mapA).data); const { e } = allowance(t, async () => designOutput());
    await rejects(() => preview(e, randomUUID(), input, mapA, who), code);
    assert.equal(db.proposals.size, 0); assert.equal(db.daily.attempts.size, 0); assert.equal(db.modelCalls, 0); assert.equal(db.usage.length, 0); assertReleased();
  });
});

test('S4I invalid/no-op/provider Design System failures release daily holds once without canonical changes', async t => {
  for (const kind of ['invalid', 'no-op', 'provider']) await t.test(kind, async () => {
    designFixture(); const before = copy(db.maps.get(mapA)), { e } = allowance(t, async () => {
      if (kind === 'provider') throw new Error('Private synthetic provider failure');
      return { operations: kind === 'no-op' ? [designUp('spacing', { token: 'md', value: '16px' })]
        : [designUp('components', { name: 'Button', description: 'Action', variants: [] })] };
    });
    const code = kind === 'provider' ? 'change_generation_failed' : kind === 'no-op' ? 'no_changes' : 'change_not_valid', key = randomUUID();
    await rejects(() => preview(e, key, designRequest()), code); await rejects(() => preview(e, key, designRequest()), code);
    assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2); assert.equal(db.usage.length, 0); assert.equal(db.modelCalls, 1);
    assert.equal([...db.daily.attempts.values()][0].state, 'failed'); assertReleased();
  });
});

test('S4I Design System proposals share revision conflicts with every supported view and legacy iteration', async t => {
  for (const scope of ['overview', 'architecture', 'tech-stack', 'database', 'iterate']) await t.test(scope, async () => {
    designFixture(); const e = engine(async () => designOutput()), p = await preview(e, randomUUID(), designRequest());
    if (scope === 'iterate') {
      const base = await readCanonicalBase(mapA, actor), result = legacyResult();
      result.newSystem.techStack = copy(base.system.techStack); result.newSystem.dataModel = copy(base.system.dataModel); result.newSystem.designSystem = copy(base.system.designSystem);
      await commitArchitectureRevision({ mapId: mapA, anonId: actor, base, result });
    } else {
      const other = scope === 'overview' ? engine() : scope === 'architecture' ? engine(async () => ({ operations: [graphRemove('api')] }))
        : scope === 'tech-stack' ? engine(async () => stackOutput()) : engine(async () => databaseOutput());
      const input = scope === 'overview' ? request() : scope === 'architecture' ? archRequest() : scope === 'tech-stack' ? stackRequest() : databaseRequest();
      const q = await preview(other, randomUUID(), input); await apply(other, q);
    }
    const before = copy(db.maps.get(mapA)); await rejects(() => apply(e, p), 'revision_conflict'); assert.deepEqual(db.maps.get(mapA), before);
    assert.equal(db.maps.get(mapA).current_revision, 2); assert.equal(db.history.length, 3); assertReleased();
  });
  designFixture(); const entered = deferred(), release = deferred(), e = engine(async () => { entered.resolve(); await release.promise; return designOutput(); });
  const pending = preview(e, randomUUID(), designRequest()); await entered.promise; const other = engine(), q = await preview(other); await apply(other, q);
  release.resolve(); await rejects(() => pending, 'revision_conflict'); assertReleased();
});

test('S4I Design System expiry and tampered saved proposals cannot alter canonical data', async t => {
  for (const kind of ['expiry', 'operation', 'diff', 'summary', 'policy', 'context']) await t.test(kind, async () => {
    designFixture(); const e = engine(async () => designOutput()), p = await preview(e, randomUUID(), designRequest()), saved = db.proposals.get(p.response.proposalId);
    if (kind === 'expiry') db.clock = new Date(+db.clock + 901000);
    if (kind === 'operation') saved.preview_response.operations[0].value.value = 'Tampered';
    if (kind === 'diff') saved.preview_response.diff.designSystem.components.added = [];
    if (kind === 'summary') saved.preview_response.summary = 'Tampered';
    if (kind === 'policy') saved.validation_policy.scope = 'overview';
    if (kind === 'context') saved.preview_response.context.activeView = 'database';
    const before = copy(db.maps.get(mapA)); await rejects(() => apply(e, p), kind === 'expiry' ? 'proposal_expired' : 'proposal_obsolete');
    assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2); assertReleased();
  });
});

test('S4I Design System Apply stage failures roll back atomically; uncertain acknowledgement replays one committed revision', async t => {
  for (const stage of ['update-map', 'snapshot', 'applied', 'commit']) await t.test(stage, async () => {
    designFixture(); const { e } = allowance(t, async () => designOutput()), p = await preview(e, randomUUID(), designRequest()), before = copy(db.maps.get(mapA));
    db.failAt = stage; await assert.rejects(() => apply(e, p)); assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2);
    assert.equal(db.proposals.get(p.response.proposalId).state, 'ready'); assert.equal(db.usage.length, 1); assertReleased();
  });
  designFixture(); const e = engine(async () => designOutput()), p = await preview(e, randomUUID(), designRequest()); db.uncertainCommit = true;
  await assert.rejects(() => apply(e, p)); const replay = await apply(e, p); assert.equal(replay.replayed, true); assert.equal(replay.response.revision, 2);
  assert.equal(db.history.length, 3); assert.equal(db.modelCalls, 1); assertReleased();
});

test('S4I Design System rejection, concurrent Apply and terminal replay retain shared semantics', async t => {
  designFixture(); const { e } = allowance(t, async () => designOutput()), key = randomUUID(), p = await preview(e, key, designRequest());
  const before = copy(db.maps.get(mapA)), body = { rejected: true, expectedBaseRevision: 1 };
  const rejected = await e.reject(mapA, actor, p.response.proposalId, body); assert.equal(rejected.response.status, 'rejected');
  assert.deepEqual((await e.reject(mapA, actor, p.response.proposalId, body)).response, rejected.response);
  await rejects(() => apply(e, p), 'proposal_rejected'); assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2); assert.equal(db.usage.length, 1);
  assert.deepEqual((await preview(e, key, designRequest())).response, p.response);
  designFixture(); const race = engine(async () => designOutput()), q = await preview(race, randomUUID(), designRequest());
  const both = await Promise.all([apply(race, q), apply(race, q)]); assert.equal(both.filter(result => result.replayed).length, 1); assert.equal(db.history.length, 3);
  designFixture(); const opposite = engine(async () => designOutput()), r = await preview(opposite, randomUUID(), designRequest());
  const outcomes = await Promise.allSettled([apply(opposite, r), opposite.reject(mapA, actor, r.response.proposalId, body)]);
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1); assert.equal(db.history.length, 3); assertReleased();
});

test('S4I Design System contends for the shared last daily unit and same-key generation runs once', async t => {
  designFixture(); db.usage.push({ actorId: actor, mapId: mapA, createdAt: db.clock }); const entered = deferred(), release = deferred();
  const { e } = allowance(t, async () => { entered.resolve(); await release.promise; return designOutput(); });
  const key = randomUUID(), pending = preview(e, key, designRequest()); await entered.promise;
  await rejects(() => preview(e, key, designRequest()), 'preview_in_progress'); await rejects(() => preview(e, randomUUID(), databaseRequest()), 'daily_limit_exceeded');
  release.resolve(); await pending; assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 2); assertReleased();
});

test('S4I default factory chooses Design System provider and existing ledger without changing release gates', async t => {
  designFixture(); process.env.MAPPR_DAILY_ADMISSION_ENABLED = 'true'; t.after(() => delete process.env.MAPPR_DAILY_ADMISSION_ENABLED);
  const { createChangeEngine } = await import('../../src/services/changes/engine.ts'), e = createChangeEngine({ connect: () => db.connect() });
  providerHook = async config => { assert.equal(config.groqSchemaName, 'design_system_change'); assert.match(config.buildPrompt(), /canonical design system/); return designOutput(); };
  try {
    const p = await preview(e, randomUUID(), designRequest()), row = db.proposals.get(p.response.proposalId);
    assert.equal(row.generator_id, 'design-system-operations:shared-ai-v1'); assert.equal(row.request_payload.context.activeView, 'design-system');
    assert.equal([...db.daily.attempts.values()][0].operation, 'overview_preview'); assert.equal(db.usage.length, 1);
  } finally { providerHook = undefined; }
  process.env.MAPPR_CHANGES_ENABLED = 'true'; t.after(() => delete process.env.MAPPR_CHANGES_ENABLED);
  assert.throws(assertChangesAvailable, error => error.code === 'preview_policy_not_configured'); assertReleased();
});

test('S4I Design System HTTP Preview/Apply/rejection preserve strict requests and real owner authorization', async t => {
  designFixture(); const e = engine(async () => designOutput());
  const server = createApp({ changesRouter: createChangesRouter({ engine: e, assertAvailable: () => {} }) }).listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
  async function send(suffix, body, who = actor) {
    const text = JSON.stringify(body), cookie = `mappr_anon=${who}.${createHmac('sha256', process.env.COOKIE_SECRET).update(who).digest('hex')}`;
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port: server.address().port, path: `/maps/${mapA}/changes/${suffix}`, method: 'POST',
        headers: { Origin: process.env.FRONTEND_ORIGIN, Cookie: cookie, 'Idempotency-Key': randomUUID(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } }, res => {
        const parts = []; res.on('data', value => parts.push(value)); res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(parts).toString()) }));
      }); req.setTimeout(5000, () => req.destroy(new Error('Local fixture HTTP timeout'))); req.on('error', reject); req.end(text);
    });
  }
  assert.equal((await send('preview', designRequest(), stranger)).status, 404); assert.equal(db.modelCalls, 0);
  const p = await send('preview', designRequest()); assert.equal(p.status, 201); assert.deepEqual(p.body.affectedSections, ['designSystem']); assert.equal(p.headers['cache-control'], 'no-store');
  assert.equal((await send(`${p.body.proposalId}/apply`, { ...approval(), operations: [] })).status, 400);
  const applied = await send(`${p.body.proposalId}/apply`, approval()); assert.equal(applied.status, 200); assert.equal(applied.body.data.designSystem.colors[0].value, '#008800');
  assert.equal((await send(`${p.body.proposalId}/apply`, approval())).headers['idempotency-replayed'], 'true');
  const rejectEngine = engine(async () => ({ operations: [designRemove('components', 'Card')] })), q = await preview(rejectEngine, randomUUID(), designRequest(2));
  assert.equal((await send(`${q.response.proposalId}/reject`, { rejected: true, expectedBaseRevision: 2 })).body.status, 'rejected');
  assert.equal(db.maps.get(mapA).current_revision, 2); assertReleased();
});

const planItem = (description, relatedFeatures = []) => ({ description, relatedFeatures });
const planPhase = (phase, title, items = []) => ({ phase, title, items });
const planUp = value => ({ op: 'upsert_item', collection: 'developmentPlan', value });
const planRemove = key => ({ op: 'remove_item', collection: 'developmentPlan', key });
const planRequest = (revision = 1) => ({ instruction: 'Rename Foundation, add a Tooling phase, and remove Tasks.',
  context: { activeView: 'development_plan', selectedTarget: null }, expectedBaseRevision: revision });
function planFixture() {
  designFixture();
  const features = ['users', 'tasks'].map((id, i) => ({ id, name: id, description: id, relatedUsers: [], dependsOn: i ? ['users'] : [] }));
  const developmentPlan = [{ ...planPhase(1, 'Foundation', [{ ...planItem('Build users', ['users']), extension: 17 }, planItem('Configure CI')]), extension: 17 },
    { ...planPhase(3, 'Tasks', [{ ...planItem('Build tasks', ['tasks']), extension: 17 }]), extension: 17 }];
  for (const row of db.maps.values()) { row.data.features = copy(features); row.data.developmentPlan = copy(developmentPlan); }
  for (const row of db.history) { row.data.features = copy(features); row.data.developmentPlan = copy(developmentPlan); }
}
const planOutput = () => ({ operations: [planUp(planPhase(1, 'Accounts', [planItem('Build users', ['users']), planItem('Configure CI')])),
  planUp(planPhase(2, 'Tooling', [planItem('Configure linting')])), planRemove(3)] });

test('S4J Development Plan uses the shared lifecycle with complete title/task previews and one atomic scoped revision', async t => {
  planFixture(); const before = copy(db.maps), artifacts = copy(db.artifacts), { e } = allowance(t, async () => planOutput());
  const key = randomUUID(), p = await preview(e, key, planRequest());
  assert.deepEqual(db.maps, before); assert.equal(db.history.length, 2); assert.equal(db.usage.length, 1);
  assert.deepEqual(p.response.context, planRequest().context); assert.deepEqual(p.response.affectedSections, ['developmentPlan']);
  assert.deepEqual(p.response.operations, planOutput().operations); const d = p.response.diff.developmentPlan;
  assert.equal(d.changed[0].titleChanged, true); assert.equal(d.changed[0].before.title, 'Foundation'); assert.equal(d.changed[0].after.title, 'Accounts');
  assert.deepEqual(d.changed[0].items, { added: [], removed: [] }); assert.equal(d.added[0].phase, 2); assert.equal(d.removed[0].phase, 3);
  assert.equal(p.response.warnings[0].code, 'development_plan_only'); assert.equal(p.response.warnings[1].code, 'plan_tasks_without_ids');
  assert.deepEqual((await preview(e, key, planRequest())).response, p.response);
  await rejects(() => preview(e, key, { ...planRequest(), instruction: 'Different' }), 'idempotency_key_reused');
  const result = await apply(e, p); assert.equal(result.response.revision, 2); assert.equal(result.response.version, 2);
  const restored = copy(result.response.data); restored.developmentPlan = before.get(mapA).data.developmentPlan; assert.deepEqual(restored, before.get(mapA).data);
  assert.deepEqual(result.response.data.developmentPlan.map(part => part.phase), [1, 2]); assert.equal(result.response.data.developmentPlan[0].extension, 17);
  assert.equal(result.response.data.developmentPlan[0].items[0].extension, 17); assert.deepEqual(db.maps.get(mapB), before.get(mapB)); assert.deepEqual(db.artifacts, artifacts);
  assert.equal(db.maps.get(mapA).anon_id, before.get(mapA).anon_id); assert.equal(db.maps.get(mapA).input_description, before.get(mapA).input_description);
  assert.deepEqual(db.maps.get(mapA).created_at, before.get(mapA).created_at); assert.equal(db.history.length, 3);
  assert.deepEqual(db.history.at(-1).data, result.response.data); assert.equal(db.history.at(-1).change_metadata.validationPolicy.scope, 'development_plan');
  assert.equal(db.history.at(-1).patch, null); assert.equal((await apply(e, p)).replayed, true); assert.equal(db.usage.length, 1); assert.equal(db.modelCalls, 1);
  assert.ok(db.queries.some(sql => sql.startsWith('/* changes:update-map */') && sql.includes("'{developmentPlan}'"))); assertReleased();
});

test('S4J invalid plan identities/references/context fail before AI and quota admission', async t => {
  for (const kind of ['duplicate phase', 'duplicate task', 'unknown feature', 'bad schedule', 'target', 'view', 'owner', 'revision']) await t.test(kind, async () => {
    planFixture(); const input = planRequest(); let who = actor, code = 'change_not_valid';
    if (kind === 'duplicate phase') db.maps.get(mapA).data.developmentPlan.push(planPhase(3, 'Duplicate'));
    if (kind === 'duplicate task') db.maps.get(mapA).data.developmentPlan[0].items.push(planItem('Configure CI'));
    if (kind === 'unknown feature') db.maps.get(mapA).data.developmentPlan[0].items[0].relatedFeatures = ['missing'];
    if (kind === 'bad schedule') db.maps.get(mapA).data.developmentPlan[0].items[0].relatedFeatures = ['tasks'];
    if (kind === 'target') { input.context.selectedTarget = { kind: 'feature', id: 'tasks' }; code = 'unsupported_scope'; }
    if (kind === 'view') { input.context.activeView = 'development-plan'; code = 'unsupported_scope'; }
    if (kind === 'owner') { who = stranger; code = 'not_found'; }
    if (kind === 'revision') { input.expectedBaseRevision = 2; code = 'revision_conflict'; }
    db.history[0].data = copy(db.maps.get(mapA).data); const { e } = allowance(t, async () => planOutput());
    await rejects(() => preview(e, randomUUID(), input, mapA, who), code);
    assert.equal(db.proposals.size, 0); assert.equal(db.daily.attempts.size, 0); assert.equal(db.usage.length, 0); assert.equal(db.modelCalls, 0); assertReleased();
  });
});

test('S4J invalid/no-op/provider plan proposals settle failures once without consuming successful usage', async t => {
  for (const kind of ['dependency', 'unsupported field', 'no-op', 'provider']) await t.test(kind, async () => {
    planFixture(); const before = copy(db.maps.get(mapA)), { e } = allowance(t, async () => {
      if (kind === 'provider') throw new Error('Private fixture failure');
      if (kind === 'dependency') return { operations: [planRemove(1)] };
      if (kind === 'unsupported field') return { operations: [planUp({ ...planPhase(2, 'Tooling'), milestones: [] })] };
      return { operations: [planUp(planPhase(3, 'Tasks', [planItem('Build tasks', ['tasks'])]))] };
    });
    const key = randomUUID(), code = kind === 'provider' ? 'change_generation_failed' : kind === 'no-op' ? 'no_changes' : 'change_not_valid';
    await rejects(() => preview(e, key, planRequest()), code); await rejects(() => preview(e, key, planRequest()), code);
    assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2); assert.equal(db.usage.length, 0); assert.equal(db.modelCalls, 1);
    assert.equal([...db.daily.attempts.values()][0].state, 'failed'); assertReleased();
  });
});

test('S4J plan proposals share revision conflicts with all five earlier scopes and legacy iteration', async t => {
  for (const scope of ['overview', 'architecture', 'tech-stack', 'database', 'design-system', 'iterate']) await t.test(scope, async () => {
    planFixture(); const e = engine(async () => planOutput()), p = await preview(e, randomUUID(), planRequest());
    if (scope === 'iterate') {
      const base = await readCanonicalBase(mapA, actor), result = legacyResult(); result.newSystem = { ...copy(base.rawData), architecture: result.newSystem.architecture };
      await commitArchitectureRevision({ mapId: mapA, anonId: actor, base, result });
    } else {
      const other = scope === 'overview' ? engine() : scope === 'architecture' ? engine(async () => ({ operations: [graphRemove('api')] }))
        : scope === 'tech-stack' ? engine(async () => stackOutput()) : scope === 'database' ? engine(async () => databaseOutput()) : engine(async () => designOutput());
      const input = scope === 'overview' ? request() : scope === 'architecture' ? archRequest() : scope === 'tech-stack' ? stackRequest() : scope === 'database' ? databaseRequest() : designRequest();
      const q = await preview(other, randomUUID(), input); await apply(other, q);
    }
    const before = copy(db.maps.get(mapA)); await rejects(() => apply(e, p), 'revision_conflict'); assert.deepEqual(db.maps.get(mapA), before);
    assert.equal(db.maps.get(mapA).current_revision, 2); assert.equal(db.history.length, 3); assertReleased();
  });
  planFixture(); const entered = deferred(), release = deferred(), e = engine(async () => { entered.resolve(); await release.promise; return planOutput(); });
  const pending = preview(e, randomUUID(), planRequest()); await entered.promise; const other = engine(), q = await preview(other); await apply(other, q);
  release.resolve(); await rejects(() => pending, 'revision_conflict'); assertReleased();
});

test('S4J expiry and saved title/task/operation/policy tampering cannot commit a plan', async t => {
  for (const kind of ['expiry', 'operation', 'before title', 'after task', 'summary', 'policy', 'context']) await t.test(kind, async () => {
    planFixture(); const e = engine(async () => planOutput()), p = await preview(e, randomUUID(), planRequest()), saved = db.proposals.get(p.response.proposalId);
    if (kind === 'expiry') db.clock = new Date(+db.clock + 901000);
    if (kind === 'operation') saved.preview_response.operations[0].value.title = 'Tampered';
    if (kind === 'before title') saved.preview_response.diff.developmentPlan.changed[0].before.title = 'Tampered';
    if (kind === 'after task') saved.preview_response.diff.developmentPlan.changed[0].after.items = [];
    if (kind === 'summary') saved.preview_response.summary = 'Tampered';
    if (kind === 'policy') saved.validation_policy.scope = 'overview';
    if (kind === 'context') saved.preview_response.context.selectedTarget = { kind: 'feature', id: 'tasks' };
    const before = copy(db.maps.get(mapA)); await rejects(() => apply(e, p), kind === 'expiry' ? 'proposal_expired' : 'proposal_obsolete');
    assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2); assertReleased();
  });
});

test('S4J plan Apply rollback and uncertain acknowledgement recovery preserve exactly one revision and snapshot', async t => {
  for (const stage of ['update-map', 'snapshot', 'applied', 'commit']) await t.test(stage, async () => {
    planFixture(); const { e } = allowance(t, async () => planOutput()), p = await preview(e, randomUUID(), planRequest()), before = copy(db.maps.get(mapA));
    db.failAt = stage; await assert.rejects(() => apply(e, p)); assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2);
    assert.equal(db.proposals.get(p.response.proposalId).state, 'ready'); assert.equal(db.usage.length, 1); assertReleased();
  });
  planFixture(); const e = engine(async () => planOutput()), p = await preview(e, randomUUID(), planRequest()); db.uncertainCommit = true;
  await assert.rejects(() => apply(e, p)); const replay = await apply(e, p); assert.equal(replay.replayed, true); assert.equal(replay.response.revision, 2);
  assert.equal(db.history.length, 3); assert.equal(db.modelCalls, 1); assertReleased();
});

test('S4J plan rejection/concurrent Apply/ready replay keep existing terminal and allowance semantics', async t => {
  planFixture(); const { e } = allowance(t, async () => planOutput()), key = randomUUID(), p = await preview(e, key, planRequest()), before = copy(db.maps.get(mapA));
  const body = { rejected: true, expectedBaseRevision: 1 }, rejected = await e.reject(mapA, actor, p.response.proposalId, body);
  assert.equal(rejected.response.status, 'rejected'); assert.deepEqual((await e.reject(mapA, actor, p.response.proposalId, body)).response, rejected.response);
  await rejects(() => apply(e, p), 'proposal_rejected'); assert.deepEqual(db.maps.get(mapA), before); assert.equal(db.history.length, 2); assert.equal(db.usage.length, 1);
  assert.deepEqual((await preview(e, key, planRequest())).response, p.response);
  planFixture(); const race = engine(async () => planOutput()), q = await preview(race, randomUUID(), planRequest());
  const both = await Promise.all([apply(race, q), apply(race, q)]); assert.equal(both.filter(result => result.replayed).length, 1); assert.equal(db.history.length, 3);
  planFixture(); const opposite = engine(async () => planOutput()), r = await preview(opposite, randomUUID(), planRequest());
  const results = await Promise.allSettled([apply(opposite, r), opposite.reject(mapA, actor, r.response.proposalId, body)]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1); assert.equal(db.history.length, 3); assertReleased();
});

test('S4J plan preview shares the last daily unit and same-key contention starts one provider', async t => {
  planFixture(); db.usage.push({ actorId: actor, mapId: mapA, createdAt: db.clock }); const entered = deferred(), release = deferred();
  const { e } = allowance(t, async () => { entered.resolve(); await release.promise; return planOutput(); });
  const key = randomUUID(), pending = preview(e, key, planRequest()); await entered.promise;
  await rejects(() => preview(e, key, planRequest()), 'preview_in_progress'); await rejects(() => preview(e, randomUUID(), designRequest()), 'daily_limit_exceeded');
  release.resolve(); await pending; assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 2); assertReleased();
});

test('S4J default factory dispatches plan context through existing provider/admission without expanding release gates', async t => {
  planFixture(); process.env.MAPPR_DAILY_ADMISSION_ENABLED = 'true'; t.after(() => delete process.env.MAPPR_DAILY_ADMISSION_ENABLED);
  const { createChangeEngine } = await import('../../src/services/changes/engine.ts'), e = createChangeEngine({ connect: () => db.connect() });
  providerHook = async config => { assert.equal(config.groqSchemaName, 'development_plan_change'); assert.match(config.buildPrompt(), /canonical development plan/); return planOutput(); };
  try {
    const p = await preview(e, randomUUID(), planRequest()), saved = db.proposals.get(p.response.proposalId);
    assert.equal(saved.generator_id, 'development-plan-operations:shared-ai-v1'); assert.equal(saved.request_payload.context.activeView, 'development_plan');
    assert.equal([...db.daily.attempts.values()][0].operation, 'overview_preview'); assert.equal(db.usage.length, 1);
  } finally { providerHook = undefined; }
  process.env.MAPPR_CHANGES_ENABLED = 'true'; t.after(() => delete process.env.MAPPR_CHANGES_ENABLED);
  assert.throws(assertChangesAvailable, error => error.code === 'preview_policy_not_configured'); assertReleased();
});

test('S4J plan HTTP contract preserves approval/rejection validation, cookie ownership and replay headers', async t => {
  planFixture(); const e = engine(async () => planOutput());
  const server = createApp({ changesRouter: createChangesRouter({ engine: e, assertAvailable: () => {} }) }).listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
  async function send(suffix, body, who = actor) {
    const text = JSON.stringify(body), cookie = `mappr_anon=${who}.${createHmac('sha256', process.env.COOKIE_SECRET).update(who).digest('hex')}`;
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port: server.address().port, path: `/maps/${mapA}/changes/${suffix}`, method: 'POST',
        headers: { Origin: process.env.FRONTEND_ORIGIN, Cookie: cookie, 'Idempotency-Key': randomUUID(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } }, res => {
        const parts = []; res.on('data', part => parts.push(part)); res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(parts).toString()) }));
      }); req.setTimeout(5000, () => req.destroy(new Error('Local fixture HTTP timeout'))); req.on('error', reject); req.end(text);
    });
  }
  assert.equal((await send('preview', planRequest(), stranger)).status, 404); assert.equal(db.modelCalls, 0);
  const p = await send('preview', planRequest()); assert.equal(p.status, 201); assert.deepEqual(p.body.affectedSections, ['developmentPlan']);
  assert.equal(p.headers['cache-control'], 'no-store'); assert.equal((await send(`${p.body.proposalId}/apply`, { ...approval(), operations: [] })).status, 400);
  const result = await send(`${p.body.proposalId}/apply`, approval()); assert.equal(result.status, 200); assert.equal(result.body.data.developmentPlan[0].title, 'Accounts');
  assert.equal((await send(`${p.body.proposalId}/apply`, approval())).headers['idempotency-replayed'], 'true');
  const rejectEngine = engine(async () => ({ operations: [planRemove(2)] })), q = await preview(rejectEngine, randomUUID(), planRequest(2));
  assert.equal((await send(`${q.response.proposalId}/reject`, { rejected: true, expectedBaseRevision: 2 })).body.status, 'rejected');
  assert.equal(db.maps.get(mapA).current_revision, 2); assertReleased();
});

const { ARTIFACTS: trackedTypes, inputFingerprint: trackedInput, digest: trackedDigest, legacyTechArchHash,
  generatorVersion: trackedGeneratorVersion } = await import('../../src/services/artifacts/registry.ts');
const { ApiEndpointSchema } = await import('../../src/schema/apiContract.ts');
const apiRequest = (revision = 1) => ({ instruction: 'Change the orders endpoint response', context: { activeView: 'api_contract', selectedTarget: null }, expectedBaseRevision: revision });
const apiEndpoint = (id = 'orders') => ({ id, method: 'GET', path: '/' + id, summary: 'List orders', featureIds: ['orders'], entityIds: ['order'],
  access: 'authenticated', queryParams: [{ name: 'limit', type: 'integer', required: false, legacy: 17 }], bodyFields: [], successStatus: 200,
  responseFields: [{ name: 'id', type: 'uuid', required: true, extension: 17 }], errors: [{ status: 400, description: 'Invalid request', retryable: false }], tags: ['preserve','order'], extension: 17 });
const apiUp = value => ({ op: 'upsert_item', collection: 'apiContract.endpoints', value });
const apiOutput = (summary = 'List current orders') => ({ operations: [apiUp({ ...ApiEndpointSchema.parse(apiEndpoint()), summary })] });
function seedTracked(kind = 'api_contract', options = {}) {
  const map = db.maps.get(mapA), spec = trackedTypes[kind];
  const payload = Object.fromEntries(Object.keys(spec.fields).map(field => [field, field === 'overview' ? 'Keep overview' : field === 'migrations' ? null : []]));
  if (kind === 'api_contract') payload.endpoints = options.endpoints ?? [apiEndpoint()];
  if (kind === 'relational_schema') payload.tables = options.tables ?? [];
  if (kind === 'document_schema') payload.collections = options.collections ?? [];
  const previous = (db.trackedArtifacts.get(kind) ?? []).find(row => row.record.version === (options.version ?? map.current_revision));
  const record = { id: previous?.record.id ?? randomUUID(), map_id: mapA, ...payload,
    ...(spec.key === 'version' ? { version: options.version ?? map.current_revision } : spec.key === 'hash' ? { tech_arch_hash: legacyTechArchHash(map.data) } : {}),
    created_at: db.clock.toISOString(), updated_at: db.clock.toISOString() };
  const generation_id = randomUUID(), payload_text = JSON.stringify(record);
  const inputs = spec.inputs === 'dataModel' ? map.data.dataModel : spec.inputs === 'techArch' ? { techStack: map.data.techStack, architecture: map.data.architecture } : map.data;
  const row = { record, payload_text, generation_id, provenance: { id: generation_id, map_id: mapA, artifact_type: kind,
    source_revision: options.sourceRevision ?? map.current_revision, input_fingerprint: trackedInput(kind, JSON.stringify(inputs)),
    payload_fingerprint: trackedDigest(payload_text), generator_version: trackedGeneratorVersion(kind), dependency_policy: 's5a-provenance-v1',
    published_at: new Date(db.clock.getTime() + (db.trackedSequence = (db.trackedSequence ?? 0) + 1)).toISOString() } };
  db.trackedArtifacts.set(kind, [row, ...(db.trackedArtifacts.get(kind) ?? []).filter(other => other.record.id !== record.id)]);
  db.artifactGenerations.set(generation_id, { ...copy(row.provenance), origin: 'generated', parent_id: null,
    payload: copy(record), payload_text }); return row;
}
function advanceApiRevision() {
  const map = db.maps.get(mapA); map.current_revision++;
  db.history.push({ map_id: mapA, version: map.current_revision, data: copy(map.data), patch: null, summary: 'Synthetic concurrent revision', created_at: db.clock });
}
function apiFixture(options = {}) {
  db = new Database();
  for (const map of db.maps.values()) { map.data.features = [{ id: 'orders', name: 'Orders', description: 'Orders', relatedUsers: [], dependsOn: [] }];
    map.data.dataModel.entities = [{ id: 'order', name: 'Order', fields: [{ name: 'id', type: 'uuid' }] }]; }
  for (const row of db.history) row.data = copy(db.maps.get(row.map_id).data);
  while (db.maps.get(mapA).current_revision < (options.revision ?? 1)) advanceApiRevision();
  return seedTracked('api_contract', options);
}
const apiPreview = (e, key = randomUUID(), input = apiRequest()) => preview(e, key, input);
const rehashApi = row => { row.payload_text = JSON.stringify(row.record); row.provenance.payload_fingerprint = trackedDigest(row.payload_text); };

test('S4K B3 Preview captures a coherent private artifact base before AI and publishes only immutable proposal/usage', async t => {
  const row = apiFixture({ revision: 2, version: 1, sourceRevision: 1 });
  for (const kind of Object.keys(trackedTypes).filter(kind => kind !== 'api_contract')) seedTracked(kind);
  const before = copy({ maps: db.maps, history: db.history, artifacts: db.trackedArtifacts });
  const { e } = allowance(t, async (base, instruction, signal, context, artifact) => {
    const p = [...db.proposals.values()][0], evidence = p.request_payload._apiContract;
    assert.deepEqual(base, db.maps.get(mapA).data); assert.deepEqual(artifact, { endpoints: row.record.endpoints });
    assert.equal(instruction, apiRequest().instruction); assert.deepEqual(context, apiRequest().context); assert.ok(signal instanceof AbortSignal);
    assert.equal(p.state, 'generating'); assert.equal([...db.daily.attempts.values()][0].state, 'reserved');
    assert.deepEqual(JSON.parse(evidence.canonicalText), base); assert.equal(evidence.recordText, row.payload_text);
    assert.deepEqual(evidence.payload, artifact); assert.ok(evidence.headToken); assert.equal(evidence.baseArtifact.sourceRevision, 1);
    artifact.endpoints[0].summary = 'Mutated provider input'; base.meta.productName = 'Mutated provider input';
    return apiOutput();
  });
  const key = randomUUID(), p = await apiPreview(e, key, apiRequest(2)), saved = db.proposals.get(p.response.proposalId), r = p.response;
  assert.equal(r.contractVersion, 1); assert.equal(r.status, 'ready'); assert.equal(r.baseRevision, 2); assert.deepEqual(r.context, apiRequest().context);
  assert.deepEqual(r.baseArtifact, { artifactType: 'api_contract', version: 1, generationId: row.generation_id, sourceRevision: 1 });
  assert.deepEqual(r.affectedSections, ['apiContract']); assert.deepEqual(r.artifactImpactsContext, { asOfRevision: 3, semantics: 'proposed_revision_snapshot' });
  assert.ok(r.artifactImpacts.every(impact => impact.action === 'retain'), 'No downstream dependencies are invented for an API payload edit');
  assert.deepEqual(r.diff.apiContract.before, { endpoints: row.record.endpoints });
  assert.equal(r.diff.apiContract.after.endpoints[0].summary, 'List current orders');
  assert.equal(r.diff.apiContract.after.endpoints[0].queryParams[0].legacy, 17);
  assert.equal(r.diff.apiContract.after.endpoints[0].errors[0].retryable, false);
  assert.deepEqual(r.diff.apiContract.endpoints.changed[0].changedFields, ['summary']); assert.deepEqual(r.operations, apiOutput().operations);
  assert.equal(r.summary, 'Updated API contract: 1 endpoint updated.'); assert.equal(r.warnings[0].code, 'api_contract_only');
  const { apiContract, ...canonicalDiff } = r.diff; const { computeSystemDiff } = await import('../../src/services/diff.ts');
  assert.deepEqual(canonicalDiff, { ...computeSystemDiff(before.maps.get(mapA).data, before.maps.get(mapA).data), hasChanges: true });
  assert.equal(r.expiresAt, '2026-11-10T12:15:00.000Z'); assert.deepEqual(saved.preview_response, r);
  assert.equal(saved.candidate_fingerprint, trackedDigest(JSON.stringify(r.diff.apiContract.after)));
  const { _apiContract, ...normalized } = saved.request_payload; assert.deepEqual(normalized, apiRequest(2));
  assert.equal(saved.request_digest, trackedDigest(JSON.stringify(apiRequest(2))));
  assert.deepEqual({ maps: db.maps, history: db.history, artifacts: db.trackedArtifacts }, before);
  assert.equal(db.usage.length, 1); assert.equal([...db.daily.attempts.values()][0].operation, 'overview_preview');
  assert.equal('_apiContract' in r, false); assert.equal('data' in r, false); assertReleased();
});

test('S4K B3 generated-empty bases support additions and substantive field updates retain complete endpoint snapshots', async t => {
  apiFixture({ endpoints: [] }); const added = ApiEndpointSchema.parse(apiEndpoint());
  const { e } = allowance(t, async () => ({ operations: [apiUp(added)] })); const p = await apiPreview(e);
  assert.deepEqual(p.response.diff.apiContract.before, { endpoints: [] }); assert.deepEqual(p.response.diff.apiContract.endpoints.added, [added]);
  apiFixture(); const value = ApiEndpointSchema.parse(apiEndpoint()); value.responseFields.push({ name: 'state', type: 'string', required: true });
  const next = await apiPreview(engine(async () => ({ operations: [apiUp(value)] })));
  assert.deepEqual(next.response.diff.apiContract.endpoints.changed[0].changedFields, ['responseFields']);
  assert.equal(next.response.diff.apiContract.endpoints.changed[0].before.responseFields.length, 1);
  assert.equal(next.response.diff.apiContract.endpoints.changed[0].after.responseFields.length, 2); assertReleased();
});

test('S4K B3 missing/stale/unverified/invalid legacy bases and unsupported contexts fail before admission or AI', async t => {
  const cases = [
    ['missing', () => db.trackedArtifacts.set('api_contract', []), 'artifact_not_ready'],
    ['unverified', row => row.provenance = null, 'artifact_not_ready'],
    ['no generation', row => row.generation_id = null, 'artifact_not_ready'],
    ['bad generation', row => row.generation_id = 'not-a-uuid', 'artifact_not_ready'],
    ['unknown source', row => row.provenance.source_revision = null, 'artifact_not_ready'],
    ['stale source', row => row.provenance.input_fingerprint = '0'.repeat(64), 'artifact_stale'],
    ['stale payload', row => { row.record.endpoints[0].summary = 'Unexpected outside edit'; row.payload_text = JSON.stringify(row.record); }, 'artifact_stale'],
    ['old generator', row => row.provenance.generator_version = 'obsolete', 'artifact_stale'],
    ['colon path', row => { row.record.endpoints[0].path = '/orders/:id'; rehashApi(row); }, 'invalid_base_artifact'],
    ['dangling links', row => { row.record.endpoints[0].entityIds = ['missing']; rehashApi(row); }, 'invalid_base_artifact'],
  ];
  for (const [name, mutate, code] of cases) await t.test(name, async t => {
    const row = apiFixture(); mutate(row); const { e } = allowance(t, async () => apiOutput());
    await rejects(() => apiPreview(e), code); assert.equal(db.modelCalls, 0); assert.equal(db.proposals.size, 0);
    assert.equal(db.daily.attempts.size, 0); assert.equal(db.usage.length, 0); assertReleased();
  });
  apiFixture(); const e = engine(async () => apiOutput());
  await rejects(() => apiPreview(e, randomUUID(), { ...apiRequest(), context: { activeView: 'api_contract', selectedTarget: { kind: 'entity', id: 'order' } } }), 'unsupported_scope');
  await rejects(() => apiPreview(e, randomUUID(), { ...apiRequest(), _apiContract: {} }), 'invalid_request');
  await rejects(() => apiPreview(e, randomUUID(), apiRequest(2)), 'revision_conflict');
  await rejects(() => preview(e, randomUUID(), apiRequest(), mapA, stranger), 'not_found');
  assert.equal(db.modelCalls, 0); assertReleased();
});

test('S4K B3 private evidence retains exact SQL artifact text instead of reserializing raw numeric extensions', async () => {
  const row = apiFixture(); row.record.endpoints[0].precise = 17;
  row.payload_text = JSON.stringify(row.record).replace('"precise":17', '"precise":9007199254740993');
  row.record = JSON.parse(row.payload_text); row.provenance.payload_fingerprint = trackedDigest(row.payload_text);
  const before = copy(row), p = await apiPreview(engine(async () => apiOutput()));
  const saved = db.proposals.get(p.response.proposalId).request_payload._apiContract;
  assert.equal(saved.recordText, before.payload_text); assert.ok(saved.recordText.includes('9007199254740993'));
  assert.notEqual(saved.recordText, JSON.stringify(row.record)); assert.deepEqual(row, before); assertReleased();
});

test('S4K B3 same-key replay never recaptures a new artifact or extends expiry', async t => {
  apiFixture(); const { e } = allowance(t, async () => apiOutput()), key = randomUUID(), p = await apiPreview(e, key);
  const originalEvidence = copy(db.proposals.get(p.response.proposalId).request_payload);
  seedTracked('api_contract', { endpoints: [{ ...apiEndpoint(), summary: 'New generation' }] }); advanceApiRevision(); db.clock = new Date(db.clock.getTime() + 1000000);
  const replay = await apiPreview(e, key, { ...apiRequest(), instruction: '  ' + apiRequest().instruction + '  ' });
  assert.equal(replay.replayed, true); assert.deepEqual(replay.response, p.response);
  assert.deepEqual(db.proposals.get(p.response.proposalId).request_payload, originalEvidence);
  await rejects(() => apiPreview(e, key, { ...apiRequest(), instruction: 'Different instruction' }), 'idempotency_key_reused');
  assert.equal(db.proposals.get(p.response.proposalId).state, 'ready'); assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 1); assertReleased();
});

test('S4K B3 failures/no-ops/timeouts become immutable outcomes and release daily holds without successful usage', async t => {
  for (const [name, code] of [['invalid','change_not_valid'],['noop','no_changes'],['provider','change_generation_failed'],['timeout','generation_timeout'],['lease','generation_timeout']]) await t.test(name, async t => {
    apiFixture(); const late = deferred();
    const { e } = allowance(t, async () => {
      if (name === 'provider') throw new Error('private-sentinel provider prompt');
      if (name === 'timeout') return late.promise;
      if (name === 'lease') db.expireAtReady = true;
      return name === 'invalid' ? { operations: [apiUp({ ...ApiEndpointSchema.parse(apiEndpoint()), examples: [] })] }
        : name === 'noop' ? { operations: [apiUp(ApiEndpointSchema.parse(apiEndpoint()))] } : apiOutput();
    }, { generationTimeoutMs: 10 });
    const key = randomUUID(); await rejects(() => apiPreview(e, key), code); await rejects(() => apiPreview(e, key), code);
    assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 0); assert.equal([...db.daily.attempts.values()][0].state, 'failed');
    late.resolve(apiOutput()); await new Promise(done => setImmediate(done)); assertReleased();
  });
});

test('S4K B3 canonical advancement and same/cross-slot generation/content replacement prevent ready publication', async t => {
  for (const kind of ['revision','same-slot','cross-slot','content','source-binding','evidence']) await t.test(kind, async t => {
    const row = apiFixture({ revision: 2, version: 2 }); const entered = deferred(), release = deferred();
    const { e } = allowance(t, async () => { entered.resolve(); await release.promise; return apiOutput(); });
    const key = randomUUID(), pending = apiPreview(e, key, apiRequest(2)); await entered.promise; assertReleased();
    if (kind === 'revision') advanceApiRevision();
    if (kind === 'same-slot') seedTracked('api_contract');
    if (kind === 'cross-slot') seedTracked('api_contract', { version: 1, sourceRevision: 1 });
    if (kind === 'content') { row.record.endpoints[0].summary = 'Changed with same generation UUID'; rehashApi(row); }
    if (kind === 'source-binding') row.provenance.source_revision = 1;
    if (kind === 'evidence') [...db.proposals.values()][0].request_payload._apiContract.recordText = 'Tampered';
    const before = copy({ maps: db.maps, history: db.history, artifacts: db.trackedArtifacts }); release.resolve();
    const code = kind === 'revision' ? 'revision_conflict' : kind === 'evidence' ? 'proposal_obsolete' : 'artifact_conflict';
    await rejects(() => pending, code); await rejects(() => apiPreview(e, key, apiRequest(2)), code);
    assert.deepEqual({ maps: db.maps, history: db.history, artifacts: db.trackedArtifacts }, before);
    assert.equal(db.usage.length, 0); assert.equal([...db.daily.attempts.values()][0].state, 'failed'); assert.equal(db.modelCalls, 1); assertReleased();
  });
});

test('S4K B3 unknown reservation/ready outcomes recover by the same key without recapture, duplicate AI or usage', async t => {
  for (const stage of ['reservation','ready','ready-rollback']) await t.test(stage, async t => {
    apiFixture(); const { e } = allowance(t, async () => { if (stage === 'ready') db.uncertainCommit = true;
      if (stage === 'ready-rollback') db.failAt = 'commit'; return apiOutput(); });
    if (stage === 'reservation') {
      const query = db.query.bind(db); db.query = async (...args) => { const result = await query(...args);
        if (args[0].startsWith('/* changes:reserve */')) db.uncertainCommit = true; return result; };
    }
    const key = randomUUID(); await assert.rejects(() => apiPreview(e, key));
    const saved = copy([...db.proposals.values()][0]); assert.ok(saved.request_payload._apiContract.recordText);
    if (stage === 'ready') { const p = await apiPreview(e, key); assert.equal(p.replayed, true); assert.deepEqual(p.response, saved.preview_response);
      assert.equal(db.usage.length, 1); assert.equal(db.modelCalls, 1); }
    else { await rejects(() => apiPreview(e, key), 'preview_in_progress'); db.clock = new Date(db.clock.getTime() + 181000);
      await rejects(() => apiPreview(e, key), 'generation_timeout'); assert.equal(db.usage.length, 0);
      assert.equal(db.modelCalls, stage === 'reservation' ? 0 : 1); }
    assertReleased();
  });
});

test('S4K B3 concurrent keys share the last daily unit and same-key recovery performs one generation', async t => {
  apiFixture(); db.usage.push({ actorId: actor, mapId: mapA, created_at: db.clock });
  const entered = deferred(), release = deferred(), { e } = allowance(t, async () => { entered.resolve(); await release.promise; return apiOutput(); });
  const key = randomUUID(), first = apiPreview(e, key); await entered.promise;
  await rejects(() => apiPreview(e, key), 'preview_in_progress'); await rejects(() => apiPreview(e), 'daily_limit_exceeded');
  release.resolve(); await first; assert.equal((await apiPreview(e, key)).replayed, true);
  assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 2); assertReleased();
});

test('S4K B3 factory uses the existing provider/admission with captured artifact context and keeps the hosted interlock', async t => {
  apiFixture(); process.env.MAPPR_DAILY_ADMISSION_ENABLED = 'true'; t.after(() => { delete process.env.MAPPR_DAILY_ADMISSION_ENABLED; delete process.env.MAPPR_CHANGES_ENABLED; providerHook = undefined; });
  const { createChangeEngine } = await import('../../src/services/changes/engine.ts');
  providerHook = async config => { assert.equal(config.groqSchemaName, 'api_contract_change');
    assert.match(config.buildPrompt(), /saved API Contract artifact/); assert.match(config.buildPrompt(), /currentApiContract/); return apiOutput(); };
  const p = await apiPreview(createChangeEngine({ connect: () => db.connect() })), saved = db.proposals.get(p.response.proposalId);
  assert.equal(saved.generator_id, 'api-contract-operations:shared-ai-v1'); assert.equal(saved.validation_policy.scope, 'api_contract');
  assert.equal([...db.daily.attempts.values()][0].operation, 'overview_preview'); assert.equal(db.usage.length, 1);
  process.env.MAPPR_CHANGES_ENABLED = 'true'; assert.throws(assertChangesAvailable, error => error.code === 'preview_policy_not_configured'); assertReleased();
});

test('S4K B3 HTTP Preview preserves owner/Origin/CORS, strict input, replay headers, errors and Preview-only scope', async t => {
  const original = copy(apiFixture()); let mutateDuringAI;
  const e = engine(async () => { mutateDuringAI?.(); return apiOutput(); });
  const server = createApp({ changesRouter: createChangesRouter({ engine: e, assertAvailable: () => {} }) }).listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
  async function send(suffix = 'preview', body = apiRequest(), options = {}) {
    const who = options.actor ?? actor, text = JSON.stringify(body);
    const headers = { Origin: options.origin ?? process.env.FRONTEND_ORIGIN, 'Content-Type': options.contentType ?? 'application/json',
      'Content-Length': Buffer.byteLength(text), 'Idempotency-Key': options.key ?? randomUUID() };
    if (options.cookie !== false) headers.Cookie = `mappr_anon=${who}.${createHmac('sha256', process.env.COOKIE_SECRET).update(who).digest('hex')}`;
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port: server.address().port, path: `/maps/${mapA}/changes/${suffix}`, method: 'POST', headers }, res => {
        const parts = []; res.on('data', part => parts.push(part)); res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(parts).toString()) }));
      }); req.setTimeout(5000, () => req.destroy(new Error('Fixture HTTP timeout'))); req.on('error', reject); req.end(text);
    });
  }
  assert.equal((await send('preview', apiRequest(), { cookie: false })).status, 401);
  assert.equal((await send('preview', apiRequest(), { actor: stranger })).status, 404);
  assert.equal((await send('preview', apiRequest(), { origin: 'https://evil.test' })).status, 403);
  assert.equal((await send('preview', apiRequest(), { key: 'invalid' })).status, 400);
  assert.equal((await send('preview', apiRequest(), { contentType: 'text/plain' })).status, 400);
  assert.equal((await send('preview', { ...apiRequest(), instruction: 'x'.repeat(2001) })).status, 400);
  assert.equal((await send('preview', { ...apiRequest(), instruction: 'x'.repeat(103000) })).status, 413);
  assert.equal(db.modelCalls, 0);
  for (const [code, mutate, retry] of [
    ['artifact_not_ready', () => db.trackedArtifacts.set('api_contract', []), 'none'],
    ['invalid_base_artifact', () => { const row = copy(original); row.record.endpoints[0].path = '/orders/:id'; rehashApi(row); db.trackedArtifacts.set('api_contract', [row]); }, 'none'],
    ['artifact_stale', () => { const row = copy(original); row.provenance.input_fingerprint = '0'.repeat(64); db.trackedArtifacts.set('api_contract', [row]); }, 'refresh_map'],
    ['artifact_conflict', () => { mutateDuringAI = () => seedTracked('api_contract'); }, 'refresh_map'],
  ]) {
    db.trackedArtifacts.set('api_contract', [copy(original)]); mutateDuringAI = undefined; mutate();
    const result = await send(); assert.equal(result.status, 409); assert.equal(result.body.error, code); assert.equal(result.body.retry, retry);
    assert.ok(result.body.requestId); assert.ok(result.body.message); assert.deepEqual(result.body.details, {});
    assert.equal(result.headers['cache-control'], 'no-store');
    assert.equal(result.headers['access-control-allow-credentials'], 'true');
    assert.equal(JSON.stringify(result.body).includes('recordText'), false);
  }
  mutateDuringAI = undefined; db.trackedArtifacts.set('api_contract', [copy(original)]);
  const key = randomUUID(), ready = await send('preview', apiRequest(), { key }); assert.equal(ready.status, 201);
  assert.equal(ready.body.context.activeView, 'api_contract'); assert.deepEqual(ready.body.affectedSections, ['apiContract']);
  const replay = await send('preview', apiRequest(), { key }); assert.equal(replay.headers['idempotency-replayed'], 'true'); assert.deepEqual(replay.body, ready.body);
  const rejected = await send(`${ready.body.proposalId}/reject`, { rejected: true, expectedBaseRevision: 1 });
  assert.equal(rejected.status, 200); assert.equal(rejected.body.status, 'rejected');
  assert.equal((await send(`${ready.body.proposalId}/apply`, approval())).body.error, 'proposal_rejected');
  assert.equal(db.maps.get(mapA).current_revision, 1); assert.equal(db.history.filter(row => row.map_id === mapA).length, 1); assertReleased();
});

const apiCommitState = () => copy({ maps: db.maps, history: db.history, artifacts: db.trackedArtifacts, generations: db.artifactGenerations, usage: db.usage });
const apiReject = (e, p, revision = p.response.baseRevision) => e.reject(mapA, actor, p.response.proposalId, { rejected: true, expectedBaseRevision: revision });

test('S4K B4 Apply commits one unchanged canonical snapshot, reviewed API publication, fresh lineage, history event and immutable receipt', async t => {
  const source = apiFixture({ revision: 2, version: 1, sourceRevision: 1 });
  for (const kind of Object.keys(trackedTypes).filter(kind => kind !== 'api_contract')) seedTracked(kind);
  const { e } = allowance(t, async () => apiOutput()), p = await apiPreview(e, randomUUID(), apiRequest(2)), before = apiCommitState();
  const result = await apply(e, p, approval(2)), receipt = result.response;
  assert.equal(receipt.status, 'applied'); assert.equal(receipt.previousRevision, 2); assert.equal(receipt.revision, 3); assert.equal(receipt.version, 3);
  assert.deepEqual(receipt.data, before.maps.get(mapA).data); assert.deepEqual(db.maps.get(mapA).data, before.maps.get(mapA).data);
  assert.deepEqual(db.maps.get(mapB), before.maps.get(mapB));
  for (const field of ['anon_id','input_description','created_at']) assert.deepEqual(db.maps.get(mapA)[field], before.maps.get(mapA)[field]);
  assert.equal(db.maps.get(mapA).current_revision, 3); assert.ok(db.maps.get(mapA).updated_at > before.maps.get(mapA).updated_at);
  assert.deepEqual(receipt.diff, p.response.diff); assert.deepEqual(receipt.baseArtifact, p.response.baseArtifact);
  assert.deepEqual({ endpoints: receipt.apiContract.endpoints }, p.response.diff.apiContract.after);
  assert.deepEqual(receipt.artifactFreshnessContext, { asOfRevision: 3, semantics: 'transaction_snapshot' });
  assert.equal(receipt.apiContract.version, 3); assert.equal(receipt.apiContract.sourceRevision, 3); assert.equal(receipt.apiContract.currentRevision, 3);
  assert.equal(receipt.apiContract.createdAt, new Date(source.record.created_at).toISOString());
  assert.equal(receipt.apiContract.readMode, 'tracked'); assert.equal(receipt.apiContract.isCurrent, true); assert.equal(receipt.apiContract.inspectionOnly, false);
  assert.deepEqual(receipt.apiContract.freshness, { status: 'fresh', reason: 'inputs_unchanged' });
  assert.equal(receipt.apiContract.endpoints[0].queryParams[0].legacy, 17); assert.equal(receipt.apiContract.endpoints[0].errors[0].retryable, false);
  const generation = db.artifactGenerations.get(receipt.apiContract.generationId);
  assert.equal(generation.origin, 'review_edit'); assert.equal(generation.parent_id, source.generation_id); assert.equal(generation.source_revision, 3);
  assert.equal(generation.input_fingerprint, source.provenance.input_fingerprint);
  assert.equal(generation.payload_fingerprint, trackedDigest(generation.payload_text));
  assert.equal(db.artifactGenerations.size, before.generations.size + 1); assert.equal(db.trackedArtifacts.get('api_contract').length, 2);
  assert.deepEqual(db.history.slice(0, before.history.length), before.history);
  const event = db.history.at(-1).change_metadata.apiContractEvent;
  assert.equal(event.revision, 3); assert.equal(event.proposalId, p.response.proposalId); assert.deepEqual(event.diff, p.response.diff.apiContract);
  assert.deepEqual(event.baseArtifact, p.response.baseArtifact); assert.equal(event.publication.generationId, generation.id);
  assert.equal(event.publication.parentGenerationId, source.generation_id);
  for (const kind of Object.keys(trackedTypes)) assert.equal(receipt.artifactFreshness[kind].status, 'fresh', kind);
  assert.deepEqual(db.proposals.get(p.response.proposalId).apply_receipt, receipt);
  assert.equal(db.usage.length, 1); assert.equal(db.modelCalls, 1); assert.equal(db.daily.attempts.size, 1);
  assert.ok(db.queries.some(sql => sql.startsWith('/* changes:api-update-map */') && !sql.includes('SET data'))); assertReleased();
});

test('S4K B4 additions/removals/empty output and nested field/error/method edits publish exactly the reviewed document', async t => {
  for (const kind of ['empty','replace','nested']) await t.test(kind, async () => {
    apiFixture(); const value = ApiEndpointSchema.parse(apiEndpoint());
    value.method = 'PATCH'; value.path = '/orders/{orderId}'; value.queryParams[0].type = 'number'; value.queryParams[0].required = true;
    value.responseFields.push({ name: 'state', type: 'string', required: true }); value.errors[0].description = 'Updated error';
    value.errors.push({ status: 422, description: 'Invalid content' });
    const remove = { op: 'remove_item', collection: 'apiContract.endpoints', key: 'orders' };
    const operations = kind === 'empty' ? [remove] : kind === 'replace' ? [remove, apiUp({ ...value, id: 'replacement' })] : [apiUp(value)];
    const e = engine(async () => ({ operations })), p = await apiPreview(e), receipt = (await apply(e, p)).response;
    assert.deepEqual({ endpoints: receipt.apiContract.endpoints }, p.response.diff.apiContract.after);
    assert.equal(receipt.apiContract.freshness.status, 'fresh'); assert.equal(receipt.revision, 2);
    if (kind === 'empty') assert.deepEqual(receipt.apiContract.endpoints, []);
    if (kind === 'nested') { assert.equal(receipt.apiContract.endpoints[0].queryParams[0].legacy, 17); assert.equal(receipt.apiContract.endpoints[0].errors[0].retryable, false); }
    assertReleased();
  });
});

test('S4K B4 raw JSONB extensions survive artifact, history and receipt persistence without numeric reserialization', async () => {
  const row = apiFixture(); row.record.endpoints[0].precise = 17;
  row.payload_text = JSON.stringify(row.record).replace('"precise":17', '"precise":9007199254740993');
  row.record = JSON.parse(row.payload_text); row.provenance.payload_fingerprint = trackedDigest(row.payload_text);
  const e = engine(async () => apiOutput()), p = await apiPreview(e), receipt = (await apply(e, p)).response;
  const generation = db.artifactGenerations.get(receipt.apiContract.generationId);
  assert.ok(generation.payload_text.includes('9007199254740993'));
  assert.ok(db.history.at(-1).change_metadata_text.includes('9007199254740993'));
  assert.ok(db.proposals.get(p.response.proposalId).apply_receipt_text.includes('9007199254740993'));
  assert.equal(db.proposals.get(p.response.proposalId).request_payload._apiContract.recordText, row.payload_text); assertReleased();
});

test('S4K B4 JSONB object-key reordering does not invalidate original B3 evidence or candidate fingerprints', async () => {
  apiFixture(); const e = engine(async () => apiOutput()), p = await apiPreview(e), saved = db.proposals.get(p.response.proposalId);
  const reorder = value => Array.isArray(value) ? value.map(reorder) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, reorder(value[key])])) : value;
  saved.request_payload = reorder(saved.request_payload); saved.preview_response = reorder(saved.preview_response);
  const result = await apply(e, p); assert.equal(result.response.revision, 2); assert.deepEqual(result.response.diff, p.response.diff); assertReleased();
});

test('S4K B4 malformed/tampered saved proposal evidence cannot partially publish', async t => {
  const cases = [
    ['operations', s => s.preview_response.operations[0].value.summary = 'Hidden edit', 'proposal_obsolete'],
    ['candidate', s => s.preview_response.diff.apiContract.after.endpoints[0].summary = 'Hidden edit', 'proposal_obsolete'],
    ['before', s => s.preview_response.diff.apiContract.before.endpoints[0].summary = 'Wrong base', 'proposal_obsolete'],
    ['delta', s => s.preview_response.diff.apiContract.endpoints.changed = [], 'proposal_obsolete'],
    ['summary', s => s.preview_response.summary = 'False summary', 'proposal_obsolete'],
    ['policy', s => s.validation_policy.operations = 999, 'proposal_obsolete'],
    ['hash', s => s.candidate_fingerprint = '0'.repeat(64), 'proposal_obsolete'],
    ['evidence missing', s => delete s.request_payload._apiContract, 'proposal_obsolete'],
    ['raw text', s => s.request_payload._apiContract.recordText = 'not JSON', 'proposal_obsolete'],
    ['private canonical snapshot', s => s.request_payload._apiContract.canonicalText = '{}', 'proposal_obsolete'],
    ['request identity', s => s.request_digest = '0'.repeat(64), 'proposal_obsolete'],
    ['artifact header', s => s.preview_response.baseArtifact.sourceRevision = 99, 'proposal_obsolete'],
    ['warnings', s => s.preview_response.warnings = [], 'proposal_obsolete'],
    ['context', s => s.preview_response.context.activeView = 'overview', 'proposal_obsolete'],
    ['no response', s => s.preview_response = null, 'proposal_not_ready'],
    ['generating', s => s.state = 'generating', 'proposal_not_ready'],
  ];
  for (const [name, mutate, code] of cases) await t.test(name, async () => {
    apiFixture(); const e = engine(async () => apiOutput()), p = await apiPreview(e); mutate(db.proposals.get(p.response.proposalId));
    const before = apiCommitState(); await rejects(() => apply(e, p), code); assert.deepEqual(apiCommitState(), before); assertReleased();
  });
});

test('S4K B4 new Apply detects canonical advancement and same/cross-slot API identity, content, source or freshness conflicts', async t => {
  for (const kind of ['revision','same-slot','cross-slot','content','source','stale']) await t.test(kind, async () => {
    const row = apiFixture({ revision: 2, version: 2 }); const e = engine(async () => apiOutput()), p = await apiPreview(e, randomUUID(), apiRequest(2));
    if (kind === 'revision') advanceApiRevision();
    if (kind === 'same-slot') seedTracked('api_contract');
    if (kind === 'cross-slot') seedTracked('api_contract', { version: 1, sourceRevision: 1 });
    if (kind === 'content') { row.record.endpoints[0].summary = 'Replacement'; rehashApi(row); }
    if (kind === 'source') row.provenance.source_revision = 1;
    if (kind === 'stale') row.provenance.input_fingerprint = '0'.repeat(64);
    const before = apiCommitState(), code = kind === 'revision' ? 'revision_conflict' : kind === 'stale' ? 'artifact_stale' : 'artifact_conflict';
    await rejects(() => apply(e, p, approval(2)), code); await rejects(() => apply(e, p, approval(2)), code);
    assert.deepEqual(apiCommitState(), before); assert.equal(db.proposals.get(p.response.proposalId).state, 'conflicted'); assertReleased();
  });
});

test('S4K B4 every publication stage rolls back revision/history/artifact/generation/receipt and permits safe retry', async t => {
  for (const stage of ['api-project','api-update','api-snapshot','api-insert','api-provenance','api-attach','api-applied','commit']) await t.test(stage, async () => {
    apiFixture(); const e = engine(async () => apiOutput()), p = await apiPreview(e), before = apiCommitState(); db.failAt = stage;
    await assert.rejects(() => apply(e, p)); assert.deepEqual(apiCommitState(), before);
    assert.equal(db.proposals.get(p.response.proposalId).state, 'ready'); assert.equal(db.proposals.get(p.response.proposalId).apply_receipt, null);
    const receipt = (await apply(e, p)).response; assert.equal(receipt.revision, 2); assert.equal(db.artifactGenerations.size, before.generations.size + 1);
    assert.equal(db.history.length, before.history.length + 1); assertReleased();
  });
});

test('S4K B4 simultaneous Apply and competing proposals allocate only one canonical revision/publication', async () => {
  apiFixture(); let e = engine(async () => apiOutput()), p = await apiPreview(e);
  const same = await Promise.all([apply(e, p), apply(e, p)]); assert.equal(same.filter(r => r.replayed).length, 1);
  assert.deepEqual(same[0].response, same[1].response); assert.equal(db.artifactGenerations.size, 2); assert.equal(db.maps.get(mapA).current_revision, 2); assertReleased();
  apiFixture(); e = engine(async () => apiOutput()); p = await apiPreview(e); const other = await apiPreview(e);
  const competing = await Promise.allSettled([apply(e, p), apply(e, other)]);
  assert.equal(competing.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(competing.find(r => r.status === 'rejected').reason.code, 'revision_conflict');
  assert.equal(db.artifactGenerations.size, 2); assert.equal(db.history.filter(row => row.map_id === mapA).length, 2); assertReleased();
});

test('S4K B4 original Apply receipt survives uncertain commit, expiry, later revisions and API regeneration/head replacement', async t => {
  apiFixture(); const { e } = allowance(t, async () => apiOutput()), p = await apiPreview(e); db.uncertainCommit = true;
  await assert.rejects(() => apply(e, p)); const original = copy(db.proposals.get(p.response.proposalId).apply_receipt); assert.ok(original);
  seedTracked('api_contract', { endpoints: [{ ...apiEndpoint(), summary: 'Independent regenerated artifact' }] });
  advanceApiRevision(); db.maps.get(mapA).data.product.summary = 'Later canonical edit'; db.history.at(-1).data = copy(db.maps.get(mapA).data);
  seedTracked('api_contract', { version: 1, endpoints: [{ ...apiEndpoint(), summary: 'Another head' }] });
  db.clock = new Date(db.clock.getTime() + 1000000); const before = apiCommitState();
  const replay = await apply(e, p); assert.equal(replay.replayed, true); assert.deepEqual(replay.response, original); assert.deepEqual(apiCommitState(), before);
  assert.equal(replay.response.apiContract.currentRevision, 2); assert.equal(replay.response.revision, 2); assert.equal(db.maps.get(mapA).current_revision, 3);
  assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 1); assert.equal(db.daily.attempts.size, 1);
  await rejects(() => apply(e, p, approval(2)), 'proposal_mismatch');
  await rejects(() => e.apply(mapA, stranger, p.response.proposalId, approval()), 'not_found');
  await rejects(() => apiReject(e, p), 'proposal_not_ready'); assertReleased();
});

test('S4K B4 Reject reuses HTTP-200 terminal semantics, original base matching, no publication/refund, and Apply/Reject serialization', async t => {
  apiFixture(); let { e } = allowance(t, async () => apiOutput()); let p = await apiPreview(e); advanceApiRevision(); seedTracked('api_contract');
  const before = apiCommitState(), rejected = await apiReject(e, p); assert.equal(rejected.response.status, 'rejected'); assert.equal(rejected.response.baseRevision, 1);
  db.clock = new Date(db.clock.getTime() + 1000); assert.deepEqual((await apiReject(e, p)).response, rejected.response);
  assert.deepEqual(apiCommitState(), before); await rejects(() => apply(e, p), 'proposal_rejected'); assert.equal(db.usage.length, 1); assertReleased();
  for (const first of ['apply','reject']) {
    apiFixture(); ({ e } = allowance(t, async () => apiOutput())); p = await apiPreview(e);
    const actions = first === 'apply' ? [apply(e, p), apiReject(e, p)] : [apiReject(e, p), apply(e, p)];
    const results = await Promise.allSettled(actions); assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    const state = db.proposals.get(p.response.proposalId).state;
    assert.ok(['applied','failed'].includes(state)); assert.equal(db.maps.get(mapA).current_revision, state === 'applied' ? 2 : 1);
    assert.equal(db.artifactGenerations.size, state === 'applied' ? 2 : 1); assert.equal(db.usage.length, 1); assertReleased();
  }
  apiFixture(); e = engine(async () => apiOutput()); p = await apiPreview(e); db.clock = new Date(db.clock.getTime() + 1000000);
  await rejects(() => apply(e, p), 'proposal_expired'); await rejects(() => apiReject(e, p), 'proposal_not_ready'); assertReleased();
});

test('S4K B4 pending regeneration and Apply share B1 parent locks; the losing publication cannot supersede the edit', async () => {
  apiFixture(); const e = engine(async () => apiOutput()), p = await apiPreview(e);
  const { captureArtifactSource, publishArtifact } = await import('../../src/services/artifacts/provenance.ts');
  const pending = await captureArtifactSource(mapA, actor, 'api_contract');
  const entered = deferred(), release = deferred(), waiting = deferred();
  db.onApiUpdate = async () => { entered.resolve(); await release.promise; }; db.onWait = () => waiting.resolve();
  const applying = apply(e, p); await entered.promise;
  const regenerating = publishArtifact(pending, actor, async () => { assert.fail('Old generation must not publish'); });
  const loser = rejects(() => regenerating, 'artifact_source_changed'); await waiting.promise; release.resolve();
  await Promise.all([applying, loser]); assert.equal(db.maps.get(mapA).current_revision, 2); assert.equal(db.artifactGenerations.size, 2); assertReleased();
});

test('S4K B4 an occupied future artifact slot causes whole-transaction rollback rather than overwriting an unrelated record', async () => {
  apiFixture(); const e = engine(async () => apiOutput()), p = await apiPreview(e);
  const occupied = seedTracked('api_contract', { version: 2 }); occupied.provenance = null;
  const before = apiCommitState(); await rejects(() => apply(e, p), 'artifact_conflict');
  assert.deepEqual(apiCommitState(), before); assert.equal(db.proposals.get(p.response.proposalId).state, 'ready'); assertReleased();
});

test('S4K B4 regeneration winning first uses actual B1 publication and invalidates a same-revision Apply', async () => {
  apiFixture(); const e = engine(async () => apiOutput()), p = await apiPreview(e);
  const { captureArtifactSource, publishArtifact } = await import('../../src/services/artifacts/provenance.ts');
  const source = await captureArtifactSource(mapA, actor, 'api_contract');
  await publishArtifact(source, actor, async client => (await client.query('/* fixture:regenerate-api */',
    [mapA, source.revision, JSON.stringify([{ ...ApiEndpointSchema.parse(apiEndpoint()), summary: 'Regeneration won' }]),
      db.proposals.get(p.response.proposalId).request_payload._apiContract.recordText])).rows[0]);
  const before = apiCommitState(); await rejects(() => apply(e, p), 'artifact_conflict');
  assert.deepEqual(apiCommitState(), before); assert.equal(db.maps.get(mapA).current_revision, 1); assertReleased();
});

test('S4K B4 HTTP Apply/Reject, tracked reads, regeneration and historical events preserve existing transport/read contracts', async t => {
  apiFixture(); const { e } = allowance(t, async () => apiOutput());
  const server = createApp({ changesRouter: createChangesRouter({ engine: e, assertAvailable: () => {} }) }).listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); providerHook = undefined; });
  async function send(method, suffix, body, options = {}) {
    const who = options.actor ?? actor, headers = { Origin: options.origin ?? process.env.FRONTEND_ORIGIN, 'Content-Type': 'application/json' };
    if (options.cookie !== false) headers.Cookie = `mappr_anon=${who}.${createHmac('sha256', process.env.COOKIE_SECRET).update(who).digest('hex')}`;
    if (suffix.endsWith('/preview')) headers['Idempotency-Key'] = randomUUID();
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port: server.address().port, path: `/maps/${options.mapId ?? mapA}${suffix}`, method, headers }, res => {
        const parts = []; res.on('data', part => parts.push(part)); res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(parts).toString()) }));
      }); req.setTimeout(5000, () => req.destroy(new Error('Fixture HTTP timeout'))); req.on('error', reject); req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }
  const first = await send('POST', '/changes/preview', apiRequest()); assert.equal(first.status, 201);
  const path = `/changes/${first.body.proposalId}/apply`;
  assert.equal((await send('POST', path, approval(), { cookie: false })).status, 401);
  assert.equal((await send('POST', path, approval(), { actor: stranger })).status, 404);
  assert.equal((await send('POST', path, approval(), { origin: 'https://evil.test' })).status, 403);
  assert.equal((await send('POST', path, { approved: false, expectedBaseRevision: 1 })).status, 400);
  assert.equal((await send('POST', path, { ...approval(), operations: [] })).status, 400);
  const committed = await send('POST', path, approval()); assert.equal(committed.status, 200); assert.equal(committed.body.revision, 2);
  assert.equal(committed.headers['cache-control'], 'no-store');
  const tracked = await send('GET', '/api-contract?freshness=tracked'); assert.equal(tracked.status, 200); assert.deepEqual(tracked.body, committed.body.apiContract);
  const adjacent = await send('GET', '/diff?from=1&to=2', undefined, { cookie: false }); assert.equal(adjacent.status, 200);
  assert.equal(adjacent.body.diff.hasChanges, true); assert.deepEqual(adjacent.body.diff.apiContract, first.body.diff.apiContract);
  assert.deepEqual(adjacent.body.apiContractEvents.map(event => event.revision), [2]);
  const immutableEvent = copy(adjacent.body.apiContractEvents[0]);
  providerHook = async config => { assert.equal(config.groqSchemaName, 'api_contract'); return { endpoints: [{ ...ApiEndpointSchema.parse(apiEndpoint()), summary: 'Independent regeneration' }] }; };
  const regenerated = await send('POST', '/api-contract', {}); assert.equal(regenerated.status, 201); assert.equal(regenerated.body.version, 2);
  const current = await send('GET', '/api-contract?freshness=tracked'); assert.notEqual(current.body.generationId, committed.body.apiContract.generationId);
  assert.equal(current.body.currentRevision, 2); assert.equal(current.body.endpoints[0].summary, 'Independent regeneration');
  const replay = await send('POST', path, approval()); assert.equal(replay.status, 200); assert.deepEqual(replay.body, committed.body);
  assert.equal(replay.headers['idempotency-replayed'], 'true'); assert.equal(db.usage.length, 2, 'One Preview and one explicit regeneration, no Apply charge');
  assert.deepEqual((await send('GET', '/diff?from=1&to=2')).body.apiContractEvents[0], immutableEvent);
  // A second edit after independent regeneration records its own real before.
  const secondEngine = engine(async () => apiOutput('Second reviewed edit'));
  const second = await apiPreview(secondEngine, randomUUID(), apiRequest(2)); await apply(secondEngine, second, approval(2));
  const secondAdjacent = await send('GET', '/diff?from=2&to=3'); assert.equal(secondAdjacent.body.diff.apiContract.before.endpoints[0].summary, 'Independent regeneration');
  advanceApiRevision();
  const wide = await send('GET', '/diff?from=1&to=4'); assert.equal(wide.status, 200); assert.equal(wide.body.diff.hasChanges, true);
  assert.equal('apiContract' in wide.body.diff, false); assert.deepEqual(wide.body.apiContractEvents.map(event => event.revision), [2,3]);
  assert.deepEqual(wide.body.apiContractEvents[0], immutableEvent);
  assert.equal('apiContractEvents' in (await send('GET', '/diff?from=3&to=4')).body, false);
  const versions = await send('GET', '/versions'); assert.equal(versions.status, 200);
  assert.deepEqual(Object.keys(versions.body[0]).sort(), ['createdAt','summary','version']); assert.equal(versions.body[0].version, 4);
  const legacy = copy(db.history.find(row => row.map_id === mapB)); legacy.version = 2; legacy.data.product.summary = 'Legacy canonical edit'; db.history.push(legacy);
  const legacyDiff = await send('GET', '/diff?from=1&to=2', undefined, { mapId: mapB, cookie: false });
  assert.equal(legacyDiff.status, 200); assert.equal(legacyDiff.body.diff.hasChanges, true); assert.equal('apiContractEvents' in legacyDiff.body, false);
  assert.equal('apiContract' in legacyDiff.body.diff, false); assertReleased();
});

test('S4K B4 history validation fails closed on corrupt/foreign events without looking at current artifacts', async () => {
  apiFixture(); const e = engine(async () => apiOutput()), p = await apiPreview(e); await apply(e, p);
  const { apiContractHistoryEvents } = await import('../../src/services/apiContractHistory.ts');
  const eventRow = copy(db.history.at(-1)); assert.equal(apiContractHistoryEvents(mapA, 1, 2, [eventRow]).length, 1);
  assert.deepEqual(apiContractHistoryEvents(mapA, 2, 2, [eventRow]), []);
  assert.deepEqual(apiContractHistoryEvents(mapA, 2, 1, [eventRow]), []);
  for (const mutate of [row => row.map_id = mapB, row => row.change_metadata.apiContractEvent.publication.parentGenerationId = randomUUID(),
    row => row.change_metadata.apiContractEvent.diff.after.endpoints[0].summary = 'Corruption', row => row.proposal_id = randomUUID()]) {
    const row = copy(eventRow); mutate(row); assert.throws(() => apiContractHistoryEvents(mapA, 1, 2, [row]));
  }
  assertReleased();
});

test('S4K B5 frontend fixtures capture real HTTP envelopes and remain compatible with the checked-in synthetic examples', async t => {
  const fixtureUrl = new URL('../fixtures/s4k-contract.json', import.meta.url);
  const captured = { fixtureVersion: 1, evidence: 'Synthetic offline HTTP captures; real routers and engine, mocked database and AI. Session credentials and transport-only headers omitted.', scenarios: [] };
  let activeEngine, output;
  const reset = (options = {}) => {
    const row = apiFixture(options);
    output = apiOutput(); activeEngine = allowance(t, async () => copy(output)).e;
    return row;
  };
  const savedAttemptLimit = process.env.DAILY_AI_ATTEMPT_LIMIT;
  t.after(() => { if (savedAttemptLimit === undefined) delete process.env.DAILY_AI_ATTEMPT_LIMIT; else process.env.DAILY_AI_ATTEMPT_LIMIT = savedAttemptLimit; });
  reset();
  // The forwarding fixture lets independent scenarios reuse one ephemeral server.
  // Every call still enters the actual shared engine and middleware.
  const router = createChangesRouter({ engine: {
    preview: (...args) => activeEngine.preview(...args), apply: (...args) => activeEngine.apply(...args),
    reject: (...args) => activeEngine.reject(...args),
  }, assertAvailable: () => {} });
  const server = createApp({ changesRouter: router }).listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
  async function capture(name, method, suffix, body, expectedStatus, key) {
    const path = `/maps/${mapA}${suffix}`, headers = { Origin: process.env.FRONTEND_ORIGIN, 'Content-Type': 'application/json',
      ...(key ? { 'Idempotency-Key': key } : {}) };
    const result = await new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port: server.address().port, path, method,
        headers: { ...headers, Cookie: `mappr_anon=${actor}.${createHmac('sha256', process.env.COOKIE_SECRET).update(actor).digest('hex')}` } }, res => {
        const parts = []; res.on('data', part => parts.push(part)); res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: Object.fromEntries(
          ['content-type','cache-control','idempotency-replayed','retry-after','x-mappr-current-revision','x-mappr-artifact-generation']
            .filter(key => res.headers[key] !== undefined).map(key => [key, res.headers[key]])), body: JSON.parse(Buffer.concat(parts).toString()) }));
      }); req.setTimeout(5000, () => req.destroy(new Error('Offline contract fixture timeout'))); req.on('error', reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
    assert.equal(result.status, expectedStatus, `${name}: ${JSON.stringify(result.body)}`);
    captured.scenarios.push({ name, request: { method, path, headers, ...(body === undefined ? {} : { body }) }, response: result });
    return result;
  }
  const postPreview = (name, revision = 1, status = 201, key = randomUUID()) => capture(name, 'POST', '/changes/preview', apiRequest(revision), status, key);
  reset({ revision: 2, version: 1, sourceRevision: 1, endpoints: [apiEndpoint(), apiEndpoint('legacy')] });
  for (const kind of Object.keys(trackedTypes).filter(kind => kind !== 'api_contract')) seedTracked(kind);
  output = { operations: [apiUp({ ...ApiEndpointSchema.parse(apiEndpoint()), summary: 'List current orders' }),
    { op: 'remove_item', collection: 'apiContract.endpoints', key: 'legacy' },
    apiUp({ ...ApiEndpointSchema.parse(apiEndpoint('health')), path: '/status', summary: 'Health status', featureIds: [], entityIds: [] })] };
  const key = randomUUID(), ready = await postPreview('preview_populated_add_update_remove', 2, 201, key);
  assert.deepEqual(ready.body.diff.apiContract.endpoints.added.map(item => item.id), ['health']);
  assert.deepEqual(ready.body.diff.apiContract.endpoints.removed.map(item => item.id), ['legacy']);
  assert.deepEqual(ready.body.diff.apiContract.endpoints.changed[0].changedFields, ['summary']);
  assert.equal(ready.body.baseArtifact.sourceRevision, 1);
  const again = await postPreview('preview_same_key_replay', 2, 201, key); assert.deepEqual(again.body, ready.body);
  await capture('preview_changed_body_conflict', 'POST', '/changes/preview', { ...apiRequest(2), instruction: 'A different request' }, 409, key);
  const applyPath = `/changes/${ready.body.proposalId}/apply`;
  const applied = await capture('apply_complete_receipt', 'POST', applyPath, approval(2), 200);
  assert.deepEqual(applied.body.data, db.maps.get(mapA).data); assert.equal(applied.body.revision, 3);
  await capture('tracked_after_apply', 'GET', '/api-contract?freshness=tracked', undefined, 200);
  await capture('history_adjacent_api', 'GET', '/diff?from=2&to=3', undefined, 200);
  // Independent regeneration has no map revision of its own. Its synthetic
  // replacement is deliberately different from the first event's after-payload.
  seedTracked('api_contract', { endpoints: [{ ...apiEndpoint(), summary: 'Independent regenerated contract' }] });
  output = apiOutput('Second reviewed API edit');
  const second = await postPreview('preview_after_independent_regeneration', 3);
  await capture('apply_second_edit', 'POST', `/changes/${second.body.proposalId}/apply`, approval(3), 200);
  advanceApiRevision(); seedTracked();
  db.clock = new Date(db.clock.getTime() + 3600000);
  const replay = await capture('apply_original_receipt_replay_after_revision_regeneration_expiry', 'POST', applyPath, approval(2), 200);
  assert.deepEqual(replay.body, applied.body); assert.equal(db.maps.get(mapA).current_revision, 5);
  assert.equal(db.usage.length, 2); assert.equal(db.modelCalls, 2);
  await capture('history_wide_two_recorded_events', 'GET', '/diff?from=1&to=5', undefined, 200);
  await capture('history_legacy_no_api_events', 'GET', '/diff?from=4&to=5', undefined, 200);
  const oldPreview = await postPreview('preview_original_replay_after_apply_expiry', 2, 201, key); assert.deepEqual(oldPreview.body, ready.body);

  reset({ endpoints: [] }); output = { operations: [apiUp(ApiEndpointSchema.parse(apiEndpoint()))] };
  const empty = await postPreview('preview_generated_empty_base'); assert.deepEqual(empty.body.diff.apiContract.before, { endpoints: [] });

  reset(); const rejection = await postPreview('preview_for_reject'); advanceApiRevision();
  const rejectPath = `/changes/${rejection.body.proposalId}/reject`, rejectBody = { rejected: true, expectedBaseRevision: 1 };
  const beforeReject = copy({ map: db.maps.get(mapA), artifacts: db.trackedArtifacts, history: db.history, usage: db.usage });
  const rejected = await capture('reject_http_200_original_base', 'POST', rejectPath, rejectBody, 200);
  assert.deepEqual((await capture('reject_terminal_replay', 'POST', rejectPath, rejectBody, 200)).body, rejected.body);
  await capture('apply_rejected_proposal', 'POST', `/changes/${rejection.body.proposalId}/apply`, approval(), 410);
  assert.deepEqual({ map: db.maps.get(mapA), artifacts: db.trackedArtifacts, history: db.history, usage: db.usage }, beforeReject);

  for (const [name, edit, code] of [
    ['missing', () => db.trackedArtifacts.set('api_contract', []), 'artifact_not_ready'],
    ['unverified', row => row.provenance = null, 'artifact_not_ready'],
    ['stale', row => row.provenance.input_fingerprint = '0'.repeat(64), 'artifact_stale'],
    ['invalid_legacy', row => { row.record.endpoints[0].path = '/orders/:id'; rehashApi(row); }, 'invalid_base_artifact'],
  ]) {
    const row = reset(); edit(row); const failed = await postPreview(`preview_base_${name}`, 1, 409);
    assert.equal(failed.body.error, code); assert.equal(db.proposals.size, 0); assert.equal(db.modelCalls, 0);
  }
  reset(); await postPreview('preview_revision_conflict', 2, 409);
  reset(); let proposal = await postPreview('preview_for_revision_conflict'); advanceApiRevision();
  await capture('apply_revision_conflict', 'POST', `/changes/${proposal.body.proposalId}/apply`, approval(), 409);
  reset(); proposal = await postPreview('preview_for_artifact_conflict'); seedTracked();
  await capture('apply_artifact_conflict', 'POST', `/changes/${proposal.body.proposalId}/apply`, approval(), 409);

  for (const kind of ['invalid_candidate','no_op']) {
    reset(); output = kind === 'invalid_candidate' ? { operations: [apiUp({ ...ApiEndpointSchema.parse(apiEndpoint()), successStatus: 500 })] }
      : apiOutput(apiEndpoint().summary);
    const failedKey = randomUUID(), failed = await postPreview(`preview_${kind}`, 1, 422, failedKey);
    const failedReplay = await postPreview(`preview_${kind}_same_key_failure_replay`, 1, 422, failedKey);
    assert.equal(failedReplay.body.error, failed.body.error); assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 0);
    assert.equal([...db.daily.attempts.values()][0].state, 'failed');
  }
  reset(); proposal = await postPreview('preview_for_expiry'); db.clock = new Date(db.clock.getTime() + 900001);
  await capture('apply_expired', 'POST', `/changes/${proposal.body.proposalId}/apply`, approval(), 410);
  for (const kind of ['daily','capacity','attempts']) {
    reset();
    if (kind === 'attempts') {
      process.env.DAILY_AI_ATTEMPT_LIMIT = '2'; const day = new Date(db.clock); day.setUTCHours(0,0,0,0);
      for (let index = 0; index < 2; index++) { const id = randomUUID(); db.daily.attempts.set(id, { id, actor_id: actor, state: 'failed',
        quota_day_start: day, quota_day_end: new Date(+day + 86400000) }); }
    } else for (let index = 0; index < (kind === 'daily' ? 2 : 200); index++) db.usage.push({ actorId: kind === 'daily' ? actor : stranger, createdAt: db.clock });
    const denied = await postPreview(`preview_${kind}_limit`, 1, kind === 'capacity' ? 503 : 429);
    assert.equal(denied.headers['retry-after'], undefined); assert.equal(db.modelCalls, 0);
    delete process.env.DAILY_AI_ATTEMPT_LIMIT;
  }
  const text = JSON.stringify(captured);
  for (const privateValue of ['_apiContract','canonicalText','recordText','headToken','parentGenerationId','Cookie','mappr_anon','private-sentinel']) {
    assert.equal(text.includes(privateValue), false, `Private fixture leak: ${privateValue}`);
  }
  // Only inherently variable transport identities/timestamps/fingerprints are
  // normalized for snapshot comparison. All fields, content, ordering and codes
  // are still checked. The JSON examples retain their actual synthetic values.
  const normalize = value => {
    if (typeof value === 'string') return value.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
      .replace(/\b[0-9a-f]{64}\b/g, '<fingerprint>').replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g, '<timestamp>');
    if (Array.isArray(value)) return value.map(normalize);
    return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item)])) : value;
  };
  if (process.env.MAPPR_S4K_WRITE_FIXTURES === 'true') writeFileSync(fixtureUrl, JSON.stringify(captured, null, 2) + '\n');
  const expectedFixture = JSON.parse(readFileSync(fixtureUrl, 'utf8'));
  if (process.env.MAPPR_S4K_WRITE_FIXTURES !== 'true') {
    for(const historical of expectedFixture.scenarios){const current=captured.scenarios.find(item=>item.name===historical.name);
      reconcileReadmeR8DiffHeaders(historical.response,current.response,historical.request.path);}
    // Preserve the transferred pre-R4 capture. Only these exact incidental
    // README generator fields have an approved version transition; no field,
    // status, freshness, ordering or non-README version is dropped from comparison.
    for (const name of ['apply_complete_receipt','apply_second_edit','apply_original_receipt_replay_after_revision_regeneration_expiry']) {
      const historical = expectedFixture.scenarios.find(item => item.name === name).response.body.artifactFreshness.readme;
      const current = captured.scenarios.find(item => item.name === name).response.body.artifactFreshness.readme;
      assert.equal(historical.generatorVersion, 'readme:s5a-1');
      assert.equal(current.generatorVersion, 'readme:hybrid-v1');
      historical.generatorVersion = 'readme:hybrid-v1'; // Comparison copy only; original fixture bytes stay untouched.
    }
  }
  assert.deepEqual(normalize(expectedFixture), normalize(captured)); assertReleased();
});

test('local browser mode uses real cookie/owner/origin, revision and quota paths and creates only explicit synthetic fixtures', async t => {
  db = new Database(); const originalMaps = copy(db.maps), savedEnv = { ...process.env };
  t.after(() => { for (const key of Object.keys(process.env)) if (!Object.hasOwn(savedEnv, key)) delete process.env[key]; Object.assign(process.env, savedEnv); });
  Object.assign(process.env, { NODE_ENV: 'development', PORT: '4000', FRONTEND_ORIGIN: 'http://localhost:3000',
    MAPPR_LOCAL_CHANGES_TESTING: 'true', MAPPR_CHANGES_ENABLED: 'true', MAPPR_DAILY_ADMISSION_ENABLED: 'true', MAPPR_REVISION_WRITES_ENABLED: 'true' });
  const { e } = allowance(t, async (_base, _instruction, _signal, context) => context.activeView === 'overview'
    ? { summary: 'Updated synthetic browser fixture.' } : { operations: [graphUpsert(graphNode('api', 'Updated API'))] });
  const server = createApp({ changesRouter: createChangesRouter({ engine: e }) }).listen(4000, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
  async function send(method, path, body, cookie, extra = {}) {
    const text = body === undefined ? undefined : JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port: 4000, method, path, headers: { Host: 'localhost:4000', Origin: process.env.FRONTEND_ORIGIN,
        ...(cookie ? { Cookie: cookie } : {}), ...(text ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } : {}), ...extra } }, res => {
        const parts = []; res.on('data', data => parts.push(data)); res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(parts).toString()) }));
      }); req.setTimeout(5000, () => req.destroy(new Error('Local fixture HTTP timeout'))); req.on('error', reject); req.end(text);
    });
  }
  const health = await send('GET', '/health'); assert.equal(health.status, 200); const setCookie = health.headers['set-cookie'][0];
  assert.match(setCookie, /HttpOnly/); assert.match(setCookie, /SameSite=Lax/); assert.doesNotMatch(setCookie, /; Secure/);
  const cookie = setCookie.split(';')[0]; assert.deepEqual(db.maps, originalMaps); assert.equal(db.usage.length, 0);
  const key = randomUUID(), headers = { 'Idempotency-Key': key };
  assert.equal((await send('POST', '/dev/local-test-map', { create: true }, undefined, headers)).status, 401);
  assert.equal((await send('POST', '/dev/local-test-map', { create: true }, cookie, { ...headers, Origin: 'http://untrusted.test' })).status, 403);
  assert.equal((await send('POST', '/dev/local-test-map', { create: true }, cookie, { ...headers, 'X-Forwarded-For': '127.0.0.1' })).status, 503);
  assert.equal((await send('POST', '/dev/local-test-map', { create: true, data: {} }, cookie, headers)).status, 400);
  db.failAt = 'local-fixture-snapshot'; assert.equal((await send('POST', '/dev/local-test-map', { create: true }, cookie, headers)).status, 503);
  assert.deepEqual(db.maps, originalMaps); assert.equal(db.history.length, 2);
  const created = await send('POST', '/dev/local-test-map', { create: true }, cookie, headers);
  assert.equal(created.status, 201); assert.equal(created.body.revision, 1); assert.equal(created.body.disposable, true); assert.equal(db.usage.length, 0);
  assert.equal(created.headers['access-control-allow-origin'], 'http://localhost:3000'); assert.equal(created.headers['access-control-allow-credentials'], 'true');
  const replay = await send('POST', '/dev/local-test-map', { create: true }, cookie, headers);
  assert.equal(replay.status, 200); assert.equal(replay.headers['idempotency-replayed'], 'true'); assert.equal(db.maps.size, 3); assert.equal(db.history.length, 3);
  assert.equal((await send('POST', '/dev/local-test-map', { create: true }, cookie, { 'Idempotency-Key': mapA })).status, 404);
  const mapId = created.body.mapId, path = `/maps/${mapId}/changes`;
  assert.equal((await send('POST', `${path}/preview`, request(), undefined, { 'Idempotency-Key': randomUUID() })).status, 401);
  process.env.NODE_ENV = 'production'; const blocked = await send('POST', `${path}/preview`, request(), cookie, { 'Idempotency-Key': randomUUID() });
  assert.equal(blocked.status, 503); assert.equal(blocked.body.error, 'preview_policy_not_configured'); assert.equal(db.modelCalls, 0); process.env.NODE_ENV = 'development';
  const p = await send('POST', `${path}/preview`, request(), cookie, { 'Idempotency-Key': randomUUID() }); assert.equal(p.status, 201); assert.equal(db.usage.length, 1);
  const result = await send('POST', `${path}/${p.body.proposalId}/apply`, approval(), cookie); assert.equal(result.status, 200); assert.equal(result.body.revision, 2);
  const architecture = await send('POST', `${path}/preview`, archRequest(2), cookie, { 'Idempotency-Key': randomUUID() }); assert.equal(architecture.status, 201);
  const denied = await send('POST', `${path}/preview`, stackRequest(2), cookie, { 'Idempotency-Key': randomUUID() });
  assert.equal(denied.status, 429); assert.equal(denied.body.error, 'daily_limit_exceeded'); assert.equal(db.modelCalls, 2);
  assert.equal((await send('POST', `${path}/${architecture.body.proposalId}/reject`, { rejected: true, expectedBaseRevision: 2 }, cookie)).status, 200);
  assert.equal(db.usage.length, 2); for (const [id, map] of originalMaps) assert.deepEqual(db.maps.get(id), map); assertReleased();
});

// R8 uses the same transaction/HTTP/admission fixtures as S4K, never a second engine.
const schemaCanonical = JSON.parse(readFileSync(new URL('../fixtures/db-schema-r7.json', import.meta.url), 'utf8'));
const schemaRelational = JSON.parse(readFileSync(new URL('../fixtures/relational-r1.json', import.meta.url), 'utf8'));
const schemaDocument = JSON.parse(readFileSync(new URL('../fixtures/document-r4.json', import.meta.url), 'utf8'));
const { RelationalTableSchema } = await import('../../src/schema/relationalSchema.ts');
const { DocumentCollectionSchema } = await import('../../src/schema/documentSchema.ts');
const schemaPolicy = await import('../../src/services/changes/dbSchema.ts');
function schemaFixture(kind, options = {}) {
  db = new Database();
  for (const map of db.maps.values()) map.data = copy(schemaCanonical.system);
  for (const row of db.history) row.data = copy(db.maps.get(row.map_id).data);
  while (db.maps.get(mapA).current_revision < (options.revision ?? 1)) advanceApiRevision();
  const tables = copy(schemaRelational.tables);
  tables[0].extension = copy(schemaCanonical.metadata); tables[0].columns[1].extension = copy(schemaCanonical.metadata);
  tables[2].columns[0].references.extension = copy(schemaCanonical.metadata);
  return seedTracked(kind, { tables, collections: [copy(schemaDocument.specialCollection), ...copy(schemaDocument.generatedCollections)], ...options });
}
const schemaRoot = kind => kind === 'relational_schema' ? 'tables' : 'collections';
const schemaDomain = kind => kind === 'relational_schema' ? 'relationalSchema' : 'documentSchema';
const schemaRequest = (kind, revision = 1) => ({ instruction: 'Change this saved schema without changing the canonical model.',
  context: { activeView: kind, selectedTarget: null }, expectedBaseRevision: revision });
const schemaPreview = (e, kind, key = randomUUID(), revision = 1) => preview(e, key, schemaRequest(kind, revision));
function schemaOutput(kind, record) {
  const sql = kind === 'relational_schema', value = (sql ? RelationalTableSchema : DocumentCollectionSchema).parse(record[schemaRoot(kind)][0]);
  if (sql) value.columns[1].enumValues.push('reviewed');
  else value.fields.find(field => field.name === 'constructor').required = true;
  return { operations: [{ op: 'upsert_item', collection: schemaDomain(kind) + '.' + schemaRoot(kind), value }] };
}
const schemaState = () => copy({ maps: db.maps, history: db.history, artifacts: db.trackedArtifacts, generations: db.artifactGenerations });

test('DB schema frontend contract bundle captures current HTTP behavior and exact numeric boundary evidence', async t => {
  const { captureSchemaContract } = await import('./db-schema-contract-capture.mjs');
  await captureSchemaContract(t, { get db() { return db; }, schemaFixture, schemaOutput, allowance,
    createApp, createChangesRouter, mapA, actor, stranger, schemaRequest, schemaDomain, schemaRoot,
    RelationalTableSchema, DocumentCollectionSchema, schemaRelational, schemaDocument,
    advanceApiRevision, seedTracked, rehashApi, trackedDigest, ApiEndpointSchema, apiEndpoint, apiUp, apiRequest, assertReleased });
});

function numericSchemaFixture(kind) {
  const row = schemaFixture(kind), root = schemaRoot(kind);
  row.record[root][0].numericProbe = null;
  const probe = readFileSync(new URL('../fixtures/db-schema-raw/numeric-source.json', import.meta.url), 'utf8');
  row.payload_text = JSON.stringify(row.record).replace('"numericProbe":null', '"numericProbe":' + probe);
  row.record = JSON.parse(row.payload_text); row.provenance.payload_fingerprint = trackedDigest(row.payload_text);
  Object.assign(db.artifactGenerations.get(row.generation_id), { payload: copy(row.record), payload_text: row.payload_text, payload_fingerprint: row.provenance.payload_fingerprint });
  return row;
}
for (const kind of ['relational_schema','document_schema']) {
  const root = schemaRoot(kind), domain = schemaDomain(kind);
  test(`numeric fidelity ${kind} provider clones retain tokens and cannot mutate the captured source`, async () => {
    const row = numericSchemaFixture(kind), source = row.payload_text;
    const e = engine(async (_base,_instruction,_signal,_context,artifact) => {
      assert.ok(JSON.stringify(artifact).includes('9007199254740993'));
      artifact[root][0].numericProbe.pair[1] = 9007199254740992;
      return schemaOutput(kind,row.record);
    });
    const p = await schemaPreview(e,kind);
    assert.equal(JSON.stringify(p.response.diff[domain].before[root][0].numericProbe.pair), '[9007199254740992,9007199254740993]');
    const r = await apply(e,p); assert.ok(JSON.stringify(r.response).includes('0.123456789012345678901'));
    assert.equal(row.payload_text,source); assertReleased();
  });
  test(`numeric fidelity ${kind} same-Number tampering in saved Preview or private payload fails before publication`, async t => {
    for (const target of ['preview_response','request_payload','missing_capture']) await t.test(target, async () => {
      const row = numericSchemaFixture(kind), e = engine(async () => schemaOutput(kind,row.record)), p = await schemaPreview(e,kind);
      const stored = db.proposals.get(p.response.proposalId), field = target === 'missing_capture' ? 'request_payload' : target;
      const exact = rawSqlJson(stored[field + '_text']);
      if (target === 'missing_capture') delete exact._schemaArtifact;
      else if (target === 'request_payload') exact._schemaArtifact.payload[root][0].numericProbe.pair[1] = JSON.rawJSON('9007199254740992');
      else for (const after of [exact.diff[domain].after[root][0],exact.diff[domain][root].changed[0].after]) after.numericProbe.pair[1] = JSON.rawJSON('9007199254740992');
      stored[field + '_text'] = JSON.stringify(exact);
      if (target === 'missing_capture') stored[field] = JSON.parse(stored[field + '_text']);
      else assert.deepEqual(JSON.parse(stored[field + '_text']),stored[field], 'Rounded driver view cannot detect this mutation');
      const before = schemaState(); await rejects(() => apply(e,p),'proposal_obsolete');
      await rejects(() => schemaPreview(e,kind,stored.preview_key),'proposal_obsolete');
      assert.deepEqual(schemaState(),before); assertReleased();
    });
  });
  test(`numeric fidelity ${kind} missing exact proposal/receipt evidence fails safely without replay or publication`, async t => {
    for (const target of ['request_payload_text','preview_response_text','apply_receipt_text']) await t.test(target, async () => {
      const row = numericSchemaFixture(kind), e = engine(async () => schemaOutput(kind,row.record)), key = randomUUID(), p = await schemaPreview(e,kind,key);
      if (target === 'apply_receipt_text') await apply(e,p);
      db.omitProposalText = target; const before = schemaState(), calls = db.modelCalls;
      await rejects(() => apply(e,p),'proposal_obsolete');
      if (target !== 'apply_receipt_text') await rejects(() => schemaPreview(e,kind,key),'proposal_obsolete');
      assert.deepEqual(schemaState(),before); assert.equal(db.modelCalls,calls); assertReleased();
    });
  });
  test(`numeric fidelity ${kind} projection and receipt same-Number tampering roll back the entire transaction`, async t => {
    for (const stage of ['projection','receipt']) await t.test(stage, async () => {
      const row = numericSchemaFixture(kind), e = engine(async () => schemaOutput(kind,row.record)), p = await schemaPreview(e,kind);
      const before = schemaState(), mutate = text => text.replaceAll('9007199254740993','9007199254740992');
      if (stage === 'projection') db.onSchemaProjection = projection => {
        projection.items_text = mutate(projection.items_text); projection.delta_text = mutate(projection.delta_text);
        projection.items = JSON.parse(projection.items_text); projection.delta = JSON.parse(projection.delta_text);
      };
      else db.onSchemaReceipt = receipt => { receipt.apply_receipt_text = mutate(receipt.apply_receipt_text); receipt.apply_receipt = JSON.parse(receipt.apply_receipt_text); };
      await rejects(() => apply(e,p),'proposal_obsolete'); assert.deepEqual(schemaState(),before); assert.equal(db.proposals.get(p.response.proposalId).state,'ready'); assertReleased();
    });
  });
  test(`numeric fidelity ${kind} tracked reads reject inconsistent source text instead of manufacturing precision`, async t => {
    const row = numericSchemaFixture(kind); row.payload_text = '{}'; row.provenance.payload_fingerprint = trackedDigest('{}');
    const before = schemaState(), get = await historyGet(t), route = kind === 'relational_schema' ? 'relational-schema' : 'document-schema';
    const result = await get(`/${route}?freshness=tracked`); assert.equal(result.status,500); assert.deepEqual(result.body,{error:'internal_error'});
    assert.deepEqual(schemaState(),before); assert.equal(db.modelCalls,0); assertReleased();
  });
}

for (const kind of ['relational_schema', 'document_schema']) {
  test(`R8 ${kind} captures immutable fresh bases and persists exact R7 proposals without artifact/revision writes`, async t => {
    const row = schemaFixture(kind, { revision: 3, version: 1, sourceRevision: 1 }), root = schemaRoot(kind), domain = schemaDomain(kind);
    for (const other of Object.keys(trackedTypes).filter(other => other !== kind)) seedTracked(other);
    const before = schemaState(), output = schemaOutput(kind, row.record);
    const { e } = allowance(t, async (base, instruction, signal, context, artifact) => {
      const saved = [...db.proposals.values()][0], evidence = saved.request_payload._schemaArtifact;
      assert.deepEqual(base, db.maps.get(mapA).data); assert.deepEqual(artifact, { [root]: row.record[root] });
      assert.equal(instruction, schemaRequest(kind).instruction); assert.deepEqual(context, schemaRequest(kind).context);
      assert.ok(signal instanceof AbortSignal); assert.equal(evidence.baseArtifact.artifactType, kind);
      assert.equal(evidence.recordText, row.payload_text); assert.deepEqual(JSON.parse(evidence.canonicalText), base);
      assert.equal(evidence.baseArtifact.sourceRevision, 1); assert.ok(evidence.headToken); assert.equal(saved.actor_id, actor);
      assert.equal(saved.map_id, mapA); assert.equal([...db.daily.attempts.values()][0].state, 'reserved');
      artifact[root].length = 0; base.product.summary = 'Untrusted provider mutation'; return output;
    });
    const key = randomUUID(), result = await schemaPreview(e, kind, key, 3), r = result.response, saved = db.proposals.get(r.proposalId);
    const expected = (kind === 'relational_schema' ? schemaPolicy.relationalSchemaCandidate : schemaPolicy.documentSchemaCandidate)(
      before.maps.get(mapA).data, { [root]: row.record[root] }, output);
    assert.equal(r.status, 'ready'); assert.equal(r.contractVersion, 1); assert.equal(r.baseRevision, 3);
    assert.deepEqual(r.context, schemaRequest(kind).context); assert.deepEqual(r.affectedSections, [domain]);
    assert.deepEqual(r.diff, expected.diff); assert.deepEqual(r.operations, expected.operations); assert.equal(r.summary, expected.summary);
    assert.deepEqual(r.diff[domain].before, { [root]: row.record[root] }); assert.deepEqual(r.diff[domain].after, expected.candidate);
    assert.deepEqual(r.baseArtifact, { artifactType: kind, version: 1, generationId: row.generation_id, sourceRevision: 1 });
    assert.deepEqual(r.artifactImpactsContext, { asOfRevision: 4, semantics: 'proposed_revision_snapshot' });
    assert.ok(r.artifactImpacts.every(impact => impact.action === 'retain'));
    assert.equal(saved.candidate_fingerprint, trackedDigest(JSON.stringify(expected.candidate)));
    assert.deepEqual(saved.preview_response, r); assert.equal(r.expiresAt, '2026-11-10T12:15:00.000Z');
    const { _schemaArtifact, ...normalized } = saved.request_payload; assert.deepEqual(normalized, schemaRequest(kind, 3));
    assert.equal(_schemaArtifact.recordText, row.payload_text); assert.deepEqual(_schemaArtifact.payload, { [root]: row.record[root] });
    assert.equal(JSON.stringify(r).includes('headToken'), false); assert.equal(JSON.stringify(r).includes('recordText'), false);
    assert.deepEqual(schemaState(), before); assert.equal(db.usage.length, 1); assert.equal(db.modelCalls, 1);
    assert.ok(r.warnings.some(warning => warning.code === kind + '_only'));
    if (kind === 'relational_schema') assert.ok(r.warnings.some(warning => /opaque.*unverified/.test(warning.message)));
    assertReleased();
  });

  test(`R8 ${kind} generated-empty additions and explicit removals use canonical identities without synthesis`, async t => {
    const root = schemaRoot(kind), domain = schemaDomain(kind), sql = kind === 'relational_schema';
    schemaFixture(kind, { [root]: [] });
    const value = sql ? { entityId: 'new', tableName: 'new_table', columns: [{ name: 'id', type: 'uuid', nullable: false, primaryKey: true, references: null, enumValues: null }] }
      : { entityId: 'new', collectionName: 'new_collection', fields: [] };
    let setup = allowance(t, async () => ({ operations: [{ op: 'upsert_item', collection: domain + '.' + root, value }] }));
    let result = await schemaPreview(setup.e, kind); assert.deepEqual(result.response.diff[domain][root].added, [value]);
    schemaFixture(kind, { [root]: [value] });
    setup = allowance(t, async () => ({ operations: [{ op: 'remove_item', collection: domain + '.' + root, key: 'new' }] }));
    result = await schemaPreview(setup.e, kind); assert.deepEqual(result.response.diff[domain].after, { [root]: [] });
    assert.deepEqual(result.response.diff[domain][root].removed, [value]); assert.equal(db.maps.get(mapA).current_revision, 1); assertReleased();
  });

  test(`R8 ${kind} missing/stale/unverified/legacy bases fail safely before admission`, async t => {
    for (const [name, mutate, code] of [
      ['missing', () => db.trackedArtifacts.set(kind, []), 'artifact_not_ready'],
      ['no provenance', row => { row.provenance = null; }, 'artifact_not_ready'],
      ['no generation', row => { row.generation_id = null; }, 'artifact_not_ready'],
      ['bad generation', row => { row.generation_id = 'not-a-uuid'; }, 'artifact_not_ready'],
      ['wrong provenance kind', row => { row.provenance.artifact_type = 'other'; }, 'artifact_not_ready'],
      ['payload mismatch', row => { row.record.private = 'payload changed'; row.payload_text = JSON.stringify(row.record); }, 'artifact_stale'],
      ['stale inputs', row => { row.provenance.input_fingerprint = '0'.repeat(64); }, 'artifact_stale'],
      ['future version', row => { row.record.version = 9; rehashApi(row); }, 'invalid_base_artifact'],
      ['invalid legacy', row => { if (kind === 'relational_schema') row.record.tables[0].columns[0].nullable = true;
        else row.record.collections[0].fields.find(field => field.name === '_id').type = 'string'; rehashApi(row); }, 'invalid_base_artifact'],
    ]) await t.test(name, async t => {
      const row = schemaFixture(kind); mutate(row); const { e } = allowance(t, async () => schemaOutput(kind, row.record));
      await rejects(() => schemaPreview(e, kind), code); assert.equal(db.modelCalls, 0); assert.equal(db.proposals.size, 0);
      assert.equal(db.daily.attempts.size, 0); assert.equal(db.usage.length, 0); assertReleased();
    });
  });

  test(`R8 ${kind} invalid candidates/no-ops/providers/timeouts release holds and replay original failures`, async t => {
    for (const name of ['extra', 'mixed', 'canonical', 'unknown ID', 'invalid relationship', 'noop', 'provider', 'timeout', 'lease']) await t.test(name, async t => {
      const row = schemaFixture(kind), root = schemaRoot(kind), late = deferred();
      const output = schemaOutput(kind, row.record), value = output.operations[0].value, sql = kind === 'relational_schema';
      if (name === 'extra') value.unsupported = 'private sentinel';
      if (name === 'mixed') output.operations[0].collection = sql ? 'documentSchema.collections' : 'relationalSchema.tables';
      if (name === 'canonical') output.operations = [{ op: 'set_field', path: 'dataModel.entities', value: [] }];
      if (name === 'unknown ID') value.entityId = 'unbound_new';
      if (name === 'invalid relationship') {
        if (sql) value.columns[1].references = { table: 'missing', column: 'id' };
        else value.fields[1].relation = { kind: 'reference', targetEntityId: 'missing' };
      }
      if (name === 'noop') output.operations[0].value = (sql ? RelationalTableSchema : DocumentCollectionSchema).parse(row.record[root][0]);
      const { e } = allowance(t, async () => {
        if (name === 'provider') throw new Error('private sentinel prompt');
        if (name === 'timeout') return late.promise;
        if (name === 'lease') db.expireAtReady = true;
        return output;
      }, { generationTimeoutMs: name === 'timeout' ? 10 : 120000 });
      const code = name === 'noop' ? 'no_changes' : name === 'provider' ? 'change_generation_failed'
        : ['timeout','lease'].includes(name) ? 'generation_timeout' : 'change_not_valid';
      const before = schemaState(), key = randomUUID(); await rejects(() => schemaPreview(e, kind, key), code);
      await rejects(() => schemaPreview(e, kind, key), code); late.resolve(output);
      assert.equal(db.usage.length, 0); assert.equal(db.modelCalls, 1); assert.equal([...db.daily.attempts.values()][0].state, 'failed');
      assert.deepEqual(schemaState(), before); assertReleased();
    });
  });

  test(`R8 ${kind} canonical/head/source/evidence races reject obsolete proposals under the parent lock`, async t => {
    for (const race of ['revision', 'same slot', 'cross slot', 'content', 'source binding', 'evidence', 'other-mode revision', 'other-mode regeneration']) await t.test(race, async t => {
      const row = schemaFixture(kind, { revision: 2 }), entered = deferred(), release = deferred(), output = schemaOutput(kind, row.record);
      const { e } = allowance(t, async () => { entered.resolve(); await release.promise; return output; });
      const key = randomUUID(), pending = schemaPreview(e, kind, key, 2); await entered.promise; assertReleased();
      if (race === 'revision' || race === 'other-mode revision') advanceApiRevision();
      if (race === 'same slot') seedTracked(kind, { [schemaRoot(kind)]: row.record[schemaRoot(kind)] });
      if (race === 'cross slot') seedTracked(kind, { version: 1, sourceRevision: 1, [schemaRoot(kind)]: row.record[schemaRoot(kind)] });
      if (race === 'content') { row.record[schemaRoot(kind)][0].extension = { changed: true }; rehashApi(row); }
      if (race === 'source binding') row.provenance.source_revision = 1;
      if (race === 'evidence') [...db.proposals.values()][0].request_payload._schemaArtifact.headToken = 'tampered';
      if (race.startsWith('other-mode')) seedTracked(kind === 'relational_schema' ? 'document_schema' : 'relational_schema');
      const before = schemaState(); release.resolve();
      if (race === 'other-mode regeneration') {
        assert.equal((await pending).response.status, 'ready'); assert.equal(db.usage.length, 1);
      } else {
        const code = race.includes('revision') ? 'revision_conflict' : race === 'evidence' ? 'proposal_obsolete' : 'artifact_conflict';
        await rejects(() => pending, code); await rejects(() => schemaPreview(e, kind, key, 2), code);
        assert.equal(db.usage.length, 0); assert.equal([...db.daily.attempts.values()][0].state, 'failed');
      }
      assert.deepEqual(schemaState(), before); assert.equal(db.modelCalls, 1); assertReleased();
    });
  });

  test(`R8 ${kind} immutable same-key replay survives expiry/revision/regeneration and mismatched bodies conflict`, async t => {
    const row = schemaFixture(kind), { e } = allowance(t, async () => schemaOutput(kind, row.record)), key = randomUUID();
    const p = await schemaPreview(e, kind, key), original = copy(db.proposals.get(p.response.proposalId));
    advanceApiRevision(); seedTracked(kind); db.clock = new Date(+db.clock + 3600000);
    const replay = await schemaPreview(e, kind, key); assert.equal(replay.replayed, true); assert.deepEqual(replay.response, p.response);
    assert.deepEqual(db.proposals.get(p.response.proposalId), original); assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 1);
    await rejects(() => preview(e, key, { ...schemaRequest(kind), instruction: 'Different intent' }), 'idempotency_key_reused'); assertReleased();
  });

  test(`R8 ${kind} concurrent replay/allowance and uncertain ready commits preserve durable identity`, async t => {
    const row = schemaFixture(kind), entered = deferred(), release = deferred(); db.usage.push({ actorId: actor, mapId: mapA, created_at: db.clock });
    const { e } = allowance(t, async () => { entered.resolve(); await release.promise; db.uncertainCommit = true; return schemaOutput(kind, row.record); });
    const key = randomUUID(), pending = schemaPreview(e, kind, key); await entered.promise;
    await rejects(() => schemaPreview(e, kind, key), 'preview_in_progress');
    await rejects(() => schemaPreview(e, kind), 'daily_limit_exceeded'); release.resolve(); await assert.rejects(() => pending);
    const saved = copy([...db.proposals.values()].find(p => p.preview_response)?.preview_response); assert.ok(saved);
    const recovered = await schemaPreview(e, kind, key); assert.equal(recovered.replayed, true); assert.deepEqual(recovered.response, saved);
    assert.equal(db.usage.length, 2); assert.equal(db.modelCalls, 1); assertReleased();
  });

  test(`R8 ${kind} factory dispatch uses shared provider and Preview makes no artifact writes`, async t => {
    const row = schemaFixture(kind), before = schemaState(); process.env.MAPPR_DAILY_ADMISSION_ENABLED = 'true';
    t.after(() => { delete process.env.MAPPR_DAILY_ADMISSION_ENABLED; providerHook = undefined; });
    providerHook = async config => {
      assert.equal(config.groqSchemaName, kind + '_change'); assert.match(config.buildPrompt(), /untrusted data/);
      assert.ok(config.buildPrompt().includes('current' + (kind === 'relational_schema' ? 'RelationalSchema' : 'DocumentSchema')));
      assert.equal(config.zodSchema.safeParse(schemaOutput(kind, row.record)).success, true); return schemaOutput(kind, row.record);
    };
    const { createChangeEngine } = await import('../../src/services/changes/engine.ts'), e = createChangeEngine(db);
    const p = await schemaPreview(e, kind), proposal = copy(db.proposals.get(p.response.proposalId));
    assert.equal(proposal.generator_id, kind.replaceAll('_', '-') + '-operations:shared-ai-v1');
    assert.equal(proposal.validation_policy.scope, kind); assert.equal([...db.daily.attempts.values()][0].operation, 'overview_preview');
    assert.deepEqual(db.proposals.get(p.response.proposalId), proposal); assert.deepEqual(schemaState(), before); assert.equal(db.usage.length, 1); assertReleased();
  });

  test(`R8 ${kind} ready/admission rollback retains same-key recovery without partial publication or usage`, async t => {
    for (const failure of ['commit','accounting']) await t.test(failure, async t => {
      const row = schemaFixture(kind), before = schemaState();
      const { e } = allowance(t, async () => {
        if (failure === 'commit') db.failAt = 'commit'; else db.daily.failAt = 'usage';
        return schemaOutput(kind, row.record);
      });
      const key = randomUUID(); await assert.rejects(() => schemaPreview(e, kind, key));
      assert.deepEqual(schemaState(), before); assert.equal(db.usage.length, 0);
      const saved = [...db.proposals.values()][0]; assert.equal(saved.state, 'generating'); assert.equal(saved.preview_response, null);
      assert.equal([...db.daily.attempts.values()][0].state, 'reserved');
      await rejects(() => schemaPreview(e, kind, key), 'preview_in_progress');
      db.clock = new Date(+db.clock + 181000); await rejects(() => schemaPreview(e, kind, key), 'generation_timeout');
      assert.equal([...db.daily.attempts.values()][0].state, 'failed'); assert.equal(db.modelCalls, 1); assert.equal(db.usage.length, 0); assertReleased();
    });
  });

  test(`R8 ${kind} separate intentional previews of an unchanged base have deterministic review content`, async t => {
    const row = schemaFixture(kind), before = schemaState(), { e } = allowance(t, async () => schemaOutput(kind, row.record));
    const first = (await schemaPreview(e, kind)).response, second = (await schemaPreview(e, kind)).response;
    const { proposalId: firstId, ...firstContent } = first, { proposalId: secondId, ...secondContent } = second;
    assert.notEqual(firstId, secondId); assert.deepEqual(firstContent, secondContent); assert.deepEqual(schemaState(), before);
    assert.equal(db.usage.length, 2); assert.equal(db.modelCalls, 2); assertReleased();
  });
}

test('R8 schema scopes remain blocked by unchanged hosted and direct-loopback release gates', () => {
  const keys = ['NODE_ENV','MAPPR_CHANGES_ENABLED','MAPPR_LOCAL_CHANGES_TESTING','MAPPR_DAILY_ADMISSION_ENABLED','MAPPR_REVISION_WRITES_ENABLED','FRONTEND_ORIGIN','PORT'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, { NODE_ENV: 'production', MAPPR_CHANGES_ENABLED: 'true', MAPPR_LOCAL_CHANGES_TESTING: 'true', MAPPR_DAILY_ADMISSION_ENABLED: 'true',
      MAPPR_REVISION_WRITES_ENABLED: 'true', FRONTEND_ORIGIN: 'http://localhost:5173', PORT: '4000' });
    for (const activeView of ['relational_schema','document_schema']) {
      const req = { path: '/maps/' + mapA + '/changes/preview', body: { context: { activeView, selectedTarget: null } },
        socket: { remoteAddress: '127.0.0.1', localAddress: '127.0.0.1', localPort: 4000 }, get: key => key === 'host' ? 'localhost:4000' : undefined };
      assert.throws(() => assertChangesAvailable(req), error => error.code === 'preview_policy_not_configured');
      process.env.NODE_ENV = 'development'; assert.throws(() => assertChangesAvailable(req), error => error.code === 'unsupported_scope'); process.env.NODE_ENV = 'production';
    }
  } finally { for (const [key, value] of Object.entries(old)) if (value === undefined) delete process.env[key]; else process.env[key] = value; }
});

for (const kind of ['relational_schema','document_schema']) test(`R8 ${kind} HTTP contract preserves authorization/error precedence and immutable Preview replay`, async t => {
  const row = schemaFixture(kind), { e } = allowance(t, async () => schemaOutput(kind, row.record));
  const server = createApp({ changesRouter: createChangesRouter({ engine: e, assertAvailable: () => {} }) }).listen(0, '127.0.0.1');
  await once(server, 'listening'); t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
  async function send(body = schemaRequest(kind), options = {}) {
    const who = options.actor ?? actor, text = JSON.stringify(body);
    const headers = { Origin: options.origin ?? process.env.FRONTEND_ORIGIN, 'Content-Type': options.contentType ?? 'application/json',
      'Content-Length': Buffer.byteLength(text), 'Idempotency-Key': options.key ?? randomUUID() };
    if (options.cookie !== false) headers.Cookie = `mappr_anon=${who}.${createHmac('sha256', process.env.COOKIE_SECRET).update(who).digest('hex')}`;
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port: server.address().port,
        path: `/maps/${mapA}/changes/${options.suffix ?? 'preview'}`, method: 'POST', headers }, res => {
        const parts = []; res.on('data', part => parts.push(part)); res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(parts).toString()) }));
      }); req.setTimeout(5000, () => req.destroy(new Error('Fixture HTTP timeout'))); req.on('error', reject); req.end(text);
    });
  }
  db.trackedArtifacts.set(kind, []);
  assert.equal((await send(undefined, { cookie: false })).status, 401);
  assert.equal((await send(undefined, { actor: stranger })).status, 404);
  assert.equal((await send(undefined, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await send(undefined, { key: 'invalid' })).status, 400);
  assert.equal((await send(undefined, { contentType: 'text/plain' })).status, 400);
  assert.equal((await send({ ...schemaRequest(kind), instruction: 'x'.repeat(2001) })).status, 400);
  assert.equal((await send({ ...schemaRequest(kind), instruction: 'x'.repeat(103000) })).status, 413);
  assert.equal((await send({ ...schemaRequest(kind), _schemaArtifact: { forged: true } })).status, 400);
  assert.equal((await send({ ...schemaRequest(kind), context: { activeView: kind, selectedTarget: { kind: 'entity', id: 'USER' } } })).status, 422);
  assert.equal((await send(schemaRequest(kind, 2))).body.error, 'revision_conflict');
  const missing = await send(); assert.equal(missing.status, 409); assert.equal(missing.body.error, 'artifact_not_ready');
  assert.equal(missing.body.message, 'Generate a verified current artifact before requesting a change.');
  assert.equal(missing.body.retry, 'none'); assert.deepEqual(missing.body.details, {}); assert.ok(missing.body.requestId);
  assert.equal(missing.headers['cache-control'], 'no-store'); assert.equal(missing.headers['access-control-allow-credentials'], 'true');
  assert.equal(db.modelCalls, 0); assert.equal(db.daily.attempts.size, 0);
  db.trackedArtifacts.set(kind, [row]);
  for (const [name, mutate, code, retry] of [
    ['stale', source => { source.provenance.input_fingerprint = '0'.repeat(64); }, 'artifact_stale', 'refresh_map'],
    ['legacy', source => { if (kind === 'relational_schema') source.record.tables[0].columns[0].nullable = true;
      else source.record.collections[0].fields.find(field => field.name === '_id').type = 'string'; rehashApi(source); }, 'invalid_base_artifact', 'none'],
  ]) {
    const source = copy(row); mutate(source); db.trackedArtifacts.set(kind, [source]); const denied = await send();
    assert.equal(denied.status, 409, name); assert.equal(denied.body.error, code); assert.equal(denied.body.retry, retry);
    assert.deepEqual(denied.body.details, {}); assert.equal(JSON.stringify(denied.body).includes('audit.logs'), false);
  }
  db.trackedArtifacts.set(kind, [row]);
  db.usage = Array.from({ length: 200 }, () => ({ actorId: stranger, mapId: mapA, created_at: db.clock }));
  const capacity = await send(); assert.equal(capacity.status, 503); assert.equal(capacity.body.error, 'capacity_exceeded');
  assert.equal(capacity.headers['retry-after'], undefined); db.usage = [];
  const before = schemaState(), key = randomUUID(), ready = await send(undefined, { key }); assert.equal(ready.status, 201);
  assert.equal(ready.body.baseArtifact.artifactType, kind); assert.equal(ready.headers['cache-control'], 'no-store');
  const replay = await send(undefined, { key }); assert.equal(replay.status, 201); assert.equal(replay.headers['idempotency-replayed'], 'true');
  assert.deepEqual(replay.body, ready.body); assert.equal(JSON.stringify(ready.body).includes('_schemaArtifact'), false);
  assert.deepEqual(schemaState(), before); assert.equal(db.usage.length, 1); assert.equal(db.modelCalls, 1); assertReleased();
});

// R10 reads the real R9 immutable records through the shared GET route. No
// artifact/proposal lookup is needed to read history, even after regeneration.
const { schemaHistoryEvents } = await import('../../src/services/schemaHistory.ts');
async function historyGet(t) {
  const server = createApp().listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
  return async (suffix, mapId = mapA) => new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port: server.address().port, path: `/maps/${mapId}${suffix}` }, res => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('error', reject);
      res.on('end', () => { const text = Buffer.concat(chunks).toString(); resolve({ status: res.statusCode, text, body: JSON.parse(text) }); });
    }); req.setTimeout(5000, () => req.destroy(new Error('Fixture HTTP timeout'))); req.on('error', reject);
  });
}
const publicSchemaEvent = (row, kind) => {
  const { revision, proposalId, baseArtifact, diff } = row.change_metadata[schemaDomain(kind) + 'Event'];
  return copy({ revision, proposalId, baseArtifact, diff });
};

for (const kind of ['relational_schema','document_schema']) {
  const root = schemaRoot(kind), domain = schemaDomain(kind), array = domain + 'Events';
  test(`R10 ${kind} adjacent history exposes exact recorded nested deltas without changing canonical diff or state`, async t => {
    const source = schemaFixture(kind, { revision: 2, version: 1, sourceRevision: 1 });
    const { e } = allowance(t, async () => schemaOutput(kind, source.record)), p = await schemaPreview(e, kind, randomUUID(), 2);
    const receipt = (await apply(e, p, approval(2))).response, row = db.history.at(-1), event = publicSchemaEvent(row, kind);
    const before = schemaState(), proposals = copy(db.proposals), usage = copy(db.usage), calls = db.modelCalls;
    const get = await historyGet(t), response = await get('/diff?from=2&to=3'); assert.equal(response.status, 200);
    assert.deepEqual(response.body[array], [event]); assert.deepEqual(response.body.diff, receipt.diff);
    assert.deepEqual(response.body.diff[domain], p.response.diff[domain]); assert.equal(response.body.diff.hasChanges, true);
    assert.deepEqual(Object.keys(response.body[array][0]).sort(), ['baseArtifact','diff','proposalId','revision']);
    assert.equal(response.body[array][0].baseArtifact.sourceRevision, 1);
    for (const key of ['apiContractEvents', domain === 'relationalSchema' ? 'documentSchemaEvents' : 'relationalSchemaEvents']) assert.equal(key in response.body, false);
    const versions = await get('/versions'); assert.equal(versions.status, 200);
    assert.deepEqual(versions.body.map(row => row.version), [3,2,1]);
    assert.deepEqual(Object.keys(versions.body[0]).sort(), ['createdAt','summary','version']);
    assert.deepEqual(schemaState(), before); assert.deepEqual(db.proposals, proposals); assert.deepEqual(db.usage, usage); assert.equal(db.modelCalls, calls);
    // Shared-link reads remain public. Published/parent generation bindings stay
    // private but are checked against the recorded base, not current heads.
    assert.equal(response.text.includes('publication'), false); assert.equal(response.text.includes('actorId'), false);
    assert.equal(row.change_metadata[domain + 'Event'].publication.generationId, receipt[domain].generationId); assertReleased();
  });

  test(`R10 ${kind} histories retain original snapshots across regeneration and later canonical reference removal`, async t => {
    const source = schemaFixture(kind), e = engine(async () => schemaOutput(kind, source.record));
    const p = await schemaPreview(e, kind); await apply(e, p);
    const original = publicSchemaEvent(db.history.at(-1), kind), get = await historyGet(t);
    const generated = copy(source.record[root]);
    if (kind === 'relational_schema') generated[0].columns[1].enumValues.push('regenerated');
    else generated[0].collectionName = 'regenerated_audit';
    const replacement = seedTracked(kind, { [root]: generated, version: 2 });
    const e2 = engine(async () => schemaOutput(kind, replacement.record)), p2 = await schemaPreview(e2, kind, randomUUID(), 2);
    await apply(e2, p2, approval(2));
    const second = publicSchemaEvent(db.history.at(-1), kind); assert.deepEqual(second.diff.before[root], generated);
    seedTracked(kind, { [root]: [], version: 3 }); advanceApiRevision(); db.maps.get(mapA).data.dataModel.entities = [];
    db.history.at(-1).data = copy(db.maps.get(mapA).data);
    const current = schemaState(), response = await get('/diff?from=1&to=4'); assert.equal(response.status, 200);
    assert.deepEqual(response.body[array], [original, second]); assert.equal(domain in response.body.diff, false);
    assert.equal(response.body.diff.hasChanges, true); assert.deepEqual(schemaState(), current);
    const adjacent = await get('/diff?from=2&to=3'); assert.deepEqual(adjacent.body.diff[domain], second.diff);
    const noEvents = await get('/diff?from=3&to=4'); assert.equal(array in noEvents.body, false);
    assert.equal((await get('/diff?from=1&to=2')).body[array][0].baseArtifact.generationId, source.generation_id); assertReleased();
  });

  test(`R10 ${kind} interval filtering and deterministic ordering retain complete events and reject corruption`, async t => {
    const source = schemaFixture(kind), e = engine(async () => schemaOutput(kind, source.record));
    await apply(e, await schemaPreview(e, kind)); const original = copy(db.history.at(-1));
    assert.deepEqual(schemaHistoryEvents(mapA, 1, 2, [original])[array], [publicSchemaEvent(original, kind)]);
    for (const [from,to] of [[2,3],[2,2],[3,1],[1,1]]) assert.deepEqual(schemaHistoryEvents(mapA, from, to, [original])[array], []);
    const mutations = [
      ['foreign map', row => row.map_id = mapB],
      ['wrong revision', row => row.change_metadata[domain + 'Event'].revision++],
      ['wrong base revision', row => row.change_metadata.baseRevision++],
      ['wrong proposal', row => row.proposal_id = randomUUID()],
      ['missing proposal', row => delete row.change_metadata[domain + 'Event'].proposalId],
      ['null event', row => row.change_metadata[domain + 'Event'] = null],
      ['missing event with schema audit', row => delete row.change_metadata[domain + 'Event']],
      ['array event', row => row.change_metadata[domain + 'Event'] = []],
      ['wrong artifact kind', row => row.change_metadata[domain + 'Event'].baseArtifact.artifactType = 'api_contract'],
      ['invalid base generation', row => row.change_metadata[domain + 'Event'].baseArtifact.generationId = 'invalid'],
      ['future base slot', row => row.change_metadata[domain + 'Event'].baseArtifact.version = 2],
      ['future source revision', row => row.change_metadata[domain + 'Event'].baseArtifact.sourceRevision = 2],
      ['missing publication', row => delete row.change_metadata[domain + 'Event'].publication],
      ['bad parent', row => row.change_metadata[domain + 'Event'].publication.parentGenerationId = randomUUID()],
      ['reused generation', row => { const v = row.change_metadata[domain + 'Event']; v.publication.generationId = v.baseArtifact.generationId; }],
      ['wrong publication source', row => row.change_metadata[domain + 'Event'].publication.sourceRevision = 1],
      ['bad snapshot', row => row.data = {}],
      ['missing operations', row => delete row.change_metadata.operations],
      ['wrong operations', row => row.change_metadata.operations = [{ op: 'set_field', path: 'product.summary', value: 'forged' }]],
      ['missing nested delta', row => delete row.change_metadata[domain + 'Event'].diff[root].changed[0][kind === 'relational_schema' ? 'columns' : 'fields']],
      ['inconsistent after', row => row.change_metadata[domain + 'Event'].diff.after[root] = []],
      ['forged audit diff', row => row.change_metadata.diff.hasChanges = false],
      ['mixed artifact event', row => row.change_metadata.apiContractEvent = {}],
      ['private event extra', row => row.change_metadata[domain + 'Event'].privateEvidence = 'never expose'],
      ['private base extra', row => row.change_metadata[domain + 'Event'].baseArtifact.privateEvidence = 'never expose'],
    ];
    for (const [name, mutate] of mutations) await t.test(name, () => {
      const row = copy(original); mutate(row); assert.throws(() => schemaHistoryEvents(mapA, 1, 2, [row]), /Stored artifact edit history is invalid/);
    });
    assert.throws(() => schemaHistoryEvents(mapA, 1, 2, [original, original]));
    const duplicatedProposal = copy(original); duplicatedProposal.version = 3;
    assert.throws(() => schemaHistoryEvents(mapA, 1, 3, [original, duplicatedProposal]));
    // Missing optional metadata is legacy, not an inferred event; no newer
    // generated artifact can turn this into an historical edit.
    for (const metadata of [undefined,null,{}, { kind: 'proposal' }]) {
      const row = { ...original, change_metadata: metadata }; assert.deepEqual(schemaHistoryEvents(mapA, 1, 2, [row])[array], []);
    }
    assert.deepEqual(original, db.history.at(-1)); assertReleased();
  });

  test(`R10 ${kind} preserves exact numeric JSONB extension tokens in HTTP snapshots`, async t => {
    const source = schemaFixture(kind), child = kind === 'relational_schema' ? 'columns' : 'fields';
    source.record[root][0][child][1].precise = 17;
    const digits = '9007199254740993123456789'; source.payload_text = JSON.stringify(source.record).replaceAll('"precise":17', '"precise":' + digits);
    source.record = JSON.parse(source.payload_text); source.provenance.payload_fingerprint = trackedDigest(source.payload_text);
    Object.assign(db.artifactGenerations.get(source.generation_id), { payload_text: source.payload_text, payload: copy(source.record), payload_fingerprint: source.provenance.payload_fingerprint });
    const e = engine(async () => schemaOutput(kind, source.record)); await apply(e, await schemaPreview(e, kind));
    const get = await historyGet(t), response = await get('/diff?from=1&to=2'); assert.equal(response.status, 200);
    assert.ok(response.text.includes('"precise":' + digits));
    const recorded = db.history.at(-1).change_metadata_text;
    assert.deepEqual(rawSqlJson(response.text)[array][0].diff, rawSqlJson(recorded)[domain + 'Event'].diff);
    // Change only after tokens, consistently in event/audit/nested copies, to a
    // distinct number with the SAME rounded JavaScript representation.
    const corrupt = copy(db.history.at(-1)), exact = rawSqlJson(recorded), different = '9007199254740993123456790';
    assert.equal(Number(digits), Number(different));
    for (const delta of [exact[domain + 'Event'].diff, exact.diff[domain]]) {
      delta.after[root][0][child][1].precise = JSON.rawJSON(different);
      delta[root].changed[0].after[child][1].precise = JSON.rawJSON(different);
      delta[root].changed[0][child].changed[0].after.precise = JSON.rawJSON(different);
    }
    corrupt.change_metadata_text = JSON.stringify(exact); corrupt.change_metadata = JSON.parse(corrupt.change_metadata_text);
    assert.throws(() => schemaHistoryEvents(mapA, 1, 2, [corrupt])); assertReleased();
  });

  test(`R10 ${kind} generated-empty additions and removals remain recorded events even when wide endpoints are both empty`, async t => {
    schemaFixture(kind, { [root]: [] });
    const value = (kind === 'relational_schema' ? RelationalTableSchema : DocumentCollectionSchema)
      .parse(kind === 'relational_schema' ? schemaRelational.tables[0] : schemaDocument.specialCollection);
    let output = { operations: [{ op: 'upsert_item', collection: domain + '.' + root, value }] };
    const e = engine(async () => copy(output)); await apply(e, await schemaPreview(e, kind));
    output = { operations: [{ op: 'remove_item', collection: domain + '.' + root, key: value.entityId }] };
    await apply(e, await schemaPreview(e, kind, randomUUID(), 2), approval(2));
    const get = await historyGet(t), wide = await get('/diff?from=1&to=3'); assert.equal(wide.status, 200);
    assert.equal(wide.body.diff.hasChanges, true); assert.equal(domain in wide.body.diff, false);
    assert.deepEqual(wide.body[array].map(event => event.revision), [2,3]);
    const [addition,removal] = wide.body[array];
    assert.deepEqual(addition.diff.before, { [root]: [] }); assert.deepEqual(addition.diff[root].added, [value]);
    assert.deepEqual(removal.diff.after, { [root]: [] }); assert.deepEqual(removal.diff[root].removed, [value]);
    assert.deepEqual((await get('/diff?from=2&to=3')).body.diff[domain], removal.diff); assertReleased();
  });
}

test('R10 mixed canonical/API/relational/document history is ordered in (from,to], with no fabricated net artifact diff', async t => {
  let source = schemaFixture('relational_schema'), e = engine(async () => schemaOutput('relational_schema', source.record));
  const first = (await apply(e, await schemaPreview(e, 'relational_schema'))).response;
  source = seedTracked('document_schema', { collections: [copy(schemaDocument.specialCollection), ...copy(schemaDocument.generatedCollections)] });
  e = engine(async () => schemaOutput('document_schema', source.record)); await apply(e, await schemaPreview(e, 'document_schema', randomUUID(), 2), approval(2));
  const endpoint = { ...ApiEndpointSchema.parse(apiEndpoint()), featureIds: [], entityIds: [] };
  seedTracked('api_contract', { endpoints: [endpoint] }); e = engine(async () => ({ operations: [apiUp({ ...endpoint, summary: 'Reviewed API edit' })] }));
  await apply(e, await apiPreview(e, randomUUID(), apiRequest(3)), approval(3));
  e = engine(async () => ({ summary: 'Later canonical summary' })); await apply(e, await preview(e, randomUUID(), request(4)), approval(4));
  const published = db.trackedArtifacts.get('relational_schema').find(row => row.record.version === 2);
  const value = RelationalTableSchema.parse(published.record.tables[0]); value.columns[1].enumValues.push('second review');
  e = engine(async () => ({ operations: [{ op: 'upsert_item', collection: 'relationalSchema.tables', value }] }));
  await apply(e, await schemaPreview(e, 'relational_schema', randomUUID(), 5), approval(5)); advanceApiRevision();
  const before = schemaState(), proposals = copy(db.proposals), calls = db.modelCalls, usage = copy(db.usage), get = await historyGet(t);
  const response = await get('/diff?from=1&to=7'); assert.equal(response.status, 200);
  const { relationalSchemaEvents: sql, documentSchemaEvents: mongo, apiContractEvents: api, diff } = response.body;
  assert.deepEqual(sql.map(event => event.revision), [2,6]); assert.deepEqual(mongo.map(event => event.revision), [3]); assert.deepEqual(api.map(event => event.revision), [4]);
  assert.deepEqual([...sql,...mongo,...api].sort((a,b) => a.revision-b.revision).map(event => event.revision), [2,3,4,6]);
  assert.deepEqual(sql[0].diff, first.diff.relationalSchema); assert.equal(diff.hasChanges, true); assert.equal(diff.product.summary.length, 1);
  for (const domain of ['apiContract','relationalSchema','documentSchema']) assert.equal(domain in diff, false);
  const bounded = (await get('/diff?from=2&to=6')).body;
  assert.deepEqual(bounded.relationalSchemaEvents.map(event => event.revision), [6]); assert.deepEqual(bounded.documentSchemaEvents.map(event => event.revision), [3]);
  assert.deepEqual(bounded.apiContractEvents.map(event => event.revision), [4]);
  const empty = (await get('/diff?from=6&to=7')).body; assert.equal(empty.diff.hasChanges, false);
  for (const array of ['relationalSchemaEvents','documentSchemaEvents','apiContractEvents']) assert.equal(array in empty, false);
  const legacy = (await get('/diff?from=1&to=1', mapB)); assert.equal(legacy.status, 400);
  const inMemory = schemaHistoryEvents(mapA, 1, 7, [...db.history].reverse()); assert.deepEqual(inMemory.relationalSchemaEvents.map(event => event.revision), [2,6]);
  assert.deepEqual(schemaState(), before); assert.deepEqual(db.proposals, proposals); assert.deepEqual(db.usage, usage); assert.equal(db.modelCalls, calls); assertReleased();
});

test('R10 diff query validation, missing versions, corrupt intermediate events and legacy reads preserve sanitized envelopes', async t => {
  const source = schemaFixture('document_schema'), e = engine(async () => schemaOutput('document_schema', source.record));
  await apply(e, await schemaPreview(e, 'document_schema')); advanceApiRevision(); const get = await historyGet(t);
  for (const query of ['from=1&to=1','from=0&to=2','from=1.5&to=2','from=x&to=2','from=1']) assert.equal((await get('/diff?' + query)).status, 400);
  assert.equal((await get('/diff?from=1&to=99')).status, 404); assert.equal((await get('/diff?from=1&to=3', mapB)).status, 404);
  const row = db.history.find(row => row.map_id === mapA && row.version === 2), original = copy(row);
  row.change_metadata.documentSchemaEvent = null;
  const bad = await get('/diff?from=1&to=3'); assert.equal(bad.status, 500); assert.deepEqual(bad.body, { error: 'internal_error' });
  delete row.change_metadata.documentSchemaEvent;
  const missingEvent = await get('/diff?from=1&to=3'); assert.equal(missingEvent.status, 500); assert.deepEqual(missingEvent.body, { error: 'internal_error' });
  Object.assign(row, original); assert.equal((await get('/diff?from=1&to=3')).status, 200);
  const reverse = (await get('/diff?from=3&to=1')).body;
  assert.equal(reverse.documentSchemaEvents, undefined); assert.equal(reverse.diff.documentSchema, undefined);
  // Retain S4K's existing reverse-canonical behavior; frontend normalizes bounds.
  const legacy = copy(db.history.find(row => row.map_id === mapB)); legacy.version = 2; db.history.push(legacy);
  const plain = (await get('/diff?from=1&to=2', mapB)).body;
  assert.equal(plain.diff.hasChanges, false); assert.deepEqual(Object.keys(plain).sort(), ['diff','from','mapId','to']); assertReleased();
});

// R9 schema commit uses the existing map-lock, transaction, usage and S5 fixtures.
for (const kind of ['relational_schema','document_schema']) {
  const root = schemaRoot(kind), domain = schemaDomain(kind), other = kind === 'relational_schema' ? 'document_schema' : 'relational_schema';
  test(`R9 ${kind} Apply commits exactly the reviewed artifact, R+1 history, lineage and immutable receipt`, async t => {
    const source = schemaFixture(kind, { revision: 2, version: 1, sourceRevision: 1 });
    for (const artifact of Object.keys(trackedTypes).filter(artifact => artifact !== kind)) seedTracked(artifact);
    const before = schemaState(), { e } = allowance(t, async () => schemaOutput(kind, source.record));
    const p = await schemaPreview(e, kind, randomUUID(), 2), receipt = (await apply(e, p, approval(2))).response;
    assert.equal(receipt.status, 'applied'); assert.equal(receipt.contractVersion, 1); assert.equal(receipt.previousRevision, 2);
    assert.equal(receipt.revision, 3); assert.equal(receipt.version, 3); assert.deepEqual(receipt.data, before.maps.get(mapA).data);
    assert.deepEqual(receipt.diff, p.response.diff); assert.deepEqual(receipt.baseArtifact, p.response.baseArtifact);
    assert.deepEqual(receipt.affectedSections, [domain]); assert.deepEqual(receipt.warnings, p.response.warnings);
    assert.deepEqual(receipt[domain][root], p.response.diff[domain].after[root]); assert.equal(receipt[domain].version, 3);
    assert.equal(receipt[domain].sourceRevision, 3); assert.equal(receipt[domain].currentRevision, 3);
    assert.deepEqual(receipt[domain].freshness, { status: 'fresh', reason: 'inputs_unchanged' });
    assert.equal(receipt[domain].isCurrent, true); assert.equal(receipt[domain].inspectionOnly, false); assert.equal(receipt[domain].readMode, 'tracked');
    assert.equal(receipt[domain].createdAt, source.record.created_at); assert.notEqual(receipt[domain].generationId, source.generation_id);
    assert.equal(receipt[domain].sourceFingerprint, source.provenance.input_fingerprint); assert.equal(receipt[domain].generatorVersion, source.provenance.generator_version);
    assert.equal(receipt[schemaDomain(other)], undefined); assert.equal(receipt.apiContract, undefined);
    assert.deepEqual(receipt.artifactFreshnessContext, { asOfRevision: 3, semantics: 'transaction_snapshot' });
    assert.ok(Object.values(receipt.artifactFreshness).every(state => state.status === 'fresh'));
    const generation = db.artifactGenerations.get(receipt[domain].generationId), published = db.trackedArtifacts.get(kind).find(row => row.record.version === 3);
    assert.equal(generation.origin, 'review_edit'); assert.equal(generation.parent_id, source.generation_id);
    assert.equal(generation.source_revision, 3); assert.equal(generation.artifact_type, kind); assert.equal(generation.storage_key, '3');
    assert.equal(generation.payload_fingerprint, trackedDigest(published.payload_text)); assert.deepEqual(generation.payload, published.record);
    const version = db.history.find(row => row.map_id === mapA && row.version === 3), event = version.change_metadata[domain + 'Event'];
    assert.deepEqual(version.data, before.maps.get(mapA).data); assert.equal(version.proposal_id, p.response.proposalId);
    assert.deepEqual(event.diff, p.response.diff[domain]); assert.deepEqual(event.baseArtifact, p.response.baseArtifact);
    assert.deepEqual(event.publication, { generationId: receipt[domain].generationId, parentGenerationId: source.generation_id, version: 3, sourceRevision: 3 });
    assert.deepEqual(db.proposals.get(p.response.proposalId).apply_receipt, receipt);
    assert.equal(db.artifactGenerations.size, before.generations.size + 1); assert.deepEqual(db.artifactGenerations.get(source.generation_id), before.generations.get(source.generation_id));
    for (const artifact of Object.keys(trackedTypes).filter(artifact => artifact !== kind)) assert.deepEqual(db.trackedArtifacts.get(artifact), before.artifacts.get(artifact));
    const { current_revision, updated_at, ...map } = db.maps.get(mapA), { current_revision: oldRevision, updated_at: oldTime, ...oldMap } = before.maps.get(mapA);
    assert.equal(current_revision, 3); assert.deepEqual(map, oldMap); assert.notDeepEqual(updated_at, oldTime);
    assert.equal(db.usage.length, 1); assert.equal(db.modelCalls, 1); assertReleased();
  });

  test(`R9 ${kind} SQL projection preserves exact numeric/raw extensions in artifact, nested deltas, audit and receipt`, async t => {
    const source = schemaFixture(kind), child = kind === 'relational_schema' ? 'columns' : 'fields';
    source.record[root][0].precise = 17; source.record[root][0][child][1].precise = 17;
    const digits = '9007199254740993123456789';
    source.payload_text = JSON.stringify(source.record).replaceAll('"precise":17', '"precise":' + digits); source.record = JSON.parse(source.payload_text);
    source.provenance.payload_fingerprint = trackedDigest(source.payload_text);
    const oldGeneration = db.artifactGenerations.get(source.generation_id); oldGeneration.payload_text = source.payload_text; oldGeneration.payload = copy(source.record); oldGeneration.payload_fingerprint = source.provenance.payload_fingerprint;
    const { e } = allowance(t, async () => schemaOutput(kind, source.record)), p = await schemaPreview(e, kind), r = (await apply(e, p)).response;
    assert.deepEqual(r[domain][root], p.response.diff[domain].after[root]);
    const row = db.trackedArtifacts.get(kind).find(row => row.record.version === 2), proposal = db.proposals.get(p.response.proposalId);
    for (const text of [row.payload_text, db.history.at(-1).change_metadata_text, proposal.apply_receipt_text]) assert.ok(text.includes('"precise":' + digits));
    assert.equal(JSON.stringify(r.diff[domain][root].changed[0][child].changed[0].after.precise), digits);
    const { schemaProjectionSql } = await import('../../src/services/changes/dbSchemaCommit.ts');
    const sql = schemaProjectionSql(kind); assert.match(sql, /WITH ORDINALITY/); assert.match(sql, /LEFT JOIN LATERAL/);
    assert.ok(sql.includes(`(old_child.item->'${kind === 'relational_schema' ? 'references' : 'relation'}') || (wanted_child.item->`));
    assert.equal(sql.includes('jsonb_set(data'), false); assertReleased();
  });

  test(`R9 ${kind} malformed or tampered saved evidence/candidate/diff fails before any publication`, async t => {
    const child = kind === 'relational_schema' ? 'columns' : 'fields';
    for (const [name, mutate] of [
      ['missing evidence', p => { delete p.request_payload._schemaArtifact; }],
      ['private text', p => { p.request_payload._schemaArtifact.recordText = '{}'; }],
      ['private payload', p => { p.request_payload._schemaArtifact.payload = { [root]: [] }; }],
      ['head token', p => { p.request_payload._schemaArtifact.headToken = 'changed'; }],
      ['generation', p => { p.request_payload._schemaArtifact.baseArtifact.generationId = randomUUID(); }],
      ['kind', p => { p.request_payload._schemaArtifact.baseArtifact.artifactType = other; }],
      ['request digest', p => { p.request_digest = '0'.repeat(64); }],
      ['candidate digest', p => { p.candidate_fingerprint = '0'.repeat(64); }],
      ['operation extension', p => { p.preview_response.operations[0].value.unsupported = true; }],
      ['unknown ID', p => { p.preview_response.operations[0].value.entityId = 'not-canonical'; }],
      ['after payload', p => { p.preview_response.diff[domain].after[root] = []; }],
      ['nested diff', p => { p.preview_response.diff[domain][root].changed[0][child].changed = []; }],
      ['summary', p => { p.preview_response.summary = 'forged'; }],
      ['sections', p => { p.preview_response.affectedSections = ['dataModel']; }],
      ['warnings', p => { p.preview_response.warnings = []; }],
      ['impact context', p => { p.preview_response.artifactImpactsContext.asOfRevision = 1; }],
      ['creation timestamp', p => { p.preview_response.createdAt = 'forged'; }],
      ['policy', p => { p.validation_policy = {}; }],
    ]) await t.test(name, async t => {
      const source = schemaFixture(kind), { e } = allowance(t, async () => schemaOutput(kind, source.record)), p = await schemaPreview(e, kind);
      mutate(db.proposals.get(p.response.proposalId)); const before = schemaState();
      await rejects(() => apply(e, p), 'proposal_obsolete'); assert.deepEqual(schemaState(), before);
      assert.equal(db.proposals.get(p.response.proposalId).state, 'ready'); assert.equal(db.usage.length, 1); assertReleased();
    });
  });

  test(`R9 ${kind} revision/head/cross-slot/stale conflicts fail safely and preserve competing state`, async t => {
    for (const race of ['revision','same slot','cross slot','content','stale','other-mode revision','other-mode generation']) await t.test(race, async t => {
      const source = schemaFixture(kind, { revision: 2 }), { e } = allowance(t, async () => schemaOutput(kind, source.record));
      const p = await schemaPreview(e, kind, randomUUID(), 2);
      if (race.includes('revision')) advanceApiRevision();
      if (race === 'same slot') seedTracked(kind, { [root]: source.record[root] });
      if (race === 'cross slot') seedTracked(kind, { version: 1, sourceRevision: 1, [root]: source.record[root] });
      if (race === 'content') { source.record[root][0].newExtension = true; rehashApi(source); }
      if (race === 'stale') source.provenance.input_fingerprint = '0'.repeat(64);
      if (race.startsWith('other-mode')) seedTracked(other);
      const before = schemaState();
      if (race === 'other-mode generation') { assert.equal((await apply(e, p, approval(2))).response.revision, 3); assert.deepEqual(db.trackedArtifacts.get(other), before.artifacts.get(other)); }
      else {
        const code = race.includes('revision') ? 'revision_conflict' : race === 'stale' ? 'artifact_stale' : 'artifact_conflict';
        await rejects(() => apply(e, p, approval(2)), code); await rejects(() => apply(e, p, approval(2)), code); assert.deepEqual(schemaState(), before);
        assert.equal(db.proposals.get(p.response.proposalId).state, 'conflicted');
      }
      assert.equal(db.usage.length, 1); assert.equal(db.modelCalls, 1); assertReleased();
    });
  });

  test(`R9 ${kind} every failed commit boundary and occupied destination rolls back all writes`, async t => {
    for (const stage of ['schema-project','schema-update','schema-snapshot','schema-insert','schema-provenance','schema-attach','schema-applied','commit','occupied']) await t.test(stage, async t => {
      const source = schemaFixture(kind), { e } = allowance(t, async () => schemaOutput(kind, source.record)), p = await schemaPreview(e, kind);
      if (stage === 'occupied') { const row = seedTracked(kind, { version: 2 }); row.provenance.input_fingerprint = '0'.repeat(64); }
      else db.failAt = stage;
      const before = schemaState(), proposal = copy(db.proposals.get(p.response.proposalId));
      await assert.rejects(() => apply(e, p)); assert.deepEqual(schemaState(), before); assert.deepEqual(db.proposals.get(p.response.proposalId), proposal);
      assert.equal(db.usage.length, 1); assertReleased();
    });
  });

  test(`R9 ${kind} duplicate concurrent Apply commits once, and Apply/Reject serialize to one durable outcome`, async t => {
    for (const action of ['apply','reject','other proposal']) await t.test(action, async t => {
      const source = schemaFixture(kind), { e } = allowance(t, async () => schemaOutput(kind, source.record)), p = await schemaPreview(e, kind);
      const q = action === 'other proposal' ? await schemaPreview(e, kind) : p;
      const entered = deferred(), release = deferred(), waiting = deferred();
      db.onSchemaUpdate = async () => { entered.resolve(); await release.promise; }; db.onWait = () => waiting.resolve();
      const first = apply(e, p); await entered.promise;
      const second = action === 'reject' ? e.reject(mapA, actor, p.response.proposalId, { rejected: true, expectedBaseRevision: 1 }) : apply(e, q);
      const outcome = second.then(result => ({ result }), error => ({ error })); await waiting.promise; release.resolve();
      const result = await first, competing = await outcome;
      if (action === 'apply') { assert.equal(competing.result.replayed, true); assert.deepEqual(competing.result.response, result.response); }
      else assert.equal(competing.error.code, action === 'reject' ? 'proposal_not_ready' : 'revision_conflict');
      assert.equal(db.maps.get(mapA).current_revision, 2); assert.equal(db.trackedArtifacts.get(kind).length, 2);
      assert.equal(db.history.filter(row => row.map_id === mapA).length, 2); assert.equal(db.usage.length, action === 'other proposal' ? 2 : 1); assertReleased();
    });
  });

  test(`R9 ${kind} uncertain commit and later expiry/revision/regeneration replay the ORIGINAL receipt without writes`, async t => {
    const source = schemaFixture(kind), { e } = allowance(t, async () => schemaOutput(kind, source.record)), p = await schemaPreview(e, kind);
    db.uncertainCommit = true; await assert.rejects(() => apply(e, p)); const original = copy(db.proposals.get(p.response.proposalId).apply_receipt); assert.ok(original);
    advanceApiRevision(); seedTracked(kind); seedTracked(other); db.clock = new Date(+db.clock + 3600000);
    const before = schemaState(), queries = db.queries.length, replay = await apply(e, p);
    assert.equal(replay.replayed, true); assert.deepEqual(replay.response, original); assert.deepEqual(schemaState(), before);
    assert.equal(db.queries.slice(queries).some(sql => sql.includes('artifacts:') || sql.includes('snapshot')), false);
    await rejects(() => apply(e, p, approval(2)), 'proposal_mismatch');
    await rejects(() => apply(e, p, approval(), mapA, stranger), 'not_found');
    assert.equal(db.usage.length, 1); assert.equal(db.modelCalls, 1); assertReleased();
  });

  test(`R9 ${kind} Reject preserves original-base receipt after later revisions and never changes artifacts or usage`, async t => {
    const source = schemaFixture(kind), { e } = allowance(t, async () => schemaOutput(kind, source.record)), p = await schemaPreview(e, kind);
    advanceApiRevision(); const before = schemaState();
    await rejects(() => e.reject(mapA, actor, p.response.proposalId, { rejected: true, expectedBaseRevision: 2 }), 'proposal_mismatch');
    const rejected = await e.reject(mapA, actor, p.response.proposalId, { rejected: true, expectedBaseRevision: 1 });
    db.clock = new Date(+db.clock + 3600000); const replay = await e.reject(mapA, actor, p.response.proposalId, { rejected: true, expectedBaseRevision: 1 });
    assert.deepEqual(replay.response, rejected.response); assert.equal(replay.replayed, true); assert.equal(rejected.response.status, 'rejected');
    assert.equal(rejected.response.baseRevision, 1); await rejects(() => apply(e, p), 'proposal_rejected');
    assert.deepEqual(schemaState(), before); assert.equal(db.usage.length, 1); assert.equal(db.modelCalls, 1); assertReleased();
  });

  test(`R9 ${kind} Reject winning the parent lock prevents a waiting Apply and preserves its original receipt`, async t => {
    const source = schemaFixture(kind), { e } = allowance(t, async () => schemaOutput(kind, source.record)), p = await schemaPreview(e, kind), before = schemaState();
    const query = db.query.bind(db), entered = deferred(), release = deferred(), waiting = deferred();
    db.query = async (...args) => { if (args[0].startsWith('/* changes:reject */')) { entered.resolve(); await release.promise; } return query(...args); };
    db.onWait = () => waiting.resolve();
    const first = e.reject(mapA, actor, p.response.proposalId, { rejected: true, expectedBaseRevision: 1 }); await entered.promise;
    const second = apply(e, p).then(result => ({ result }), error => ({ error })); await waiting.promise; release.resolve();
    const rejection = await first, outcome = await second; assert.equal(outcome.error.code, 'proposal_rejected');
    const replay = await e.reject(mapA, actor, p.response.proposalId, { rejected: true, expectedBaseRevision: 1 });
    assert.deepEqual(replay.response, rejection.response); assert.equal(replay.replayed, true);
    assert.deepEqual(schemaState(), before); assert.equal(db.usage.length, 1); assertReleased();
  });

  test(`R9 ${kind} expired approval fails without publishing and generation captured before Apply hits the real R6 guard`, async t => {
    let source = schemaFixture(kind), setup = allowance(t, async () => schemaOutput(kind, source.record)), p = await schemaPreview(setup.e, kind);
    let before = schemaState(); db.clock = new Date(+db.clock + 900000); await rejects(() => apply(setup.e, p), 'proposal_expired');
    assert.deepEqual(schemaState(), before); assert.equal(db.proposals.get(p.response.proposalId).state, 'expired'); assert.equal(db.usage.length, 1);
    source = schemaFixture(kind); setup = allowance(t, async () => schemaOutput(kind, source.record)); p = await schemaPreview(setup.e, kind);
    const { captureArtifactSource, publishArtifact } = await import('../../src/services/artifacts/provenance.ts');
    const pending = await captureArtifactSource(mapA, actor, kind); await apply(setup.e, p); before = schemaState();
    let writerCalled = false;
    await assert.rejects(() => publishArtifact(pending, actor, async () => { writerCalled = true; throw new Error('No obsolete generation may reach its writer'); }),
      error => error.code === 'artifact_source_changed');
    assert.equal(writerCalled, false); assert.deepEqual(schemaState(), before); assert.equal(db.usage.length, 1); assertReleased();
  });

  test(`R9 ${kind} JSONB object-key ordering is harmless and relationship retargeting preserves only matching metadata`, async t => {
    const source = schemaFixture(kind), child = kind === 'relational_schema' ? 'columns' : 'fields';
    if (kind === 'relational_schema') source.record.tables[2].columns[0].extension = { keep: [3,1] };
    if (kind === 'document_schema') source.record.collections[0].fields.push({ name: 'team_ref', type: 'objectId', required: false, enumValues: null,
      relation: { kind: 'reference', targetEntityId: 'team', extension: { precise: 17 } }, extension: { keep: [3,1] } });
    rehashApi(source);
    const value = (kind === 'relational_schema' ? RelationalTableSchema : DocumentCollectionSchema).parse(source.record[root][kind === 'relational_schema' ? 2 : 0]);
    if (kind === 'relational_schema') value.columns[0].references.table = 'projects';
    else value.fields.at(-1).relation.targetEntityId = 'user';
    const output = { operations: [{ op: 'upsert_item', collection: domain + '.' + root, value }] };
    const { e } = allowance(t, async () => output), p = await schemaPreview(e, kind), saved = db.proposals.get(p.response.proposalId);
    const reorder = value => Array.isArray(value) ? value.map(reorder) : value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).reverse().map(([key,item]) => [key,reorder(item)])) : value;
    saved.preview_response = reorder(saved.preview_response); saved.request_payload = reorder(saved.request_payload);
    const receipt = (await apply(e, p)).response, change = receipt.diff[domain][root].changed[0][child].changed[0];
    const link = kind === 'relational_schema' ? 'references' : 'relation';
    assert.ok(change.before[link].extension); assert.equal(change.after[link].extension, undefined);
    assert.deepEqual(change.after.extension, change.before.extension); assert.deepEqual(receipt.diff, p.response.diff); assertReleased();
  });

  test(`R9 ${kind} HTTP Apply/Reject return exact receipts, enforce owner/Origin/base and replay without a new key`, async t => {
    const source = schemaFixture(kind), setup = allowance(t, async () => schemaOutput(kind, source.record));
    let active = setup.e; const p = await schemaPreview(active, kind), before = schemaState();
    const forwarding = { preview: (...args) => active.preview(...args), apply: (...args) => active.apply(...args), reject: (...args) => active.reject(...args) };
    const server = createApp({ changesRouter: createChangesRouter({ engine: forwarding, assertAvailable: () => {} }) }).listen(0, '127.0.0.1');
    await once(server, 'listening'); t.after(async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); });
    async function send(proposal, action, body, options = {}) {
      const who = options.actor ?? actor, headers = { Origin: options.origin ?? process.env.FRONTEND_ORIGIN, 'Content-Type': 'application/json' };
      if (options.cookie !== false) headers.Cookie = `mappr_anon=${who}.${createHmac('sha256', process.env.COOKIE_SECRET).update(who).digest('hex')}`;
      return new Promise((resolve, reject) => {
        const req = http.request({ hostname: '127.0.0.1', port: server.address().port,
          path: `/maps/${mapA}/changes/${proposal.response.proposalId}/${action}`, method: 'POST', headers }, res => {
          const parts = []; res.on('data', part => parts.push(part)); res.on('error', reject);
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(parts).toString()) }));
        }); req.setTimeout(5000, () => req.destroy(new Error('Fixture HTTP timeout'))); req.on('error', reject); req.end(JSON.stringify(body));
      });
    }
    assert.equal((await send(p, 'apply', approval(), { cookie: false })).status, 401);
    assert.equal((await send(p, 'apply', approval(), { actor: stranger })).status, 404);
    assert.equal((await send(p, 'apply', approval(), { origin: 'https://evil.test' })).status, 403);
    assert.equal((await send(p, 'apply', { approved: false, expectedBaseRevision: 1 })).status, 400);
    assert.equal((await send(p, 'apply', { ...approval(), operations: [] })).status, 400);
    assert.equal((await send(p, 'apply', approval(2))).body.error, 'proposal_mismatch'); assert.deepEqual(schemaState(), before);
    const applied = await send(p, 'apply', approval()); assert.equal(applied.status, 200); assert.equal(applied.body.status, 'applied');
    assert.deepEqual(applied.body[domain][root], p.response.diff[domain].after[root]); assert.equal(applied.headers['cache-control'], 'no-store');
    assert.equal(applied.headers['access-control-allow-credentials'], 'true');
    const replay = await send(p, 'apply', approval()); assert.equal(replay.status, 200); assert.equal(replay.headers['idempotency-replayed'], 'true'); assert.deepEqual(replay.body, applied.body);
    assert.equal((await send(p, 'reject', { rejected: true, expectedBaseRevision: 1 })).status, 409);
    const value = (kind === 'relational_schema' ? RelationalTableSchema : DocumentCollectionSchema).parse(applied.body[domain][root][0]);
    if (kind === 'relational_schema') value.columns[1].enumValues.push('second review'); else value.fields.find(field => field.name === 'constructor').required = false;
    active = allowance(t, async () => ({ operations: [{ op: 'upsert_item', collection: domain + '.' + root, value }] })).e;
    const q = await schemaPreview(active, kind, randomUUID(), 2), unchanged = schemaState();
    const body = { rejected: true, expectedBaseRevision: 2 }, rejected = await send(q, 'reject', body);
    assert.equal(rejected.status, 200); assert.equal(rejected.body.status, 'rejected'); assert.equal(rejected.body.baseRevision, 2);
    const rejectReplay = await send(q, 'reject', body); assert.equal(rejectReplay.status, 200); assert.equal(rejectReplay.headers['idempotency-replayed'], 'true'); assert.deepEqual(rejectReplay.body, rejected.body);
    const refused = await send(q, 'apply', approval(2)); assert.equal(refused.status, 410); assert.equal(refused.body.error, 'proposal_rejected');
    assert.deepEqual(schemaState(), unchanged); assert.equal(db.usage.length, 2); assert.equal(db.modelCalls, 2); assertReleased();
  });
}
