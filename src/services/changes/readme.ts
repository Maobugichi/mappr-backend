import { z } from 'zod';
import type { MapprSystem } from '../../schema/mapprSystem.js';
import { MapprSystemSchema } from '../../schema/mapprSystem.js';
import { readmeObjectSchema as exactObject } from '../../schema/readme.js';
import { isUuid } from '../../middleware/anonSession.js';
import { exactReadmeRecord, savedReadmePayload, type ReadmeStored } from '../artifacts/readmeEvidence.js';
import { digest } from '../artifacts/registry.js';
import { cloneSchemaJson, parseSchemaJson, schemaJsonEqual, schemaJsonEvidence } from '../schemaJson.js';
import { computeSystemDiff, type SystemDiff } from '../diff.js';
import { ChangeError } from './errors.js';

// Pure, unregistered README policy. No lifecycle, database, provider or quota
// dispatch is added here. Callers must obtain evidence through authorized R3
// capture; local consistency checks do not establish server/database authority.
const revision = z.number().int().min(1).max(2147483647);
const uuid = z.string().refine(value => isUuid(value) && value === value.toLowerCase());
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const nonblank = z.string().refine(value => value.trim().length > 0);
const contextSchema = exactObject({ activeView: z.literal('readme'), selectedTarget: z.null() });
const stepShape = { description: z.string(), command: z.string().nullable() };
const stepSchema = exactObject(stepShape);
// Saved snapshots alone allow extras. Validate without using Zod's projected
// copy; raw JSON text retains every own property, including __proto__.
const rawStepSchema = z.object(stepShape).catchall(z.unknown());
const payloadSchema = exactObject({ overview: z.string(), gettingStarted: z.array(rawStepSchema) });
const baseArtifactSchema = exactObject({ artifactType: z.literal('readme'), version: revision, generationId: uuid, sourceRevision: revision });

export const ReadmeContentOperationsSchema = z.array(z.union([
  exactObject({ op: z.literal('set_field'), path: z.literal('readme.overview'), value: z.string() }),
  exactObject({ op: z.literal('set_field'), path: z.literal('readme.gettingStarted'), value: z.array(stepSchema),
    sourceIndices: z.array(z.number().int().nonnegative().nullable()) }),
])).min(1).max(2).superRefine((operations, ctx) => {
  if (new Set(operations.map(operation => operation.path)).size !== operations.length) ctx.addIssue({ code: 'custom', message: 'Duplicate README path.' });
});
export const ReadmeContentOutputSchema = exactObject({ operations: ReadmeContentOperationsSchema });
export const ReadmeReaffirmationOperationsSchema = z.tuple([exactObject({ op: z.literal('reaffirm_source'), path: z.literal('readme') })]);
export const ReadmeSourceReviewSchema = exactObject({
  originalSourceRevision: revision, originalSourceFingerprint: hash, originalGeneratorVersion: nonblank,
  reviewedRevision: revision, reviewedSourceFingerprint: hash, reviewedGeneratorVersion: nonblank,
  staleReason: z.enum(['source_changed','generator_changed']),
}).refine(value => value.originalSourceRevision <= value.reviewedRevision);

export type ReadmeStep = z.infer<typeof stepSchema> & Record<string, unknown>;
export type ReadmePayload = { overview: string; gettingStarted: ReadmeStep[] };
export type ReadmeBaseArtifact = z.infer<typeof baseArtifactSchema>;
export type ReadmeContentOperation = z.infer<typeof ReadmeContentOperationsSchema>[number];
export type ReadmeSourceReview = z.infer<typeof ReadmeSourceReviewSchema>;
type Position = { beforeIndex: number; afterIndex: number };
type StepChanges = {
  added: { afterIndex: number; after: ReadmeStep }[];
  removed: { beforeIndex: number; before: ReadmeStep }[];
  changed: (Position & { before: ReadmeStep; after: ReadmeStep; changedFields: ('description' | 'command')[] })[];
  positions: Position[];
};
type DeltaContent = { before: ReadmePayload; after: ReadmePayload; changedFields: ('overview' | 'gettingStarted')[]; gettingStarted: StepChanges };
export type ReadmeDelta = DeltaContent & ({ sourceReaffirmed: false } | { sourceReaffirmed: true; sourceReview: ReadmeSourceReview });
export type ReadmeSystemDiff = SystemDiff & { readme: ReadmeDelta };
export interface ReadmeEditingEvidence {
  row: ReadmeStored;
  // Raw retained source at the ORIGINAL generation's source revision, not a
  // guessed JSON.stringify of today's canonical DTO.
  sourceText: string;
  mapId: string;
  currentRevision: number;
  baseArtifact: ReadmeBaseArtifact;
}
type InvalidCode = 'invalid_base_artifact' | 'change_not_valid';
function invalid(code: InvalidCode = 'change_not_valid'): never { throw new ChangeError(code); }
const object = (value: unknown): value is Record<string, any> => value !== null && typeof value === 'object' && !Array.isArray(value);
const same = (a: unknown, b: unknown) => { if (!schemaJsonEqual(a, b)) invalid(); };
const emptySteps = (): StepChanges => ({ added: [], removed: [], changed: [], positions: [] });
const knownChanges = (before: ReadmeStep, after: ReadmeStep) => (['description','command'] as const).filter(key => before[key] !== after[key]);

export function assertReadmeContext(context: unknown) {
  if (!contextSchema.safeParse(context).success) throw new ChangeError('unsupported_scope');
}

export function validateReadmeEditingBase(evidence: ReadmeEditingEvidence) {
  try {
    if (!object(evidence) || !uuid.safeParse(evidence.mapId).success || !revision.safeParse(evidence.currentRevision).success
      || !baseArtifactSchema.safeParse(evidence.baseArtifact).success || !object(evidence.row)) invalid('invalid_base_artifact');
    const { row, baseArtifact: base } = evidence, g = row.provenance;
    if (!row.generation_id || !g) throw new ChangeError('artifact_not_ready');
    if (!object(g) || row.generation_id !== base.generationId || g.id !== base.generationId || g.map_id !== evidence.mapId
      || g.artifact_type !== 'readme' || !['generated','review_edit'].includes(g.origin)
      || g.source_revision !== base.sourceRevision || base.version > evidence.currentRevision || base.sourceRevision > evidence.currentRevision
      || g.storage_key !== String(base.version) || !nonblank.safeParse(g.generator_version).success || !nonblank.safeParse(g.dependency_policy).success
      || !hash.safeParse(g.input_fingerprint).success || !hash.safeParse(g.payload_fingerprint).success
      || typeof row.payload_text !== 'string' || digest(row.payload_text) !== g.payload_fingerprint
      || typeof evidence.sourceText !== 'string' || !MapprSystemSchema.safeParse(parseSchemaJson(evidence.sourceText)).success
      || digest(JSON.stringify([g.dependency_policy,g.generator_version,evidence.sourceText])) !== g.input_fingerprint) invalid('invalid_base_artifact');
    const record = exactReadmeRecord(row);
    if (record.map_id !== evidence.mapId || record.version !== base.version || !uuid.safeParse(record.id).success) invalid('invalid_base_artifact');
    return { payload: savedReadmePayload(record) as ReadmePayload, baseArtifact: cloneSchemaJson(base),
      mapId: evidence.mapId, currentRevision: evidence.currentRevision,
      sourceFingerprint: g.input_fingerprint as string, generatorVersion: g.generator_version as string };
  } catch (error) {
    if (error instanceof ChangeError && error.code === 'artifact_not_ready') throw error;
    return invalid('invalid_base_artifact');
  }
}

function mapping(indices: (number | null)[], count: number, length: number) {
  if (indices.length !== length) invalid();
  const used = new Set<number>();
  for (const index of indices) if (index !== null) {
    if (!Number.isInteger(index) || index < 0 || index >= count || used.has(index)) invalid();
    used.add(index);
  }
  return indices;
}
function overlay(original: ReadmeStep | undefined, value: { description: string; command: string | null }): ReadmeStep {
  // Clone from raw JSON; never assign arbitrary extension keys. Fixed own known
  // fields cannot interpret __proto__/constructor/etc as object instructions.
  const step = original === undefined ? { description: value.description, command: value.command } : cloneSchemaJson(original);
  step.description = value.description; step.command = value.command;
  return step;
}
function contentDelta(before: ReadmePayload, after: ReadmePayload, indices: (number | null)[]): DeltaContent {
  const gettingStarted = emptySteps(), used = new Set(indices.filter((index): index is number => index !== null));
  indices.forEach((index, afterIndex) => {
    const next = after.gettingStarted[afterIndex]!;
    if (index === null) gettingStarted.added.push({ afterIndex, after: cloneSchemaJson(next) });
    else {
      const old = before.gettingStarted[index]!, changedFields = knownChanges(old, next);
      if (changedFields.length) gettingStarted.changed.push({ beforeIndex: index, afterIndex, before: cloneSchemaJson(old), after: cloneSchemaJson(next), changedFields });
      if (index !== afterIndex) gettingStarted.positions.push({ beforeIndex: index, afterIndex });
    }
  });
  before.gettingStarted.forEach((step, beforeIndex) => { if (!used.has(beforeIndex)) gettingStarted.removed.push({ beforeIndex, before: cloneSchemaJson(step) }); });
  return { before: cloneSchemaJson(before), after: cloneSchemaJson(after),
    changedFields: (['overview','gettingStarted'] as const).filter(key => !schemaJsonEqual(before[key], after[key])), gettingStarted };
}
function systemDiff(system: MapprSystem, delta: ReadmeDelta): ReadmeSystemDiff {
  if (!MapprSystemSchema.safeParse(system).success) throw new ChangeError('revision_not_ready');
  return { ...computeSystemDiff(system, system), hasChanges: true, readme: cloneSchemaJson(delta) };
}

export function buildReadmeContentChange(system: MapprSystem, evidence: ReadmeEditingEvidence, context: unknown, output: unknown) {
  assertReadmeContext(context);
  const base = validateReadmeEditingBase(evidence), result = ReadmeContentOutputSchema.safeParse(output);
  if (!result.success) invalid();
  const operations = result.data.operations.sort((a,b) => a.path === b.path ? 0 : a.path === 'readme.overview' ? -1 : 1);
  const before = base.payload, after = cloneSchemaJson(before);
  let indices: (number | null)[] = before.gettingStarted.map((_step,i) => i);
  for (const operation of operations) {
    if (operation.path === 'readme.overview') after.overview = operation.value;
    else {
      indices = mapping(operation.sourceIndices, before.gettingStarted.length, operation.value.length);
      after.gettingStarted = operation.value.map((step,j) => overlay(indices[j] === null ? undefined : before.gettingStarted[indices[j]!], step));
    }
  }
  if (schemaJsonEqual(before, after)) throw new ChangeError('no_changes');
  for (const operation of operations) {
    const field = operation.path === 'readme.overview' ? 'overview' : 'gettingStarted';
    if (schemaJsonEqual(before[field], after[field])) invalid();
  }
  const delta: ReadmeDelta = { ...contentDelta(before, after, indices), sourceReaffirmed: false };
  // Independent reconstruction is intentionally not used to choose a mapping.
  // It must agree with the proposal's explicit mapping and complete snapshots.
  validateReadmeDeltaText(JSON.stringify(delta), before);
  return { operations: cloneSchemaJson(operations), candidate: cloneSchemaJson(after), baseArtifact: base.baseArtifact,
    diff: systemDiff(system, delta), affectedSections: ['readme'] as const };
}

// Pure contract boundary ONLY. serverReview is a separate server-owned argument,
// never an operation/provider field. R6/R7 must prove actual stale eligibility,
// current source/head bindings and reviewed fingerprints from authoritative SQL.
export function buildReadmeReaffirmationChange(system: MapprSystem, evidence: ReadmeEditingEvidence, context: unknown,
  operations: unknown, serverReview: unknown) {
  assertReadmeContext(context);
  const base = validateReadmeEditingBase(evidence), ops = ReadmeReaffirmationOperationsSchema.safeParse(operations);
  const review = ReadmeSourceReviewSchema.safeParse(serverReview);
  if (!ops.success || !review.success) invalid();
  if (review.data.originalSourceRevision !== base.baseArtifact.sourceRevision || review.data.originalSourceFingerprint !== base.sourceFingerprint
    || review.data.originalGeneratorVersion !== base.generatorVersion || review.data.reviewedRevision !== base.currentRevision) invalid();
  const delta: ReadmeDelta = { before: cloneSchemaJson(base.payload), after: cloneSchemaJson(base.payload), changedFields: [],
    gettingStarted: emptySteps(), sourceReaffirmed: true, sourceReview: review.data };
  validateReadmeDeltaText(JSON.stringify(delta), base.payload);
  return { operations: cloneSchemaJson(ops.data), candidate: cloneSchemaJson(base.payload), baseArtifact: base.baseArtifact,
    diff: systemDiff(system, delta), affectedSections: ['readme'] as const };
}

const indexSchema = z.number().int().nonnegative();
const positionShape = { beforeIndex: indexSchema, afterIndex: indexSchema };
const positionSchema = exactObject(positionShape);
const deltaShape = {
  before: payloadSchema, after: payloadSchema, changedFields: z.array(z.enum(['overview','gettingStarted'])),
  gettingStarted: exactObject({
    added: z.array(exactObject({ afterIndex: indexSchema, after: rawStepSchema })),
    removed: z.array(exactObject({ beforeIndex: indexSchema, before: rawStepSchema })),
    changed: z.array(exactObject({ ...positionShape, before: rawStepSchema, after: rawStepSchema, changedFields: z.array(z.enum(['description','command'])).min(1) })),
    positions: z.array(positionSchema),
  }),
};
export const ReadmeDeltaSchema = z.union([
  exactObject({ ...deltaShape, sourceReaffirmed: z.literal(false) }),
  exactObject({ ...deltaShape, sourceReaffirmed: z.literal(true), sourceReview: ReadmeSourceReviewSchema }),
]);

// Historical validation REQUIRES retained JSON text, not stringify of an already
// rounded decoded DTO. Optional decoded data checks driver consistency only.
export function validateReadmeDeltaText(text: string, expectedBefore?: ReadmePayload, decoded?: unknown): ReadmeDelta {
  try {
    if (typeof text !== 'string') invalid();
    const value = (decoded === undefined ? parseSchemaJson(text) : schemaJsonEvidence(text, decoded)) as ReadmeDelta;
    if (!ReadmeDeltaSchema.safeParse(value).success) invalid();
    if (expectedBefore !== undefined) same(value.before, expectedBefore);
    const { before, after } = value, changes = value.gettingStarted;
    if (value.sourceReaffirmed) {
      same(before, after); same(value.changedFields, []); same(changes, emptySteps());
      return cloneSchemaJson(value);
    }
    if (schemaJsonEqual(before, after)) invalid();
    if (schemaJsonEqual(before.gettingStarted, after.gettingStarted)) same(changes, emptySteps());
    const n = before.gettingStarted.length, m = after.gettingStarted.length;
    const removed = new Set<number>(), added = new Set<number>();
    for (const entry of changes.removed) { if (entry.beforeIndex >= n || removed.has(entry.beforeIndex)) invalid(); removed.add(entry.beforeIndex); }
    for (const entry of changes.added) { if (entry.afterIndex >= m || added.has(entry.afterIndex)) invalid(); added.add(entry.afterIndex); }
    const from = new Map<number, number>(), to = new Map<number, number>();
    for (const entries of [changes.changed, changes.positions]) {
      const seen = new Set<string>();
      for (const entry of entries) {
        const i = entry.beforeIndex, j = entry.afterIndex, key = `${i}:${j}`;
        if (i >= n || j >= m || removed.has(i) || added.has(j) || seen.has(key)
          || (from.has(i) && from.get(i) !== j) || (to.has(j) && to.get(j) !== i)) invalid();
        seen.add(key); from.set(i,j); to.set(j,i);
      }
    }
    const remainingBefore = before.gettingStarted.map((_step,i) => i).filter(i => !removed.has(i) && !from.has(i));
    const remainingAfter = after.gettingStarted.map((_step,j) => j).filter(j => !added.has(j) && !to.has(j));
    same(remainingBefore, remainingAfter);
    for (const i of remainingBefore) { same(before.gettingStarted[i], after.gettingStarted[i]); from.set(i,i); to.set(i,i); }
    const indices = after.gettingStarted.map((step,j) => {
      if (added.has(j)) { same(step, overlay(undefined, step)); return null; }
      const i = to.get(j); if (i === undefined) return invalid();
      same(step, overlay(before.gettingStarted[i], step)); return i;
    });
    if (from.size + removed.size !== n || to.size + added.size !== m) invalid();
    const expected: ReadmeDelta = { ...contentDelta(before, after, indices), sourceReaffirmed: false };
    same(expected, value); return expected;
  } catch { return invalid(); }
}

export function validateReadmeDiffText(system: MapprSystem, text: string, expectedBefore?: ReadmePayload): ReadmeSystemDiff {
  try {
    if (typeof text !== 'string') invalid();
    const value = parseSchemaJson(text);
    if (!object(value) || !Object.hasOwn(value, 'readme')) invalid();
    const delta = validateReadmeDeltaText(JSON.stringify(value.readme), expectedBefore);
    const { readme: _readme, ...canonical } = value;
    const expected = systemDiff(system, delta), { readme: _delta, ...empty } = expected;
    same(canonical, empty); return expected;
  } catch { return invalid(); }
}
