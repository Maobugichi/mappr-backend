# DB Schema R8 — artifact-bound AI Preview

2026-11-20. **R8 COMPLETE for the authorized offline stage.** Both schema modes
use the shared Preview engine and pass mocked verification. Neither is enabled
for users. Native PostgreSQL concurrency verification remains outstanding and
mandatory before enablement. R9 and R10 have not begun.

## Scope, files and preserved state

Inspected branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`,
working changes/index and repository/ancestor instruction locations. No applicable
AGENTS.md was found. Reviewed the frozen contract, decision audit, final frontend
ACK, R7/R6/R5 reports and S4K Preview handoff alongside actual capture, provider,
proposal, authorization, accounting, artifact and release-control code. Accepted
policies were not reopened; frontend source was neither assumed nor accessed.

| Exact file | R8 change |
| --- | --- |
| `src/services/changes/dbSchema.ts` | Adds scoped validation-policy markers, context predicate and artifact-bound prompts; retains all pure R7 validation/candidate/diff rules. |
| `src/services/changes/overview.ts` | Adds Preview descriptors for both artifacts, R7 candidate dispatch and server-owned warnings. Canonical commit dispatch stays separate. |
| `src/services/changes/artifacts.ts` | Extends the existing S4K capture/recheck helper to schema artifacts; preserves its typed API capture entrypoint for existing Apply callers. |
| `src/services/changes/provider.ts` | Adds both structured-operation adapters through the existing cancellation, correction, fallback and sanitization mechanism. Uses the actual table/collection models. |
| `src/services/changes/engine.ts` | Reuses the shared admission/generation/readiness/replay lifecycle, persists private schema evidence and rechecks the selected base. Explicitly denies schema Apply/Reject before terminal/revision/artifact transitions. |
| `src/services/changes/errors.ts` | Adds fixed schema-scoped wording for four existing artifact errors; preserves original S4K wording, codes, statuses, retries and envelope. |
| `src/routes/changes.ts` | Supplies request view to that error serializer. Endpoints, availability checks, auth, response statuses and successful responses are unchanged. |
| `tests/changes/overview-preview-apply.test.mjs` | Extends existing tracked fixtures and adds 79 R8 lifecycle/HTTP tests/subtests with controlled interleavings. |
| `tests/changes/provider-admission.test.mjs` | Adds six R8 shared-provider regressions. |
| `tests/changes/db-schema-changes.test.mjs` | Updates the two R7 dispatch assertions for the newly implemented Preview descriptors while retaining canonical-dispatch rejection. |
| `BACKEND_DB_SCHEMA_R8_ARTIFACT_PREVIEW.md` | This handoff. |

No new lifecycle, dependency, endpoint, canonical field, migration or artifact
writer was introduced. R1–R6 exporters, markers, publication CAS and tracked-read
code remain unchanged. Existing S4I/S4J/S4K and unrelated working changes survive.

## Implemented Preview contract — currently gated

The existing credentialed JSON endpoint is reused:

```text
POST /maps/:id/changes/preview
Content-Type: application/json
Idempotency-Key: <fresh UUID for a deliberate new request>
```

```json
{
  "instruction": "Add an order audit field to the saved schema",
  "context": {"activeView":"relational_schema","selectedTarget":null},
  "expectedBaseRevision":8
}
```

Document requests use `activeView:"document_schema"`. Only one whole artifact is
selected. Operations are the frozen complete-container `upsert_item`/`remove_item`
on `relationalSchema.tables` or `documentSchema.collections`; clients submit
instructions, never an authoritative artifact, operations or private evidence.
The existing 100 KB body limit and trimmed 1–2000-character instruction limit
remain. No new endpoint/string/container-count ceiling was added.

Ready success and ready replay return HTTP 201 with the existing v1 envelope:
contractVersion, mapId, proposalId, status:"ready", baseRevision, exact context,
createdAt, expiresAt, server-derived summary, validated operations, complete diff,
affectedSections, baseArtifact, warnings, artifactImpacts and
artifactImpactsContext. Replays include `Idempotency-Replayed:true`.

`affectedSections` is exactly `["relationalSchema"]` or `["documentSchema"]`.
`baseArtifact` is `{artifactType,version,generationId,sourceRevision}`.
All canonical SystemDiff sections remain empty, `hasChanges:true`, and the selected
R7 delta contains complete before/after payloads, added/removed/changed containers
and complete nested column/field changes. Preserved raw extensions remain in those
review snapshots. No fake canonical schema field or saved-artifact envelope is
inserted into the candidate.

Impacts describe unchanged canonical data at the hypothetical next revision:
`{asOfRevision:R+1,semantics:"proposed_revision_snapshot"}`. They are computed by
the existing registered S5 inventory. Schema payloads are not dependencies of
README, API or the counterpart schema in that registry, so no downstream
invalidation or automatic regeneration is invented. Independent existing
fresh/missing/stale classifications are preserved.

## Coherent capture and immutable persistence

Initial admission uses the existing transaction: parent map FOR UPDATE and owner
check, same-key lookup/replay, coherent server revision check, then selected-kind
artifact rows locked in stable ID order. The existing S5 authoritative resolver
selects the tracked head across version slots. It is not MAX(version), UUID sort
order, a client payload or an input fingerprint alone.

Require a valid generation UUID with matching map/kind/provenance identity,
verified fresh S5 payload/input/generator policy, valid record/source revisions
and an R7-valid editing base. A fresh sourceRevision/version below R is accepted;
artifact version is never treated as canonical revision. Verified generated-empty
arrays work. Missing/unverified, stale and readable-but-edit-ineligible bases
fail before reservation/provider work. No filtering, repair or synthesis occurs.

The existing migration-014 JSONB structure is sufficient. Schema proposals retain
the normalized client request plus this server-only member:

```text
request_payload._schemaArtifact = {
  evidenceVersion: 1,
  canonicalText: <exact stored canonical JSONB text>,
  recordText: <exact complete stored artifact JSONB text>,
  headToken: <B1/R6 generation/content identity>,
  baseArtifact: {artifactType,version,generationId,sourceRevision},
  payload: {tables:[...]} or {collections:[...]},
  provenance: <captured S5 provenance>
}
```

Actor/map, original revision/fingerprint, request digest/key, validation policy,
provider ID and attempt state remain in the existing proposal/accounting records.
The captured canonical and artifact text preserve exact source evidence, including
numeric tokens; the decoded candidate/diff are review projections. Incoming
`_schemaArtifact` is rejected, and responses never expose the private evidence.
S4K retains its original `_apiContract` storage and response contract.

All connections and locks are released before external generation. The provider
receives cloned canonical/context/artifact inputs, so mutations of those adapter
arguments cannot alter the captured evidence. Output is validated by the strict
R7 output schema and complete candidate builder. Unknown/mixed/canonical writes,
bad names/keys/references/identities, unsupported fields and semantic no-ops fail;
AI summaries/diffs are never trusted or persisted as truth.

Policies use operations 8/9 for relational/document, contract 1, prompt 1 and the
unchanged S5 artifact policy. Proposal provider IDs are
`relational-schema-operations:shared-ai-v1` and
`document-schema-operations:shared-ai-v1`; structured schema names are
`relational_schema_change` / `document_schema_change`. These are proposal provider
identities, not changes to S5 artifact generatorVersion or renderer markers.

## Ready publication, conflicts and recovery

The second transaction uses READ COMMITTED and existing lock order: map, proposal,
selected-kind artifact rows, then accounting locks at settlement. Re-read coherent
revision after the map lock, require R and the original canonical fingerprint,
match persisted private evidence, and re-resolve the authoritative selected head.
Use the same B1 identity token over `[generation_id,payload_text]` and compare the
complete version/generation/source-revision binding. A revision advance conflicts
even if canonical data or relevant inputs are unchanged. Same-slot/cross-slot
regeneration and content replacement cannot publish an obsolete ready proposal.

Other-mode regeneration at unchanged R does not conflict merely because another
artifact changed: the registry has no cross-mode payload dependency. An edit in
either mode advancing R invalidates the pending proposal. Source-binding/evidence
tampering fails safely. R6 generation guards themselves were not modified.

Persist the complete original ready response, candidate fingerprint and expiry
atomically with successful one-unit daily settlement. Candidate evidence is in
the complete selected delta's after-payload. Same key and normalized body returns
the original persisted outcome without recapture, another AI call or expiry
extension, including after later revision/regeneration or review expiry. Changed
valid request bodies conflict. Existing failed-attempt replay, timeout, in-progress
and uncertain-commit recovery semantics are retained.

Known generation/validation/conflict failures release the hold. A saved ready
preview retains its successful unit after expiry; no credit/payment policy changes.
Unknown ready/commit outcomes retain durable identity for same-key recovery;
tests verify rollback and expired-hold recovery without blind regeneration.
The current real admission adapter still requires the existing 900-second policy.

## Errors, access and release boundaries

Shared errors retain `{error,message,requestId,retry,details}`, no-store/Cookie
variation, established session/ownership/Origin/CORS checks and existing precedence.

| Case | HTTP / code / retry |
| --- | --- |
| Missing/unverified generation | 409 artifact_not_ready / none |
| Invalid editing base | 409 invalid_base_artifact / none |
| Stale base | 409 artifact_stale / refresh_map |
| Selected head/binding replacement | 409 artifact_conflict / refresh_map |
| Canonical advance | 409 revision_conflict / refresh_map |
| Invalid candidate / semantic no-op | 422 change_not_valid / new_preview; 422 no_changes / new_preview |
| Invalid structured generation / timeout | 502 change_generation_failed; 504 generation_timeout; new_preview |
| Daily allowance / global capacity | 429 daily_limit_exceeded / none; 503 capacity_exceeded / same_request |

Refresh includes canonical map and the selected tracked artifact. No new error
format/code, quota Retry-After requirement or generation conflict rename exists.
Only preview_in_progress retains its existing Retry-After:2. Four schema artifact
errors use fixed artifact-neutral text; all existing API messages remain exact.
No prompts, private names, raw internal evidence or driver errors enter failures.

`availability.ts` and `localBrowserTesting.ts` are unchanged: hosted release is
blocked, and the loopback browser allowlist still includes only Overview,
Architecture and Tech Stack. Default HTTP callers cannot use these new modes,
even with local testing flags. Tests inject availability only inside isolated
mock HTTP fixtures. No gate, environment or deployment setting was expanded.

Schema Apply and Reject explicitly return existing 422 unsupported_scope after
authorization/proposal-base matching, before expiry or terminal/revision/artifact
writes. Even injected engine callers cannot accidentally use S4K's API commit
path. R8 creates proposals only: no artifact generation, provenance attachment,
map timestamp/revision update, history, Apply receipt, SQL or Mongo execution.

## Actual verification

Final focused command (85 R8 tests/subtests plus the unchanged S4K B5 fixture):

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern="R8|S4K B5 frontend fixtures" tests/changes/overview-preview-apply.test.mjs tests/changes/provider-admission.test.mjs
```

**86 passed, 0 failed/skipped/cancelled; exit 0.** R8-only focused verification
also passed all 85 before the final compatibility-specific message adjustment;
the final command above rechecks all of them against the completed source.

Final regression command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

**1297 passed, 0 failed, 2 skipped, 0 cancelled; 1299 tests total; exit 0.**
This includes all 111 R7 cases, R1–R6/S5/B1 races/export regressions, S4K validation,
Preview/Apply/Reject/history/response fixtures, S4I/S4J and existing provider,
authorization, allowance and revision coverage. The two optional S4I/S4J isolated
PostgreSQL tests were skipped without a configured isolated target; no native
test is counted as a pass. The fixed-port local-browser-mode fixture was excluded
by name; new release-gate tests use synthetic requests and HTTP fixtures bind
ephemeral ports only. No manual browser test or backend service was started.

| Other final command | Actual result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `git diff --check` | PASS, exit 0; existing LF/CRLF notices only. |

Tests cover populated/empty bases, old fresh sources, opaque joins and canonical
additions, nested metadata, actual factory/provider dispatch, strict operations,
invalid legacy bases, no-ops, fixed safe HTTP errors, ordering/complete diffs,
controlled revision/head/source/cross-mode races, immutable replay/expiry,
concurrent allowance holds, uncertain commits, ready/accounting rollback,
deterministic review content, unchanged user gates and Apply/Reject denial.
Providers, SDK transports and database transactions are mocked. Tests ran outside
the sandbox with approval for the established Windows tsx startup limitation.

Two new accounting rollback subtests initially injected an unused legacy hook
(81 passed / 4 failed including parent failures in an 85-test run). Pointing the
test at the actual daily ledger's usage-write failure hook corrected the fixture;
no accounting implementation changed. The first expanded regression then found
one real compatibility deviation: global generic error wording broke the exact
S4K fixture (1296 passed / 1 failed / 2 skipped). The scoped serializer restored
all original API wording instead of rewriting accepted fixtures. Final runs pass.

## Preservation and remaining verification

Captured SHA-256 baselines for 63 pre-existing modified/untracked files. **54 are
byte-identical**; the nine intended source/test extensions are listed above.
`src/routes/changes.ts` was previously clean and has only the scoped error-context
change. This report is the only new project file. Frozen documents, R1–R6 source,
CAS tests, fixtures, migration/configuration files and unrelated work remain
unchanged. Branch/HEAD and the empty index are preserved; nothing was committed
or pushed. Temporary test output is retained outside the project.

Native PostgreSQL lock visibility/order, transaction atomicity, concurrent writers,
real JSONB/proposal round trips and usage persistence still require separately
authorized isolated verification. R6's required native CAS evidence remains open.
R1–R5 native SQL/Mongo fidelity/limits and frontend integration also remain open.
Mocked interleavings and SQL inspection do not establish native behavior.

R9 must revalidate saved operations/candidate/delta and exact source evidence,
preserve raw JSONB extensions/numeric tokens, and implement atomic publication,
receipts and terminal races. R10 mixed history remains separate. No frontend code,
database/service operation, migration, live provider, restart, activation or
deployment occurred. All required views and explicit release approval remain
prerequisites. **Stop for independent R8 review; do not automatically begin R9.**
