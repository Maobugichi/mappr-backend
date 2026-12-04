# S4K B5 backend contract verification and frontend handoff

2026-11-15. **PASS WITH LIMITATIONS.** Backend application support is implemented
and offline-verified. Frontend S4K integration remains pending; no frontend source
was available or changed. Real PostgreSQL execution/concurrency remains
unverified. Deployment and activation remain unauthorized.

## 1. Resumed state and scope

Branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`; index empty.
Existing S4I/S4J and B1–B4 working changes were preserved. No applicable ancestor
or repository AGENTS.md was found, including hidden-file inspection.

Before interruption, B5 inspected Git, B3/B4 reports, frontend handoff, HTTP
middleware/routes, shared engine/validators, S5 readers/publication, migrations
014/015 and quota/transaction code. No B5 files or code changes had been made.
After resuming, completed the SQL/constraint review, captured reusable fixtures,
added one offline fixture-regression test and ran the final checks below.

Only these files were added/changed **by B5**:

| File | Purpose |
| --- | --- |
| `BACKEND_S4K_B5_FRONTEND_HANDOFF.md` | Verified contract, findings and later PostgreSQL plan. |
| `tests/fixtures/s4k-contract.json` | 35 complete synthetic request/response captures. |
| `tests/changes/overview-preview-apply.test.mjs` | One B5 fixture-capture/compatibility test and filesystem writer import; ordinary runs compare rather than rewrite fixtures. |

No application files, migrations, prior reports, README/redesign material or
dependencies changed in B5. Separate B1/B2 reports and
`MAPPR_S4K_RECONCILED_API_CONTRACT.md` were absent; their actual source/tests,
available frontend handoff and accepted conversation contract were inspected.

## 2. Entry points, authorization and activation

All mutations use credentialed JSON and the existing established signed anonymous
owner session. `Origin` must match configured `FRONTEND_ORIGIN` for browser
requests; originless CLI requests without browser metadata retain existing
compatibility. The client cannot supply its owner identity. Shared reads remain
public; stale inspection requires the established current owner. Cookie behavior
remains HttpOnly, SameSite=Lax, Secure in production. Use existing credentialed
transport; do not assume it solves unrelated cross-site cookie restrictions.

```http
POST /maps/:id/changes/preview
Content-Type: application/json
Idempotency-Key: <fresh UUID for a new request>
```

```json
{
  "instruction": "Change the orders endpoint response",
  "context": {"activeView":"api_contract","selectedTarget":null},
  "expectedBaseRevision": 8
}
```

The UI view identifier `api-contract` must map explicitly to API context
`api_contract`. Whole-contract null target only; endpoint selection is display
state, not write identity. Strict requests reject extra keys. Existing limits
remain 100 KB JSON bodies and trimmed 1–2000-character instructions; revisions
are integers 1–2147483647. B2 introduces no further endpoint/collection ceilings.

```http
POST /maps/:id/changes/:proposalId/apply
Content-Type: application/json
```

```json
{"approved":true,"expectedBaseRevision":8}
```

```http
POST /maps/:id/changes/:proposalId/reject
Content-Type: application/json
```

```json
{"rejected":true,"expectedBaseRevision":8}
```

Apply/Reject need no new idempotency key and accept no client operations/artifact
body. Shared CORS permits requested headers and exposes Date,
Idempotency-Replayed, Retry-After and existing S5 identity headers. Change responses
use `Cache-Control:no-store` and vary on Cookie.

**Implementation is not activation:** the default router still requires the
existing changes/revision flags, then fails its hosted release interlock.
The local browser allowlist still covers only Overview/Architecture/Tech Stack.
S4K tests inject availability at the router boundary while retaining real
authorization middleware and engine behavior. Neither gate was expanded.

## 3. Complete wire envelopes

These are structural contracts; complete JSON examples, including every empty
canonical diff section, are in [the fixture bundle](tests/fixtures/s4k-contract.json).
Types refer to the actual `MapprSystem`, `SystemDiff` and API structures in source.
No `MapprSystem.apiContract` field exists.

```ts
type BaseArtifact = {
  artifactType: 'api_contract'; version: number;
  generationId: string; sourceRevision: number;
};
type Warning = { code: string; message: string; sections: string[] };
type ApiPayload = { endpoints: CompleteEndpoint[] };
type ApiDelta = {
  before: ApiPayload; after: ApiPayload;
  endpoints: {
    added: CompleteEndpoint[]; removed: CompleteEndpoint[];
    changed: {
      before: CompleteEndpoint; after: CompleteEndpoint;
      changedFields: EndpointProperty[];
    }[];
  };
};
type ReadyPreview = {
  contractVersion: 1; mapId: string; proposalId: string; status: 'ready';
  baseRevision: number;
  context: { activeView: 'api_contract'; selectedTarget: null };
  createdAt: string; expiresAt: string; summary: string;
  operations: ApiOperation[]; diff: SystemDiff & { apiContract: ApiDelta };
  affectedSections: ['apiContract']; baseArtifact: BaseArtifact;
  warnings: Warning[];
  artifactImpacts: {
    artifactType: ArtifactType; action: 'retain' | 'invalidate' | 'none'; reason: FreshnessReason;
  }[];
  artifactImpactsContext: {
    asOfRevision: number; semantics: 'proposed_revision_snapshot';
  };
};
type Applied = {
  contractVersion: 1; mapId: string; proposalId: string; status: 'applied';
  previousRevision: number; revision: number; version: number; appliedAt: string;
  summary: string; data: MapprSystem;
  diff: SystemDiff & { apiContract: ApiDelta };
  affectedSections: ['apiContract']; baseArtifact: BaseArtifact;
  apiContract: TrackedApiContract; warnings: Warning[];
  artifactFreshness: Record<ArtifactType, InventoryFreshness>;
  artifactFreshnessContext: {
    asOfRevision: number; semantics: 'transaction_snapshot';
  };
};
type Rejected = {
  contractVersion: 1; mapId: string; proposalId: string; status: 'rejected';
  baseRevision: number; rejectedAt: string;
};
```

Preview returns HTTP **201**, including successful replay. Its impact revision
is R+1, while its bound canonical base remains R. Canonical diff sections are
empty but `hasChanges:true` is established by the API delta. Summary and diff are
server-derived. No artifact is published by Preview.

Apply returns HTTP **200** with previousRevision R and revision/version R+1.
`data` is complete authoritative canonical data, unchanged by this scope. The
receipt's API endpoints equal the reviewed `diff.apiContract.after.endpoints`,
including preserved raw extras. Reject returns HTTP **200**, never 204.

```ts
type SourceMetadata = {
  currentRevision: number; sourceRevision: number | null;
  generationId: string | null; sourceFingerprint: string | null;
  generatorVersion: string | null; publishedAt: string | null;
};
type InventoryFreshness = SourceMetadata & {
  status: 'fresh' | 'stale' | 'missing'; reason: FreshnessReason;
};
type TrackedApiContract = SourceMetadata & {
  mapId: string; version: number; endpoints: CompleteEndpoint[];
  createdAt: string; updatedAt: string;
  freshness: { status: 'fresh' | 'stale'; reason: FreshnessReason };
  isCurrent: boolean; inspectionOnly: boolean; readMode: 'tracked';
};
type FreshnessReason = 'inputs_unchanged' | 'source_changed' | 'generator_changed'
  | 'payload_changed' | 'provenance_unknown' | 'not_generated';
type ArtifactType = 'api_contract' | 'relational_schema' | 'document_schema'
  | 'readme' | 'adrs' | 'env_vars' | 'deployment' | 'critique' | 'requirements' | 'traceability';
```

Apply's committed API record requires positive source/current revisions R+1,
new non-null generation UUID, fresh/`inputs_unchanged`, `isCurrent:true`,
`inspectionOnly:false`, `readMode:"tracked"`. Missing inventory entries have
nullable source metadata. **Inventory uses top-level status/reason; tracked
records use nested freshness.** Source fingerprint is opaque canonical-input
identity, not a payload hash. Public records do not expose origin/parent UUID;
those are retained privately in generation/history evidence.

## 4. Endpoint operations, validation and semantic comparison

```ts
type EndpointProperty = 'id' | 'method' | 'path' | 'summary' | 'featureIds'
  | 'entityIds' | 'access' | 'queryParams' | 'bodyFields' | 'successStatus'
  | 'responseFields' | 'errors';
type Field = { name: string; type: 'string' | 'integer' | 'number' | 'boolean'
  | 'uuid' | 'datetime' | 'array' | 'object'; required: boolean };
type EndpointValue = {
  id: string; method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string; summary: string; featureIds: string[]; entityIds: string[];
  access: 'public' | 'authenticated'; queryParams: Field[]; bodyFields: Field[];
  successStatus: number; responseFields: Field[];
  errors: { status: number; description: string }[];
};
type ApiOperation =
  | { op: 'upsert_item'; collection: 'apiContract.endpoints'; value: EndpointValue }
  | { op: 'remove_item'; collection: 'apiContract.endpoints'; key: string };
```

`CompleteEndpoint` is EndpointValue retaining existing JSON extensions at the
endpoint, field and error levels. Operations contain only declared editable
properties; complete snapshots retain extensions. IDs are nonblank, unique,
case-sensitive and stable on updates. Renames require removal/addition; duplicate
touches collide. Existing ordering is retained unless an explicit changed value
supplies ordering; additions append. Reorder-only proposals are rejected.

Routes begin `/` and reject origins, `//`, queries, fragments, whitespace/control
characters, backslashes, bad percent escapes, colon parameters and malformed or
duplicate `{name}` placeholders. Literal case/slash spelling is preserved;
same-method placeholder-shape collisions are invalid. Different methods may
share a route. Fields have unique nonblank names per collection, required is
boolean, statuses are integer success 200–299/error 400–599, errors have unique
statuses/nonblank descriptions. References resolve exactly to captured canonical
feature/entity IDs; duplicate, dangling or ambiguous IDs fail. Empty endpoints
and reference arrays are valid. Summary remains a schema string, without a new
nonblank restriction or an invented length cap.

Semantic comparison keys endpoints by ID, fields by name, errors by status and
reference arrays by exact values. Only those collection-order differences are
ignored. Raw extra arrays retain meaningful ordering. `changedFields` contains
actual changed top-level declared properties in schema order; complete before
and after snapshots are retained. Unsupported nested schemas, pathParams,
examples/defaults/security fields or canonical changes cannot be proposed.
Invalid legacy bases are rejected for editing without filtering, repair or
changed read/generation behavior.

## 5. Canonical/artifact capture, persistence and replay

Before AI, the engine owner-locks the map, verifies coherent R/history, locks API
rows, resolves the tracked head across all slots, and requires verified fresh
provenance, valid UUID and B2-valid content. Version/sourceRevision may be less
than R when inputs are unchanged. It persists the normalized request/hash,
canonical snapshot/fingerprint and exact raw artifact/provenance/token binding
in server-only proposal evidence. All locks/connections are released during AI.

Readiness rechecks map/proposal/API locks and exact B1 head/content identity,
including cross-version replacement. It saves complete reviewed output and
settles the one-unit allowance in the same transaction. No public response
contains `_apiContract`, raw SQL record text or internal head tokens.

Apply lock order: **map → proposal → API rows**. Replay follows authorization and
original proposal-base matching, before expiry/current-state rejection. New Apply
revalidates B3 evidence/B2 candidate/delta and exact current B1 binding. One
transaction advances the counter/timestamp, copies unchanged `maps.data` into
R+1 history, publishes reviewed endpoints at R+1, saves/attaches new S5 lineage,
computes actual freshness, persists receipt and marks applied. No AI/quota work
occurs in Apply. Reject uses the same first two locks and cannot race to a second
terminal outcome; it does not touch map/artifact/usage.

Same Preview key/normalized body returns the original stored successful body,
even after Apply, rejection or expiry; a changed body conflicts. It does not
recapture or extend expiry. Failed attempts replay the durable error code/details
without AI; each HTTP error gets its own requestId. Pre-admission failures are
not durable proposals. Availability and daily recovery/configuration gates still
precede Preview replay.

Same-proposal Apply returns the original receipt after authorization/base checks,
even after expiry, later revision or regeneration. It never reconstructs old
metadata from current state. Recovery repeats the original key/body for Preview
or proposal/body for Apply/Reject. There is no new proposal GET endpoint.

Ready TTL is normally 900 seconds from readiness. The technical TTL parser is
configurable, but existing daily admission accepts only the approved 900-second
policy. Ready replays remain `status:"ready"` with old expiry; they are not proof
of present eligibility. New expired Apply yields 410. Reject preserves existing
rules: a still-ready row can be rejected after its timestamp passes, while an
already-marked-expired row is not ready. Applied Reject yields proposal_not_ready;
rejected Apply yields proposal_rejected. No new expiry policy was introduced.

Daily defaults are actor 2/global 200 successful generations, configurable by the
existing policy; failed-attempt defaults are actor 10/global 1000. Do not hardcode
these in UI. Successful ready Preview consumes one shared unit; failed generation
releases its hold but retains the attempt. Abandoned/expired/rejected ready
proposals retain the successful unit. Replay/Apply/Reject add no charge. The
internal operation name remains `overview_preview` for all shared views.

## 6. S5 reads, regeneration, exports and history

Use `GET /maps/:id/api-contract?freshness=tracked` for current output. Missing is
404; stale current reads are 409. Owner-only saved inspection uses
`?freshness=tracked&includeStale=true`; inspectable stale content is never an
editing/export base. Existing no-query legacy behavior is not current authority.

Publication uses `review_edit`, a new generation UUID and captured parent UUID;
version/sourceRevision become R+1, createdAt is preserved, updatedAt/publishedAt
are new. The canonical-input fingerprint is unchanged; the payload fingerprint
is recalculated and S5 actually verifies freshness. Other artifacts retain their
registered fingerprint-based status. No API-content dependency or automatic
README regeneration is invented.

Explicit `POST /maps/:id/api-contract` regeneration retains its old successful
HTTP-201 record shape and B1 errors (`artifact_source_changed` and
`artifact_publication_conflict`). It uses the same parent lock, revision check
and full cross-slot head/slot CAS. An older pending generation cannot supersede
the approved edit. Generation errors/record shapes are separate from change
proposal envelopes; always refetch tracked output after regeneration.

Existing backend current-only export guards remain intact. There is no dedicated
backend OpenAPI export route; frontend serialization must retain S5's existing
tracked-current verification and identity checks, never export a proposal or
inspection cache. Preserve frontend revision high-water/authority rules: an old
receipt must not overwrite newer canonical state, and revision equality alone
does not prove the current artifact generation. Retire old scopes and refetch
tracked API after Apply/recovery; receipt freshness describes its original commit.

`GET /maps/:id/versions` is unchanged: array of `{version,summary,createdAt}`.
`GET /maps/:id/diff?from=R&to=N` returns:

```ts
{
  mapId: string; from: number; to: number;
  diff: SystemDiff & { apiContract?: ApiDelta };
  apiContractEvents?: {
    revision: number; proposalId: string; baseArtifact: BaseArtifact; diff: ApiDelta;
  }[];
}
```

Recorded metadata contains full API before/after delta and private generation
bindings, validated against that historical row. One query reads both endpoints
and map-scoped events in `(from,to]`, ascending. Adjacent API edits expose
`diff.apiContract` and events; wider comparisons expose ordered events without a
fabricated net API diff. Events force hasChanges:true even if canonical data is
unchanged. Optional fields are absent for intervals with no API events.

**Directional limitation:** use ascending ranges for API history. Reverse
canonical comparisons remain accepted but return no API events and may show no
canonical change for an API-only interval. This is not a reverse artifact diff;
the frontend must normalize requested history bounds. Corrupt recorded events
fail closed with sanitized 500, not a reconstructed current snapshot.

## 7. Error and retry contract

Change errors are `{error,message,requestId,retry,details}`. Necessary S4K domain
errors are registered typed ChangeErrors, not unknown strings falling through
to generic 500. Unknown/native failures still intentionally use sanitized shared
500/503 handling; this is not proof against real PostgreSQL faults.

| HTTP | Code(s) | retry |
| --- | --- | --- |
| 400 | invalid_request | none |
| 401 / 403 / 404 | session_required / origin_not_allowed / not_found | none |
| 409 | artifact_not_ready, invalid_base_artifact | none |
| 409 | revision_conflict, artifact_conflict, artifact_stale | refresh_map |
| 409 | idempotency_key_reused, proposal_mismatch | none |
| 409 | preview_in_progress, proposal_not_ready | same_request |
| 409 | proposal_obsolete | new_preview |
| 410 | proposal_expired, proposal_rejected | new_preview |
| 413 | request_too_large | none |
| 422 | unsupported_scope | none |
| 422 | change_not_valid, no_changes | new_preview |
| 429 | daily_limit_exceeded, attempt_limit_exceeded | none |
| 502 | change_generation_failed | new_preview |
| 503 | capacity_exceeded, temporarily_unavailable | same_request |
| 503 | feature_disabled, revision_not_ready, preview_policy_not_configured | none |
| 504 | generation_timeout | new_preview |
| 500 | internal_error | same_request |

Capacity is **503**. Only preview_in_progress sets Retry-After:2 here; quota
errors do not require Retry-After. Successful replay sets
`Idempotency-Replayed:true`, but correctness cannot rely on that header.
Preview revision-conflict details contain expectedBaseRevision/currentRevision;
Apply also includes proposalId. Most artifact details are empty. Refresh both
map and tracked artifact on scope conflicts. A retry hint never authorizes
silently issuing a new key/proposal or regeneration after an uncertain commit.
Tracked GET and legacy generation errors retain their separate envelopes.

## 8. Reusable exact fixtures

Load [tests/fixtures/s4k-contract.json](tests/fixtures/s4k-contract.json), then select
`scenarios.find(s => s.name === name)`. Each entry has a method/path, sanitized
request headers/body and actual HTTP status, selected response headers and full
JSON body. There are no abbreviated payloads, private customers, real credentials
or internal proposal snapshots. IDs are synthetic generated UUIDs. Different
scenario groups reset the mock database; the bundle is not one continuous log.

| Representative scenario(s) | Evidence |
| --- | --- |
| preview_populated_add_update_remove | Complete populated before/after, all three endpoint delta kinds, old-but-fresh source revision, preserved extras and all registered impacts. |
| preview_generated_empty_base | Valid generated empty endpoints with an addition. |
| apply_complete_receipt / tracked_after_apply | Full unchanged canonical data, complete reviewed endpoints and S5 metadata/inventory. |
| reject_http_200_original_base / reject_terminal_replay | HTTP 200, original base after a later map revision, unchanged state, original terminal receipt. |
| preview_same_key_replay / preview_original_replay_after_apply_expiry | Identical successful body and original timestamps. |
| apply_original_receipt_replay_after_revision_regeneration_expiry | Identical R+1 receipt when current map has advanced again and API head differs. |
| history_adjacent_api / history_wide_two_recorded_events | Complete adjacent diff and ordered multiple events spanning independent regeneration. |
| history_legacy_no_api_events | Canonical-only shape without optional API fields. |
| preview_revision_conflict / apply_revision_conflict / apply_artifact_conflict | Exact shared conflict envelopes/details. |
| preview_base_missing / unverified / stale / invalid_legacy (same prefix) | Actual incompatible-base errors before generation. |
| preview_invalid_candidate / preview_no_op and their same_key_failure_replay variants | Strict candidate failure/no-op, one provider attempt, released hold and per-request error ID. |
| preview_daily_limit / preview_attempts_limit / preview_capacity_limit | 429/429/503 with no invented Retry-After. |
| preview_changed_body_conflict / apply_rejected_proposal / apply_expired | Request identity and terminal-state handling. |

Captures use actual app middleware/routers/engine, with injected availability,
mocked SQL and mocked provider only. Main replay fixtures simulate independent
regeneration with the established test fixture; separate B1/B4 tests execute the
actual publication helper against mocks for both race winners. Fingerprints in
these examples are opaque mock-derived values, not PostgreSQL hash evidence.

The new B5 test compares all fields/content/order/statuses against fresh captures,
normalizing only variable UUIDs, fingerprints and timestamps. Fixture rewriting
requires the explicit test-only `MAPPR_S4K_WRITE_FIXTURES=true`; ordinary runs do
not overwrite examples. There is no application flag or lifecycle change.

## 9. SQL/transaction review and minimal later PostgreSQL plan

| Evidence class | Established findings |
| --- | --- |
| Static source/SQL | READ COMMITTED is set before data reads; parent lock precedes proposal and ordered API-row locks; no transaction during AI; fixed SQL expressions and bound values; no maps.data assignment in API Apply; exact JSONB INSERT SELECT history; generation FK target exists before insertion; receipt persisted before commit; write-stage errors throw for full rollback. |
| Static schema | Baseline has unique map_versions/map+version and api_contracts/map+version. Migration 014 provides owner/key uniqueness, proposal/history links, one proposal/history row and applied R+1 constraints. Migration 015 supports review_edit, same-map generation attachment, source-revision FK and parent lineage. RLS backend access requires owner or appropriate grants/BYPASSRLS. No schema expansion is needed by this path. |
| Offline mocks | Both B1 race winners, cross-slot replacement, competing Apply, Apply/Reject, tampered state, staged failures, uncertain acknowledgment replay, exact raw-extension persistence intent, quotas and HTTP contracts pass. |
| Not verified | PostgreSQL parsing/execution and JSONB ordering/numeric fidelity; actual role/RLS permissions, immediate FK timing, native row/advisory locks/deadlocks/timeouts, real rollback/durability/commit-loss recovery. No current database configuration was inspected in B5. |

The fixed projection merges raw source extensions by endpoint ID, field name and
error status and preserves raw JSONB in history/receipt. Its mock is deliberately
not a SQL parser. Existing API slot collision causes whole-transaction rollback.
Previous generations remain archived even if later explicit regeneration updates
the current version slot. Participating writers share parent locking; this is
not protection against arbitrary privileged SQL that bypasses the protocol.

Preview quota locks are last (global then actor); Apply/Reject acquire none.
Per-map serialization avoids cycles among participating same-map operations;
native deadlock absence is not proven. Existing lock/statement timeouts are
3s/10s, not a total transaction deadline. Head selection uses existing S5
freshness/publication ordering; Apply verifies its new generation really resolves
as head, failing closed if it does not.

Minimal **separately authorized** PostgreSQL 17 verification:

1. Positively identify a new empty isolated local target, independent of all app
   URLs. Use synthetic records/roles and reviewed baseline/revision/014–016
   schema only; verify backend access and ordinary-client privacy.
2. Persist B3 evidence through actual JSONB round trips; exercise empty and
   populated old-source-fresh bases, key ordering and raw large numeric/nested
   extensions. Run the real fixed SQL projection and compare exact SQL values.
3. Execute Apply with a mocked provider and real transactions; verify one R+1,
   unchanged canonical text, exact artifact/delta/history/receipt, createdAt,
   lineage, payload/input hashes, source FK and S5 tracked freshness. Verify
   unrelated map/metadata/artifacts/usage remain unchanged.
4. Coordinate independent clients for both Apply/regeneration winners,
   same/cross-slot CAS, canonical advancement, competing Apply and Apply/Reject.
   Observe actual waiting/commit outcomes, timeout translation and absence of
   duplicate history/publications/usage.
5. Inject transaction failures at each write boundary and lost commit
   acknowledgments; verify all-or-nothing state and original same-proposal replay
   after later revisions/regeneration. Verify interval history across those
   regenerations and schema constraints/RLS under the intended role.

None of this plan was executed. It remains necessary **before activation**.

## 10. Verification commands and actual results

Fixture creation (offline, one test):

```powershell
$env:MAPPR_S4K_WRITE_FIXTURES='true'
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='S4K B5 frontend fixtures' tests/changes/overview-preview-apply.test.mjs
```

**1 passed, 0 failed, 0 skipped; exit 0.**

Final regression (fixture writing disabled; optional database checks explicitly
disabled in the child command environment):

```powershell
foreach ($scope in @('S4F','S4G','S4H','S4I','S4J')) { Set-Item -LiteralPath "Env:MAPPR_${scope}_PG_TEST_CONFIG" -Value '' }
$env:MAPPR_S4K_WRITE_FIXTURES='false'
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/changes/api-contract-changes.test.mjs tests/artifacts/artifact-safety.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/provider-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs tests/changes/daily-admission.test.mjs tests/changes/architecture-changes.test.mjs tests/changes/tech-stack-changes.test.mjs tests/changes/database-changes.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs
node node_modules/typescript/bin/tsc --noEmit
git diff --check
```

**777 passed, 0 failed, 5 skipped; exit 0. TypeScript PASS. Whitespace PASS.**
Five skips are optional PostgreSQL expression tests for Architecture, Tech Stack,
Database, Design System and Development Plan. B4 had run only the last two of
those pure-domain suites; the expanded selection explains the additional skips.
The fixed-port local-browser test was excluded by name; there were no manual
browser tests or application listeners. HTTP fixtures used ephemeral loopback
servers. No live DB, provider or hosted service was contacted. Build/deployment
and historical infrastructure suites were not repeated.

## 11. Source map, findings and next step

| Concern | Source/tests |
| --- | --- |
| Entry/auth/release | `src/app.ts`, `src/routes/changes.ts`, `src/schema/changeProposal.ts`, `src/middleware/{anonSession,mapEditAuthorization,mutationOrigin}.ts`, `src/services/changes/availability.ts`, `src/services/localBrowserTesting.ts` |
| Shared lifecycle/capture/commit | `src/services/changes/{engine,overview,artifacts,apiContractCommit}.ts` |
| Endpoint policy/delta/provider | `src/schema/apiContract.ts`, `src/services/changes/{apiContract,provider}.ts` |
| B1/S5 identity/publication/read/export | `src/services/artifacts/{provenance,registry}.ts`, `src/middleware/artifactReads.ts`, `src/routes/apiContract.ts` |
| Revision/history/SQL | `src/db/revisionTransaction.ts`, `src/services/{canonicalRevision,apiContractHistory,diff}.ts`, `src/routes/{maps,diff}.ts`, baseline and existing migrations 013–016 |
| Errors/allowance | `src/services/changes/{errors,dailyAdmission}.ts`, `src/services/{dailyAdmission,rateLimit}.ts` |
| Fixtures/regression | The twelve test files in the command above; `tests/fixtures/s4k-contract.json` |

No blocking contradiction or application fix was discovered in the accepted
forward S4K workflow. The directional history limitation, inherited Reject
expiry semantics, 900-second admission policy, per-request failure IDs and
inventory/record metadata distinction above must not be silently simplified.
JavaScript wire decoding retains ordinary numeric precision limits even though
raw JSONB preservation is designed into persistence; native verification is
still required. No B5 claim substitutes for PostgreSQL concurrency evidence.

No backend wire rename or new frontend endpoint is required. Frontend must add
the accepted scope mapping/types and API-aware controller, validate complete
reviewed deltas/receipts, preserve revision and generation authority, refetch
tracked output, and support optional history events. Existing shared editing
domains and S5 safeguards remain intact in the regression suite.

**Ready for frontend S4K implementation against the offline contract/fixtures.**
It remains unimplemented by this task and unverified in its separate repository.
Recommended next task: frontend integration with mocked contract tests using
this bundle. Separately authorize the minimal isolated PostgreSQL plan before
activation. Do not enable gates merely to integrate. No next stage was started.
