# README R6 — Shared Preview and deterministic source reaffirmation

Date: December 2, 2026. Authority: frozen README contract Sections 16–17.
This report covers bounded backend implementation and mocked offline verification.
**Final verdict: R6 COMPLETE for the authorized offline stage.** User access,
publication, native verification, frontend integration and deployment remain closed.

## 1. Recovery and actual interruption

Recovery used the local source, frozen contract, R3/R4/R5 reports, original
pre-R6 inventory and Temp logs. It did not restart the implementation or infer
repository damage from the remote conversation-compaction connection error.
No R6 handoff existed. The README Preview implementation, 67 focused tests and
source-transition evidence were already present. The saved focused-final log
confirmed 67 passes, zero failures/skips. Final recovery reran those tests.

The original `mappr-readme-r6-combined.log` contains a completed failed run:
**2,033 passed, 1 failed, 5 skipped; 2,039 total; exit 1**. Its actual failure was
module initialization in `tests/auth/map-edit-authorization.test.mjs`:

```text
SyntaxError: The requested module '../artifacts/provenance.js'
does not provide an export named 'readmeProtection'
```

The new participant is imported by the shared engine even while README access is
disabled. This existing authorization suite intentionally mocks S5 provenance;
its mock omitted `readmeProtection` and `storedArtifacts`. The worker failed
before its authorization assertions ran. It was not a failed owner assertion,
native database failure, fixture checksum failure or proof of repository damage.

The narrow correction adds those two named mock exports, both throwing if called
outside the suite's intended S2 authorization/legacy fixture. It does not replace
real provenance in the R6 tests or change authorization/application behavior.
These two lines had been saved by the latest interrupted recovery; this completion
verified them rather than duplicating them. The authorization rerun passes all
52 tests, including the unchanged concealed-404 cases. The corrected combined
run registers those tests normally and passes as recorded in Section 11.

One recovery inspection also exited 1 because a parent-directory AGENTS.md search
was denied access to `C:/Users/HomePC`. That command is separate from the failed
test run. No applicable repository AGENTS.md was found in accessible project
instructions. No destructive Git recovery or persistent Git configuration change
was used.

## 2. Exact R6 file inventory

These are R6 changes relative to the recovered original pre-R6 baseline, not all
files shown by the pre-existing dirty Git status:

| File | R6 responsibility |
| --- | --- |
| `src/services/changes/engine.ts` | Scoped Preview dispatch/host adapter, constructor-only offline enablement and explicit rejection of unfinished README Apply/Reject dispatch. |
| `src/services/changes/provider.ts` | README structured-operation provider using existing scoped provider lifecycle. |
| `src/services/changes/errors.ts` | README artifact wording and the approved scoped reaffirmation request-cap message; existing status/retry envelopes preserved. |
| `src/services/changes/readmePreviewPolicy.ts` | New strict request, intent/processor/policy identities, fixed summary/warnings and approved source projection. |
| `src/services/changes/readmePreview.ts` | New scoped participant: capture, readiness, replay, exact projection, AI path and deterministic atomic admission/ready path. |
| `tests/changes/overview-preview-apply.test.mjs` | Extend existing transaction/SQL simulator and register the focused README cases. |
| `tests/changes/readme-preview-cases.mjs` | New 67 focused tests, controlled barriers and actual mocked HTTP assertions. |
| `tests/changes/db-schema-bundle-integrity.test.mjs` | Validate the explicitly pinned shared-engine source transition without replacing historical transferred files. |
| `tests/changes/db-schema-conformance.test.mjs` | Same explicit source-transition validation; historical response/conformance evidence remains unchanged. |
| `tests/fixtures/readme-r6-source-transition.json` | New version-1 implementation checksum inventory and exact engine before/after transition; nativeEvidence:false. |
| `tests/fixtures/readme-r6-source-transition.mjs` | New strict transition verifier; all unrelated historical entries keep their original checksums. |
| `tests/auth/map-edit-authorization.test.mjs` | Two fail-fast exports in the isolated S2 mock, resolving the recovered worker startup failure. |
| This report | Added during final completion. |

The first eleven paths were already R6 work before final recovery. The two-export
authorization correction was saved during the subsequent interrupted recovery.
This final completion changes no production code. It explicitly includes rejected
proposals in the existing synthetic no-refund/replay test vectors and adds the
handoff. No route, canonical schema, migration, availability configuration,
R3 evidence resolver, R4 generator/renderer or R5 pure validator was changed.

## 3. Shared lifecycle and release isolation

`ChangeEngine.preview` delegates the readme/null context to `previewReadme` using
the existing parent-map transaction, owner lock, coherent canonical reader,
proposal store, deadline and failure/admission infrastructure. The URL remains
POST `/maps/:id/changes/preview`; no competing proposal lifecycle is introduced.

The new constructor dependency `readmePreview:true` is an offline injection point.
The production factory never enables it; default README Preview returns
feature_disabled and existing route/release interlocks remain intact. There is
no new environment activation flag. README Apply and Reject are explicitly
unsupported, including proposals identifiable through saved context/private
evidence. This stage publishes no README artifact, revision, event or receipt.

`parseReadmePreviewRequest` uses the R5 own-property guard. Only the normal shared
request fields and README-only optional literal readmeIntent:reaffirm_source are
accepted. Context must be readme/null with no extra fields. Intent omission is
normal edit_content in returned protocol identity; explicit edit_content and
other supplied intent values are invalid. Reaffirmation requires the frozen
literal instruction after established trimming. Other scopes do not inherit
README intent, schema, stale-base eligibility or free accounting.

## 4. Authorized exact base and readiness

`captureReadmePreviewBase` runs inside the bounded authorized map transaction,
using the R3 row locks, retained generation reads, protection resolver and
authoritative selected-head resolution. It captures canonical R/raw source,
original G/V/S, complete exact saved record/source text, recorded source/payload
fingerprints and generator/policy, current fingerprint/policy/generator, head and
current-slot tokens, protection state/evidence token and observed stale reason.
The original source revision is read from server-owned map_versions SQL text.

R5 `validateReadmeEditingBase` verifies original source/payload/provenance,
including recorded old generator policies. Verified fresh, source_changed and
generator_changed bases are eligible, including generated-empty content. Missing
generation/source-unknown legacy remains ineligible. Corruption is not repaired.
Protection failures fail closed; no older convenient fresh row is selected over
the reviewed head. Client request fields supply none of this authority.

The AI path releases its transaction/connection before provider work. Before
ready settlement it reacquires map → proposal → README locks and checks original
request, policy/processor, R, exact canonical text, source, selected generation,
head, slot and protection. Revision advancement conflicts even with equal JSON
or source A→B→A reversion. Selected-head/slot replacement conflicts. Same-revision
optional API/schema/ADR support regeneration alone is not a prose-input conflict.
No database lock spans an external AI window.

## 5. AI content Preview and exact candidate

`createReadmeProvider` reuses scopedProvider structured validation, cancellation,
redacted errors, correction handling and bounded deadline. Its prompt contains
only approved canonical meta/product.summary/features/techStack/architecture/
developmentPlan, known editable overview/steps and original zero-based indices.
Unknown retained step metadata is excluded from the provider input.

Only R5 strict set_field operations are accepted. Server construction applies
sourceIndices to exact original objects, preserves nested extensions/numbers,
and creates the complete candidate/diff. Unknown own __proto__, unsupported
fields, mixed changes, redundant operations and semantic no-ops are rejected.
No provider-authored diff or summary is authoritative. A fixed safe private
summary and server warnings describe the proposal; setup is not certified.

The normal branch uses the existing real Preview admission adapter. Successful
ready settlement consumes one existing AI unit; replay does not consume another.
Provider failure/no-op/deadline and uncertain settlement retain shared cleanup
semantics. Real-adapter mocked tests verify usage/attempt outcomes, not only
method-call spies. No new discount/refund policy is introduced.

Exact JSON helpers hydrate request/Preview/receipt evidence from SQL ::text and
check driver consistency. Fixed literal JSONB projection independently verifies
the reconstructed candidate and obtains its persisted candidate fingerprint.
Complete candidate content is retained in diff.readme.after with its full before
and original private raw evidence. Numbers remain JSON numbers; no public BigInt,
numeric strings, global parser changes or unchecked raw interpolation is added.
Object-key/exponent lexical normalization by JSONB is distinct from numeric meaning.
Actual HTTP raw-text tests preserve distinct large values and precise nested
numbers on first Preview and original replay. Ordinary frontend JSON parsing can
still round those numbers and is not exact approval evidence.

## 6. Immutable ready proposal, replay and uncertainty

Ready uses the frozen version-1 201 response: original map/proposal/base/context,
createdAt/expiresAt, canonical operations, complete SystemDiff.readme,
affectedSections:[readme], baseArtifact, protection, normalized readmeIntent,
fixed summary/warnings, artifact impacts and proposed-revision snapshot context.
The inventory is the original hypothetical R+1 inventory, not a claim that the
candidate is already published or that the old stale artifact became fresh.

Private request evidence and candidate fingerprint bind the exact original
source, saved record, selected head/slot/protection, policy and processor. Replay
revalidates the immutable request digest and saved evidence, independently reruns
R5 construction, validates complete response keys/diff/operations/warnings/impact
shape and projected candidate fingerprint, and returns the original saved result.
It does not recapture current heads, extend expiry, rebase or call AI again.

Same actor/map/key with a changed normalized body or intent is key reuse. Ready
replay remains the original 201 with Idempotency-Replayed:true even after later
revision/head changes or expiry; it is not current Apply authority. Expiry is
900 seconds from original ready time. Failed/generating content requests retain
shared in-progress/timeout and terminal behavior. Persisted processor/intent
forgeries fail obsolete and cannot gain deterministic accounting.

Lost ready-COMMIT acknowledgments recover through the original key/body without
new AI or charge. If ready did not commit, original generating evidence remains
until established timeout recovery rather than inventing a saved success. The
tests simulate both rollback and committed-but-unacknowledged outcomes; they do
not prove native network/COMMIT behavior.

## 7. Deterministic reaffirmation and zero AI units

Only explicit reaffirm_source plus exactly
`Reaffirm the unchanged README against the current project sources.` enters the
deterministic path. The server creates the singleton reaffirm_source/readme
operation. It requires the selected verified stale source_changed or
generator_changed base; fresh content returns no_changes. A normal AI no-op is
never upgraded into reaffirmation.

R5 produces equal complete before/after payloads, empty content changedFields
and added/removed/changed/positions, sourceReaffirmed:true and exact server-owned
sourceReview. The latter binds original revision/hash/generator and reviewed
current R/hash/generator plus observed stale reason. hasChanges refers only to
future provenance publication. Preview approves/rebinds nothing.

The processor is readme-reaffirmation:deterministic-v1. This branch never calls
AI admission recovery/configuration/reserve/ready/failed, provider, attempt/hold
creation or successful generation usage settlement. The immutable identity and
intent are validated together on replay. Tests install throwing AI-admission
methods, inspect real mocked usage/attempt rows, and exhaust global AI capacity:
eligible deterministic requests remain independent while content Preview still
obeys AI limits and both paths retain release gates.

The summary is exactly `Reaffirm the README source without changing its content.`
A server warning states `No AI was called. Setup instructions were not
operationally verified.` No execution, architectural approval or source binding
is claimed from Preview.

## 8. Database-clock request caps and atomic ready insertion

After map/proposal/README selection and stale validation, the transaction takes
the dedicated actor advisory lock namespace mappr:readme:reaffirmation:v1.
It does not reuse AI budget keys or lock other maps. A fresh subsequent SQL
statement materializes clock_timestamp() and counts retained deterministic
proposals in `(now−60 seconds,now]`: actor/map maximum 5 and actor maximum 20.
All retained states count; Apply/Reject/expiry do not refund. Same-key replay
occurs before admission and inserts nothing. Invalid/no-op/rolled-back work
leaves no counted committed proposal.

The exact PostgreSQL clock text is passed directly to the timestamptz insert;
lease +180 seconds and ready expiry +900 seconds are computed in SQL. Admission
keys are not rebuilt from a millisecond Date. Existing public ready dates retain
their established ISO serialization. Count validation fails closed.

Exhaustion is 429 attempt_limit_exceeded, retry:none, details:{}, with exactly
`Too many README source-review requests. Try again later.` No new Retry-After
requirement or global AI limit change is introduced. The full ready proposal is
inserted and validated in the same transaction as the count, with no durable
generating state, AI ledger transition or partial deterministic draft.

Controlled tests cover both boundaries, all-state counting, exact rolling-window
edge, cross-map actor-lock contention, concurrent same/distinct keys, rollback
and uncertain COMMIT. Different keys can have distinct ready proposals at one
base; R7 must later enforce a single publication winner.

## 9. Authorization, privacy and compatibility

Existing established owner session, Origin, UUID/idempotency, body/instruction,
revision readiness, no-store/Vary Cookie and release checks are preserved. The
existing owner middleware deliberately conceals invalid/non-owned map probes
with 404; direct engine input validation still rejects malformed UUIDs. Scoped
errors use fixed messages and expose no private captured evidence/provider text.

R3/R4/R5 source, frozen contract/reports and existing transferred fixtures remain
byte-identical. Tests exercise strict publication CAS, sticky/stale reviewed head,
protected legacy POST409, source reversion, exact legacy metadata, current-only
export, summary grounding, readme:hybrid-v1, readme-render:v2, own-key strictness
and historical-diff reconstruction. The combined suite also covers S5, S4K,
DB Schema R1–R10, ADR D1–D3B, canonical domains, quotas, authorization and existing
README/Environment Variables/Deployment behavior. Canonical data is unchanged
by Preview. No other publisher/dependency policy is changed.

## 10. Fixture evidence and source pins

HTTP assertions use implemented handlers over the existing mocked SQL/provider
boundaries, including actual response text and replay headers. They are distinct
from pure validators and synthetic staged future-R7 committed review fixtures.
No real reviewed publication or complete R8 transfer bundle is claimed.

The original DB Schema reference manifest pins the pre-R6 shared engine. Extending
that engine necessarily changes its bytes. The new R6 source-transition manifest
records exactly one old/new engine entry and pins all five R6 implementation
files. Its verifier requires the exact original entry, explicit path allowlist,
current bytes/SHA-256 and normalized-LF hash; every other transferred entry keeps
its original checksum. The old engine hash also matches the original pre-R6
preservation baseline. Both existing integrity/conformance suites validate this
declared transition. No historical checksum/capture was overwritten, wildcarded
or accepted without a replacement source pin.

## 11. Executed offline verification

Node v24.14.1. Tests use the established outside-sandbox workaround for the earlier
Windows tsx uv_os_get_passwd startup defect. The recovered combined failure above
was independently diagnosed and is not attributed to that workaround. Native
test configurations and fixture-writing flags were cleared for combined testing.

| Command | Final actual result |
| --- | --- |
| `node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='README R6' tests/changes/overview-preview-apply.test.mjs` | 67 passed, 0 failed/skipped; exit 0. |
| `node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='README R[345]' tests/changes/readme-changes.test.mjs tests/artifacts/readme-generation.test.mjs tests/artifacts/artifact-safety.test.mjs` | 261 passed, 0 failed/skipped; exit 0. |
| `node --experimental-test-module-mocks --import tsx --test --test-reporter=tap tests/auth/map-edit-authorization.test.mjs` | 52 passed, 0 failed/skipped; exit 0 after the two-export mock correction. |
| `node node_modules/typescript/bin/tsc --noEmit` | Passed on final source, exit 0. |
| `npm.cmd run build` | Passed, exit 0 (production tsc build). |
| Lint | Unavailable: package.json has no configured lint script; not passed. |
| `git -c core.safecrlf=false diff --check` | Passed, exit 0. |
| Explicit new/changed-file whitespace, final newline and report-fence checks | Passed, exit 0. |
| Source-transition verifier and original fixture SHA-256 checks | Passed; original transferred files unchanged. |

Combined command:

```powershell
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/changes/readme-changes.test.mjs tests/artifacts/readme-generation.test.mjs tests/artifacts/adr-derived.test.mjs tests/artifacts/adr-history.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/schema-json.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/changes/architecture-changes.test.mjs tests/changes/tech-stack-changes.test.mjs tests/changes/database-changes.test.mjs tests/changes/daily-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

**2,085 passed, 0 failed, 5 skipped; 2,090 total; exit 0.** Five optional isolated
PostgreSQL projection tests for Architecture, Database, Design System, Development
Plan and Tech Stack were skipped, not counted as passes. Focused/authorization
counts overlap this suite and must not be added to it. The established browser
mode case is excluded; no browser test or production service was run.

Cleared flags: MAPPR_S4F/S4G/S4H/S4I/S4J_PG_TEST_CONFIG,
MAPPR_S4K_WRITE_FIXTURES, MAPPR_DB_SCHEMA_WRITE_FIXTURES and
MAPPR_ADR_HISTORY_WRITE_FIXTURES. Recovery logs are retained in Temp:
mappr-readme-r6-auth-recovery.log, focused-final-recovery.log, r3-r5-recovery.log,
combined-final.log, typescript-recovery.log and build-recovery.log, each with
the mappr-readme-r6- prefix. The focused/combined final runs include the explicit
rejected-state vectors; earlier recovery-success logs are also retained.
Original failed combined/focused logs remain intact.
The old focused-final and R3–R5 logs were verified, not treated as substitutes
for the final reruns. Earlier reported test-input corrections are not hidden:
an exact-response expectation had used lossy JSON.parse, and an invalid-map HTTP
expectation had incorrectly required 400 instead of established concealed 404.
The final tests retain exact-value and direct-engine UUID assertions.

## 12. Original-baseline preservation

Recovered original Temp `mappr-readme-r6-preservation-baseline.json` inventories
272 existing backend and 285 existing frontend nonignored files, branches,
HEADs and staged contents. It was not replaced with a recovery baseline.

- Backend: **265 of 272 original files byte-identical**; exactly the seven existing
  source/test paths in Section 2 differ. No original path is missing. The six new
  paths are the two Preview modules, test helper, two transition assets and report.
- All **33 original backend fixture files** remain byte-identical, including
  S4K/DB Schema/ADR response captures, raw numeric fixtures, historical manifest
  and synthetic R3 review evidence. Frozen README contract and R3/R4/R5 reports
  remain byte-identical. No configuration, migration or release flag changed.
- Frontend: **285 of 285 original files byte-identical**, including seven fixtures;
  zero added/missing/changed paths.
- Backend remains main at `0866be45f221cd5579e1f252f582884538a9a850`; frontend
  remains main at `b6cf06ddc5936566c4bd98fc507d8771d01fd98e`. Both staged indexes
  remain empty. Frontend Git uses command-scoped safe.directory only.

Final comparison is retained in Temp as mappr-readme-r6-preservation-final.json.
The inventory covers nonignored project files and staged contents, not ignored
build output or a retrospective byte hash of Git's index file. No reset, clean,
restore, checkout, rebase, commit, push, activation or deployment occurred.

## 13. Limitations, blockers and next authorized stages

No contract contradiction or migration blocker was found for this bounded stage.
Native PostgreSQL exact JSONB normalization/projection, parameter types, retention,
constraints/RLS, admission-lock namespace/ordering, fresh-statement visibility,
multiworker 5/20 enforcement, performance, atomicity and uncertain COMMIT remain
unverified. SQL simulation is not proof of database locks or durability.
Live-provider factual/operational correctness and browser/mobile/E2E behavior are
also unverified. Setup instructions have not been executed or certified.

R7 must separately implement independent original-evidence reconstruction,
atomic Apply/Reject/publication, event/receipt/protection validation and replay;
the current stage only creates reviewable ready proposals. R8 must implement
owner history, public-summary/diff privacy and the complete fixture handoff.
R9 must implement scoped frontend review/private state and composite exports.
Native/browser gates, ADR D4, unmounted Database Schema P3 and all-view explicit
release authorization remain mandatory. No later stage starts automatically.

**Final verdict: R6 COMPLETE for bounded offline backend review. Stop for
independent review; no user editing enablement or deployment is authorized.**
