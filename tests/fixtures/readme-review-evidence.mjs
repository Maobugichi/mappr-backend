// Synthetic committed future R7 evidence only. No route, Apply implementation,
// database connection or persistence writer is provided by this fixture.
import { randomUUID } from 'node:crypto';
import { ARTIFACT_POLICY, generatorVersion, digest, inputFingerprint } from '../../src/services/artifacts/registry.ts';
import { parseSchemaJson, schemaJsonEqual } from '../../src/services/schemaJson.ts';
import { savedReadmePayload } from '../../src/services/artifacts/readmeEvidence.ts';

export function stageReadmeReview(db, base, { intent = 'edit_content', overview, steps } = {}) {
  const mapId = db.map.id, owner = db.map.anon_id, revision = db.map.current_revision;
  const old = savedReadmePayload(parseSchemaJson(base.payload_text));
  const parent = db.generations.get(base.generation_id);
  const previous = db.readmeEvidence.filter(row => row.evidence_kind === 'generation').map(row => JSON.parse(row.evidence_text))
    .sort((a,b) => a.source_revision - b.source_revision);
  const protection = { required: previous.length > 0, firstReviewedRevision: previous[0]?.source_revision ?? null,
    reviewHeadGenerationId: previous.at(-1)?.id ?? null };
  const canonicalText = JSON.stringify(db.map.data), proposalId = randomUUID();
  const reaffirm = intent === 'reaffirm_source';
  const after = { overview: overview ?? (reaffirm ? old.overview : old.overview + ' reviewed'), gettingStarted: steps ?? old.gettingStarted };
  const baseArtifact = { artifactType: 'readme', version: base.record.version, generationId: parent.id, sourceRevision: parent.source_revision };
  const instruction = reaffirm ? 'Reaffirm the unchanged README against the current project sources.' : 'Review introduction prose';
  const request = { instruction, context: { activeView: 'readme', selectedTarget: null }, expectedBaseRevision: revision,
    ...(reaffirm ? { readmeIntent: intent } : {}) };
  db.change(() => {}); // Isolated fixture's atomic future commit, not an application Apply.
  const version = db.map.current_revision, id = randomUUID(), at = db.now().toISOString();
  const row = { ...parseSchemaJson(base.payload_text), id: randomUUID(), map_id: mapId, version,
    overview: after.overview, getting_started: after.gettingStarted, updated_at: at };
  const raw = JSON.stringify(row), record = JSON.parse(raw);
  db.rawReadmeTexts.set(row.id, raw); db.records.set(row.id, { kind: 'readme', row: { ...record, generation_id: id } });
  const g = { id, map_id: mapId, artifact_type: 'readme', storage_key: String(version), origin: 'review_edit', source_revision: version,
    input_fingerprint: inputFingerprint('readme', canonicalText), generator_version: generatorVersion('readme'), dependency_policy: ARTIFACT_POLICY,
    payload_fingerprint: digest(raw), payload: record, parent_id: parent.id, published_at: at };
  db.generations.set(id, g);
  const changedFields = ['overview','gettingStarted'].filter(key => !schemaJsonEqual(old[key], after[key]));
  const delta = { before: old, after, changedFields, gettingStarted: { added: [], removed: [], changed: [], positions: [] }, sourceReaffirmed: reaffirm,
    ...(reaffirm ? { sourceReview: { originalSourceRevision: parent.source_revision, originalSourceFingerprint: parent.input_fingerprint,
      originalGeneratorVersion: parent.generator_version, reviewedRevision: revision, reviewedSourceFingerprint: g.input_fingerprint,
      reviewedGeneratorVersion: g.generator_version, staleReason: parent.generator_version === g.generator_version ? 'source_changed' : 'generator_changed' } } : {}) };
  const operations = reaffirm ? [{ op: 'reaffirm_source', path: 'readme' }] : [{ op: 'set_field', path: 'readme.overview', value: after.overview }];
  const policy = { contract: 1, operations: 'readme-v1', prompt: 'readme-v1', artifacts: ARTIFACT_POLICY };
  const diff = { hasChanges: true, readme: delta }, summary = 'Synthetic reviewed README';
  const preview = { contractVersion: 1, mapId, proposalId, status: 'ready', baseRevision: revision, context: request.context,
    createdAt: at, expiresAt: new Date(Date.parse(at) + 900000).toISOString(), summary, operations, diff, affectedSections: ['readme'],
    baseArtifact, protection, warnings: [], artifactImpacts: [], readmeIntent: intent,
    artifactImpactsContext: { asOfRevision: version, semantics: 'proposed_revision_snapshot' } };
  const receipt = { contractVersion: 1, mapId, proposalId, status: 'applied', previousRevision: revision, revision: version, version, appliedAt: at,
    summary, data: db.map.data, diff, affectedSections: ['readme'], baseArtifact, readmeIntent: intent,
    readme: { mapId, version, overview: after.overview, gettingStarted: after.gettingStarted, createdAt: record.created_at, updatedAt: at,
      generationId: id, sourceRevision: version, currentRevision: version, sourceFingerprint: g.input_fingerprint,
      generatorVersion: g.generator_version, publishedAt: at, freshness: { status: 'fresh', reason: 'inputs_unchanged' },
      isCurrent: true, inspectionOnly: false, readMode: 'tracked' },
    protection: { required: true, firstReviewedRevision: protection.firstReviewedRevision ?? version, reviewHeadGenerationId: id },
    warnings: [], artifactFreshness: {}, artifactFreshnessContext: { asOfRevision: version, semantics: 'transaction_snapshot' } };
  const p = { id: proposalId, map_id: mapId, actor_id: owner, preview_key: randomUUID(), request_digest: digest(JSON.stringify(request)),
    request_payload: { ...request, _readmeArtifact: { evidenceVersion: 1, canonicalText, recordText: base.payload_text,
      headToken: digest(JSON.stringify([parent.id,base.payload_text])), baseArtifact, protection } }, base_revision: revision,
    base_fingerprint: digest(canonicalText), candidate_fingerprint: digest(JSON.stringify(after)), state: 'applied',
    admitted_at: new Date(Date.parse(at) - 1000).toISOString(), lease_expires_at: new Date(Date.parse(at) + 179000).toISOString(),
    applied_revision: version, applied_at: at, ready_at: at, expires_at: preview.expiresAt, terminal_error: null,
    validation_policy: policy, generator_id: reaffirm ? 'readme-reaffirmation:deterministic-v1' : 'readme-content:fixture-v1',
    preview_response: preview, apply_receipt: receipt };
  const event = { eventVersion: 1, revision: version, proposalId, baseArtifact, diff: delta,
    publication: { generationId: id, parentGenerationId: parent.id, version, sourceRevision: version } };
  const v = { map_id: mapId, version, proposal_id: proposalId, summary: 'README documentation updated',
    change_metadata: { validationPolicy: policy, operations, diff, readmeEvent: event } };
  const parentRaw = base.payload_text;
  const evidence = [
    { evidence_kind: 'generation', evidence_id: id, evidence_text: JSON.stringify({ ...g, payload: parseSchemaJson(raw) }), payload_text: raw,
      source_text: canonicalText, parent_text: JSON.stringify({ ...parent, payload: parseSchemaJson(parentRaw) }), parent_payload_text: parentRaw,
      parent_source_text: JSON.stringify(db.history.find(row => row.version === parent.source_revision).data), candidate_text: JSON.stringify(after) },
    { evidence_kind: 'proposal', evidence_id: proposalId, evidence_text: JSON.stringify(p) },
    { evidence_kind: 'version', evidence_id: String(version), evidence_text: JSON.stringify(v), payload_text: canonicalText, source_text: canonicalText },
  ];
  db.readmeEvidence.push(...evidence);
  return { g, p, v, evidence, row: db.records.get(row.id).row };
}
