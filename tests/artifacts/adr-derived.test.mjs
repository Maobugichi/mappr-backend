import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test, { mock } from 'node:test';
import { z } from 'zod';
import { AdrSchema, AdrSetRecordSchema, GeneratedAdrSchema, createAdrGenerationSchema, adrSourceFacts,
  UNKNOWN_STACK_RATIONALE, UNKNOWN_ARCHITECTURE_RATIONALE } from '../../src/schema/adr.ts';
import { renderAdrs } from '../../src/services/adrRender.ts';
import { ARTIFACTS, ARTIFACT_POLICY, generatorVersion, rendererVersion, inputExpression,
  inputFingerprint, legacyTechArchHash, storageKey } from '../../src/services/artifacts/registry.ts';

delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY;
const copy = value => structuredClone(value);
const source = () => ({ meta: { productName: 'Fixture', oneLineSummary: 'Fixture' }, product: { summary: 'Fixture', concepts: [] },
  users: [], features: [], techStack: [{ category: 'Database', choice: 'PostgreSQL', rationale: 'Need relational transactions.' },
    { category: 'Cache', choice: 'Redis', rationale: '' }],
  architecture: { nodes: [{ id: 'api', label: 'API', type: 'service', description: 'Handles requests.' },
    { id: 'db', label: 'Data', type: 'database', description: 'Stores records.' }], edges: [{ from: 'api', to: 'db', label: 'SQL' }] },
  dataModel: { entities: [], relations: [] }, designSystem: { colors: [], typography: [], spacing: [], components: [] }, developmentPlan: [] });
function record(s, subjectType, subjectId) {
  return { subjectType, subjectId, title: 'Explanation of ' + subjectId, ...adrSourceFacts(s, subjectType, subjectId),
    alternatives: [], consequences: ['Potential: Operational complexity may increase.'] };
}
const output = s => ({ adrs: [...s.techStack.map(item => record(s, 'tech_stack', item.category)),
  ...s.architecture.nodes.map(item => record(s, 'architecture_node', item.id)),
  ...s.architecture.edges.map(item => record(s, 'architecture_edge', `${item.from}:${item.to}`))] });
let providerOutput, configs, providerError;
class AIGenerationError extends Error { constructor(error) { super('mock failure'); this.zodError = error; } }
mock.module(new URL('../../src/services/aiClient.ts', import.meta.url).href, { namedExports: {
  AIGenerationError, generateStructured: async config => { configs.push(config); if (providerError) throw providerError; return copy(providerOutput); },
} });
const { generateAdrs, AdrValidationError, techArchHash } = await import('../../src/services/adr.ts');

test('ADR D1 exact canonical facts, optional architecture, missing rationale and output order', () => {
  const s = source(), before = copy(s), value = output(s), schema = createAdrGenerationSchema(s);
  assert.deepEqual(schema.parse(value), value); assert.deepEqual(s, before);
  assert.equal(value.adrs[0].decision, 'PostgreSQL'); assert.equal(value.adrs[0].context, s.techStack[0].rationale);
  assert.equal(value.adrs[1].context, UNKNOWN_STACK_RATIONALE);
  assert.equal(value.adrs[2].context, UNKNOWN_ARCHITECTURE_RATIONALE);
  assert.equal(value.adrs.at(-1).decision, 'api -> db: SQL');
  const reordered = { adrs: [...value.adrs].reverse() }; assert.deepEqual(schema.parse(reordered), reordered);
  assert.equal(schema.safeParse({ adrs: value.adrs.filter(adr => adr.subjectType === 'tech_stack') }).success, true);
  value.adrs.forEach(adr => { adr.consequences = []; }); assert.deepEqual(schema.parse(value), value);
  s.techStack[0].rationale = '  Exact source rationale.\nSecond line.  ';
  assert.equal(createAdrGenerationSchema(s).parse(output(s)).adrs[0].context, s.techStack[0].rationale);
});

test('ADR D1 empty sources allow a valid generated empty set; architecture has no mandatory coverage', () => {
  const s = source(); s.techStack = []; assert.deepEqual(createAdrGenerationSchema(s).parse({ adrs: [] }), { adrs: [] });
  s.architecture = { nodes: [], edges: [] }; assert.deepEqual(createAdrGenerationSchema(s).parse({ adrs: [] }), { adrs: [] });
});

const invalid = [
  ['unknown tech category', (s, v) => { v.adrs[0].subjectId = 'database'; }],
  ['unknown node', (s, v) => { v.adrs[2].subjectId = 'missing'; }],
  ['unknown edge', (s, v) => { v.adrs.at(-1).subjectId = 'db:api'; }],
  ['duplicate technology subject', (s, v) => { v.adrs.push(copy(v.adrs[0])); }],
  ['duplicate architecture subject', (s, v) => { v.adrs.push(copy(v.adrs[2])); }],
  ['missing required technology subject', (s, v) => { v.adrs.shift(); }],
  ['empty output with technology sources', (s, v) => { v.adrs = []; }],
  ['inferred rationale', (s, v) => { v.adrs[1].context = 'Needed low latency.'; }],
  ['rewritten explicit rationale', (s, v) => { v.adrs[0].context = 'Transactions are needed.'; }],
  ['contradictory technology choice', (s, v) => { v.adrs[0].decision = 'MongoDB'; }],
  ['invented graph description', (s, v) => { v.adrs[2].decision = 'A serverless API gateway'; }],
  ['invented rejection evidence', (s, v) => { v.adrs[0].alternatives = [{ option: 'MongoDB', reasonRejected: 'The team rejected it.' }]; }],
  ['approval field', (s, v) => { v.adrs[0].status = 'Accepted'; }],
  ['supersession field', (s, v) => { v.adrs[0].supersededBy = 'new'; }],
  ['extra envelope field', (s, v) => { v.approved = true; }],
  ['empty title', (s, v) => { v.adrs[0].title = ' \n '; }],
  ['empty decision', (s, v) => { v.adrs[0].decision = ''; }],
  ['empty context', (s, v) => { v.adrs[0].context = ''; }],
  ['empty implication', (s, v) => { v.adrs[0].consequences = ['Potential: ']; }],
  ['unqualified implication', (s, v) => { v.adrs[0].consequences = ['Operations became cheaper.']; }],
  ['unsupported subject type', (s, v) => { v.adrs[0].subjectType = 'data_model'; }],
  ['ambiguous canonical categories', (s, v) => { s.techStack.push(copy(s.techStack[0])); }],
  ['ambiguous canonical nodes', (s, v) => { s.architecture.nodes.push(copy(s.architecture.nodes[0])); }],
  ['ambiguous canonical edges', (s, v) => { s.architecture.edges.push(copy(s.architecture.edges[0])); }],
  ['dangling canonical edge', (s, v) => { s.architecture.nodes.pop(); }],
];
for (const [name, mutate] of invalid) test('ADR D1 rejects ' + name + ' without filtering or input mutation', () => {
  const s = source(), v = output(s); mutate(s, v); const before = copy(v);
  assert.equal(createAdrGenerationSchema(s).safeParse(v).success, false); assert.deepEqual(v, before);
});
for (const claim of ['Accepted', 'Approved architecture', 'Status: Accepted', 'The team approved this choice.', 'Approved by the user.', 'This decision is accepted.',
  'The board ratified the design.', 'We rejected MySQL.', 'MongoDB was rejected.', 'They evaluated three databases.',
  'Previously considered alternatives.', 'This decision has been superseded.']) {
  test('ADR D1 rejects unsupported history in generated text: ' + claim, () => {
    const s = source(), v = output(s); v.adrs[0].title = claim;
    assert.equal(createAdrGenerationSchema(s).safeParse(v).success, false);
    v.adrs[0].title = 'Database explanation'; v.adrs[0].consequences = ['Potential: ' + claim];
    assert.equal(createAdrGenerationSchema(s).safeParse(v).success, false);
  });
}

test('ADR D1 ambiguous delimiter edge keys fail closed without renaming existing identities', () => {
  const s = source(); s.architecture.nodes = ['a:b','c','a','b:c'].map(id => ({ id, label: id, type: 'service', description: id }));
  s.architecture.edges = [{ from: 'a:b', to: 'c' }, { from: 'a', to: 'b:c' }];
  assert.equal(adrSourceFacts(s, 'architecture_edge', 'a:b:c'), undefined);
  const v = output(s); assert.equal(createAdrGenerationSchema(s).safeParse(v).success, false);
});

test('ADR D1 service uses strict scoped schema, no silent repairs, and unchanged provider JSON shape', async () => {
  const s = source(), before = copy(s); configs = []; providerError = null; providerOutput = output(s);
  assert.deepEqual(await generateAdrs(s), providerOutput.adrs); assert.deepEqual(s, before);
  assert.equal(configs.length, 1); const config = configs[0];
  assert.equal(config.groqSchemaName, 'adr_set'); assert.equal(config.redactErrors, true);
  assert.deepEqual(Object.keys(config.geminiResponseSchema.properties), ['adrs']);
  assert.equal(z.toJSONSchema(config.zodSchema).properties.adrs.items.properties.alternatives.maxItems, 0);
  const prompt = config.buildPrompt(), payloadText = prompt.split('System:\n"""\n')[1].split('\n"""')[0];
  assert.deepEqual(JSON.parse(payloadText), { techStack: s.techStack, architecture: s.architecture });
  assert.match(prompt, /No considered\/rejected-alternative history is supplied/);
  assert.match(prompt, /Do not infer approval/); assert.match(prompt, /Potential:/);
  assert.doesNotMatch(payloadText, /dataModel|endpoints|collections|previousAdrs|developmentPlan/);
  assert.match(config.buildPrompt('subject invalid'), /subject invalid/);
  providerOutput.adrs.push(copy(providerOutput.adrs[0])); await assert.rejects(generateAdrs(s), AdrValidationError);
  const invalidResult = createAdrGenerationSchema(s).safeParse({ adrs: [] });
  providerError = new AIGenerationError(invalidResult.error); await assert.rejects(generateAdrs(s), AdrValidationError);
  providerError = new Error('mock provider outage'); await assert.rejects(generateAdrs(s), /mock provider outage/);
  providerError = null;
});

test('ADR D1 rendering truthfully separates sources, generated prose and unsupported legacy history', () => {
  const s = source(), legacy = { subjectType: 'tech_stack', subjectId: 'Database', title: 'Original title', context: 'The team approved this.',
    decision: 'Use PostgreSQL.', alternatives: [{ option: 'MongoDB', reasonRejected: 'We rejected it.' }], consequences: ['Operations became cheaper.'] };
  const before = copy(legacy), result = renderAdrs([legacy], s.meta.productName, s);
  assert.match(result, /Document type:\*\* Generated architectural explanation/);
  assert.doesNotMatch(result, /\*\*Status:\*\* Accepted|### Alternatives Considered/);
  assert.match(result, /### Canonical source facts\n\n> PostgreSQL/);
  assert.match(result, /### Source rationale\n\n> Need relational transactions\./);
  assert.match(result, /Generated context \(unverified interpretation\)/);
  assert.match(result, /not evidence that anyone considered or rejected/);
  assert.match(result, /> Stored explanation: We rejected it\./); assert.deepEqual(legacy, before);
  assert.deepEqual(AdrSchema.parse(legacy), legacy);
  const record = { mapId: 'synthetic', techArchHash: 'synthetic', adrs: [legacy], createdAt: 'original', updatedAt: 'original' };
  assert.deepEqual(AdrSetRecordSchema.parse(record), record); assert.deepEqual(GeneratedAdrSchema.parse({ adrs: [legacy] }).adrs[0], legacy);
  assert.match(renderAdrs([legacy], 'Legacy'), /source rationale is unavailable/);
  const missing = renderAdrs(output(s).adrs, 'Fixture', s); assert.match(missing, new RegExp(UNKNOWN_STACK_RATIONALE.replaceAll('.', '\\.')));
  assert.match(missing, /No supporting rationale is recorded in the canonical Architecture/);
  assert.doesNotMatch(renderAdrs([], 'Empty'), /Accepted/);
});

test('ADR D1 dependency/hash/version changes are scoped; no new editing or persistence lifecycle', () => {
  const s = source(), copyOfSource = copy(s);
  assert.equal(techArchHash(s), legacyTechArchHash(s)); assert.equal(storageKey('adrs', s, 8), techArchHash(s));
  s.dataModel.entities.push({ id: 'new', name: 'New', fields: [] }); s.meta.productName = 'Changed';
  assert.equal(techArchHash(s), techArchHash(copyOfSource));
  assert.equal(ARTIFACTS.adrs.inputs, 'techArch'); assert.equal(ARTIFACTS.adrs.key, 'hash');
  assert.equal(ARTIFACT_POLICY, 's5a-provenance-v1');
  assert.equal(inputExpression('adrs', 'm.data'), "jsonb_build_object('techStack',m.data->'techStack','architecture',m.data->'architecture')::text");
  assert.equal(generatorVersion('adrs'), 'adrs:derived-d1-v1'); assert.equal(rendererVersion('adrs'), 'adrs-render:v2');
  assert.equal(generatorVersion('readme'), 'readme:hybrid-v1');
  for (const kind of ['env_vars','deployment','api_contract','relational_schema','document_schema']) assert.equal(generatorVersion(kind), `${kind}:s5a-1`);
  const text = JSON.stringify({ techStack: s.techStack, architecture: s.architecture });
  const old = createHash('sha256').update(JSON.stringify([ARTIFACT_POLICY, 'adrs:s5a-1', text])).digest('hex');
  assert.notEqual(inputFingerprint('adrs', text), old);
  for (const path of ['src/services/changes/overview.ts','src/services/changes/provider.ts']) {
    const module = readFileSync(new URL('../../' + path, import.meta.url), 'utf8'); assert.doesNotMatch(module, /artifactType: 'adrs'|generateAdrs/);
  }
});
