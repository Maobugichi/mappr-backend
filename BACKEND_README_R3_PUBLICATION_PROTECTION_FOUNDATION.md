# README R3 — Source, publication and customization protection foundation

Date: November 29, 2026. Contract authority: frozen README contract Sections 16–17.
This handoff covers backend implementation and mocked offline verification only.
No README editing, reaffirmation execution, reviewed publisher, history endpoint,
frontend integration or activation is introduced.

## 1. Interruption recovery

The original pre-R3 preservation inventory was recovered from Temp:
`mappr-readme-r3-preservation-baseline.json` (264 existing nonignored backend files).
The interrupted work was present; it had not rolled back. Before recovery it had
changed `src/middleware/artifactReads.ts`, `src/routes/readme.ts`,
`src/services/artifacts/provenance.ts`, `tests/artifacts/artifact-safety.test.mjs`
and `tests/changes/overview-preview-apply.test.mjs`, and added
`src/services/artifacts/readmeEvidence.ts` and
`tests/fixtures/readme-review-evidence.mjs`. No R3 handoff existed.

The prior execution had implemented initial CAS/protection/source helpers and
started a synthetic committed-review fixture. Test success was not assumed.
Recovery completed evidence consistency checks, race/corruption/HTTP tests and
verification. It repaired fixture construction, strengthened policy binding and
centralized lossless README projection in the resolver. Only R3's middleware
additions were removed; its pre-existing S5/R5 implementation was preserved.

The recovery inventory is `mappr-readme-r3-recovery-baseline.json` in Temp. Its
backend hashing overlapped early recovery edits, so it is not claimed as an
instantaneous pre-edit snapshot. Backend preservation uses the original pre-R3
inventory. Frontend preservation uses the untouched 285-file recovery inventory.

## 2. Exact final R3 file inventory

| File | R3 change |
| --- | --- |
| `src/services/artifacts/readmeEvidence.ts` | New exact saved-source helpers and linked committed-evidence protection resolver. |
| `src/services/artifacts/provenance.ts` | README-only capture/publication CAS, protection and selected-head integration; exact resolved README record. |
| `src/routes/readme.ts` | Capture/readiness/protection before the legacy quota check or provider admission. |
| `tests/artifacts/artifact-safety.test.mjs` | Read-only evidence/source SQL simulation, deterministic R3 tests, race barriers and actual mocked HTTP assertions. |
| `tests/changes/overview-preview-apply.test.mjs` | Empty review-evidence SQL support and consistent record/source-text projection in the existing artifact mock. |
| `tests/fixtures/readme-review-evidence.mjs` | Synthetic future committed R7 evidence constructor; not an application publisher. |
| This document | Recovery, implementation, verification and preservation handoff. |

All source/test paths above except this handoff already existed as R3 work before
recovery. Recovery modified those existing paths rather than recreating them.
`src/middleware/artifactReads.ts` has **no net R3 change** against the pre-R3
baseline. Its SHA-256 remains
`0e51a9f4444ad5c9de0ea71d16555646e87649426512a370c9e725516b48b42a`.
The frozen contract, registry, README schema, generator and renderer are unchanged.

## 3. Status-1 failures and resolutions

The recovered initial command used module mocks, tsx and the name pattern
`S5|R6|S4K B1` against `tests/artifacts/artifact-safety.test.mjs`. The Windows
sandbox startup failure was `uv_os_get_passwd returned ENOMEM`, before assertions.
An outside-sandbox rerun completed 65 passes, zero failures/skips. The screenshot's
silent status alone cannot uniquely establish a different original error; no
claim is made that the new fixture caused that startup failure. Node is v24.14.1.

Recovery's first new R3 run actually failed: 26 passes / 36 failures. The fixture
called `JSON.rawJSON` on whole objects/arrays, which that API rejects. It now uses
the existing `parseSchemaJson` source parser for containers and validated raw
numeric primitives only. The provider-barrier test also releases/awaits its
pending request in `finally`, avoiding secondary unhandled failures during cleanup.
No assertions, security checks or production validation were removed.

A later combined run had 1,831 passes / 2 failures / 5 optional skips. Both failures
were pinned DB Schema transfer-manifest checks after R3 modified the middleware.
The correction moved exact README projection into `resolveArtifact`, restored only
the middleware's R3 additions, and kept every transferred fixture/checksum intact.

The first combined run after that move had 1,428 passes / 353 failures / 5 skips
(1,786 executed/registered tests, including nested tests). The shared editing
SQL mock returned a nonempty artifact record alongside `payload_text: '{}'`.
Those projections contradict the real fixed SELECT. The mock now derives both
from the same row. The exact-source guard remains strict. The isolated first
failing Preview test then passed. The final combined rerun is recorded below;
these failed intermediate runs are not reported as successful verification.

## 4. README-only strict publication CAS

Existing primitives reused: `captureArtifactSource`, `withArtifactSnapshot`,
`publishArtifact`, `revisionTransaction`, `lockOwner`, `lockArtifactRows`, retained
generation snapshot/attachment, daily attempt cleanup and usage settlement.

Capture uses the existing bounded repeatable-read read-only snapshot. It retains
authoritative revision, exact `maps.data::text`, full-system input fingerprint,
README storage slot, same-slot token, authoritative head token and fixed head
provenance, current generator/policy, and the resolved protection state/token.
Ownership and revision readiness are checked server-side. The snapshot connection
is released before AI work; no database locks span the provider call.

Publication obtains the existing parent-map lock, then re-reads authoritative
map/revision, locks README rows, validates retained evidence/protection, and checks
the exact captured source/policy/protection/slot binding. It enforces revision
equality even when canonical JSON did not change. Current input, authoritative
head and same-slot tokens must still match before the write callback executes.
Changed source followed by reversion still conflicts if the revision advanced.

Only then may the existing artifact upsert/usage callback, exact generation
snapshot and generation attachment commit together. Errors use existing safe
artifact errors and transaction rollback/release. Same in-process generation
identity may recover its own uncertain successful publication without another
write/charge only while it is still the matching fresh current publication.
This is not a new durable POST idempotency contract.

ADR selective-input semantics, API/schema policies, global hashes and source
dependencies are unchanged. README R4 prompt/version changes remain deferred.

## 5. Committed protection evidence and retention

`README_REVIEW_EVIDENCE_SQL` is a fixed, parameterized, read-only UNION. It observes
same-map README review_edit generations, applied README proposals/receipts, and
revision event/diff/proposal markers. It retains exact generation, parent, source,
candidate and proposal/event/receipt text; it does not export raw archives.
Ready/generating/rejected/failed proposals alone do not activate protection.

`resolveReadmeProtection` requires complete one-to-one linked partners. It checks
map/kind/actor/proposal identities, source and payload fingerprints, recorded
policy/generator, parent/source rows, captured base/head/protection, unchanged
canonical source, original request digest, raw candidate fingerprint, applied
revision, publication, original ready/Apply receipt and full before/after copies.
Proposal/event policy agreement alone is insufficient: their artifact policy
must match the generation's recorded dependency policy.

Event revision, proposal.applied_revision, receipt revision/version, record version
and generation.source_revision must all equal P=baseRevision+1. Parent identity
must extend the preceding verified reviewed head. Protection is derived from
verified applied revisions: firstReviewedRevision=min(P), head at max(P), never
publication time or sourceRevision alone. Missing partners, malformed bindings,
duplicates or a missing/mismatched attached head become safe
503 `artifact_safety_not_ready`; there is no old-fresh fallback.

The resolver recognizes the frozen future content-edit and source-reaffirmation
record identities to validate retained evidence. It does **not** execute either
workflow, implement sourceIndices validation, reconstruct candidates or publish
reviews. Full operation and nested-diff reconstruction belongs to R5/R7. The
synthetic fixture's nested change arrays are not evidence of an implemented R5.

Existing 010/014/015 storage can represent the required relationships. Source,
parent, current-pointer and proposal/version foreign keys and private-table RLS
provide part of the foundation; they do not enforce all cross-record consistency.
No applicable application delete/pruning path for committed review evidence was
found; existing expiry handling does not delete applied evidence. No migration
blocker was identified under the frozen lifetime-retention requirement. Partial
deletion/corruption fails closed. Privileged erasure of every protection signal
cannot be detected from a nonexistent ledger and is outside this guarantee.

Future R7 must stage the generation/attachment, applied proposal, original receipt
and revision/event in one parent-map transaction, then validate the completed
evidence before COMMIT. It must not call this resolver during partial staging or
introduce a trust bypass. No README review publisher exists in this stage.
If retention cannot actually be upheld, stop and obtain separate approval for
the frozen minimum map-keyed durable protection/head state; no migration is added.

## 6. Protected readers and legacy POST

`resolveArtifact` uses the latest verified reviewed head for README even when it
is stale. Inventory, tracked GET, owner inspection and guarded Markdown therefore
share the same selection and truthfully computed freshness. Older fresh generated
records cannot win after A→B→A. The same latest reviewed head can become fresh
again when its original policy/input matches, without rebinding its source.

Before the first committed review, existing unprotected S5 selection is retained.
Legacy current-slot reads retain their slot rules and never substitute an older
record for a protected head. Owner saved inspection can show the selected stale
record; current-only Markdown still denies a stale primary README. Optional
support selection/render fingerprints remain independent and unchanged.

Existing POST `/maps/:id/readme` performs authorization/readiness/protection before
legacy rate checks, attempt reservation or provider invocation. Protected starts
return exactly HTTP 409:

```json
{"error":"readme_review_required","message":"Review a README replacement before publishing it."}
```

The publication lock rechecks protection, so a pending earlier generation cannot
overtake the first committed reviewed head. Denied starts create no allowance
hold/provider call; rejected in-flight work settles through existing failure
cleanup. Evidence/infrastructure failures fail safely rather than treating the
README as unprotected. The POST does not silently create a replacement proposal.

## 7. Lossless saved-source evidence

`exactReadmeRecord` treats fixed SQL payload text as authority and validates its
consistency with either the driver-decoded row or an already exact resolved row.
`savedReadmePayload` clones only the known editable root fields while preserving
the complete ordered steps and their unknown nested properties. Description is
a string; command is a required nullable string. Empty values, duplicates,
Unicode, multiline strings and null versus empty command remain distinct.

The existing scoped `parseSchemaJson`/`schemaJsonEvidence`/`schemaJsonEqual` helpers
preserve validated JSON numeric primitives on the supported runtime, without
numeric strings, public BigInt, global pg parser changes or unchecked raw-fragment
insertion. Prototype-sensitive keys remain own data. Missing/inconsistent source
cannot be repaired from rounded Number values; saved payload clones do not alias
the original nested values.

Actual mocked tracked-GET response text is checked before and after **synthetic
committed review evidence** with distinct huge positive/negative integers,
precise decimals, exponent forms and nested arrays/reference-style extras. The
full source step array is preserved on the wire; rounded/tampered copied receipt
evidence is rejected. This does not claim an actual README Apply route exists.
Ordinary frontend JSON parsing can still round these values; later scoped client
lossless parsing/evidence handling remains required. Native JSONB normalization
and numeric handling have not been exercised here.

## 8. Verification commands and results

Mocked tests run outside the Windows sandbox only to avoid the recorded tsx
startup defect. No provider/database service was contacted. Before the combined
command, native-test config variables `MAPPR_S4F_PG_TEST_CONFIG` through
`MAPPR_S4J_PG_TEST_CONFIG` and fixture writers `MAPPR_S4K_WRITE_FIXTURES`,
`MAPPR_DB_SCHEMA_WRITE_FIXTURES`, `MAPPR_ADR_HISTORY_WRITE_FIXTURES` were removed
from that child environment. Existing transferred captures were not regenerated.

Focused command:

```powershell
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='README R3' tests/artifacts/artifact-safety.test.mjs
```

Result: **77 passed, 0 failed, 0 skipped; exit 0**.

The isolated mock diagnostic used the same runner with
`--test-name-pattern='preview persists only a proposal'` and
`tests/changes/overview-preview-apply.test.mjs`: **1 passed, 0 failed/skipped; exit 0**.

Combined command:

```powershell
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/artifacts/adr-derived.test.mjs tests/artifacts/adr-history.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/schema-json.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/changes/architecture-changes.test.mjs tests/changes/tech-stack-changes.test.mjs tests/changes/database-changes.test.mjs tests/changes/daily-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

Final combined result: **1,834 passed, 0 failed, 5 skipped; 1,839 total; exit 0**.
The five skips are optional isolated PostgreSQL 17 projection tests for
Architecture, Database, Design System, Development Plan and Tech Stack. They are
not counted as passes. This command includes focused R3; overlapping counts must
not be added. It covers ADR D1–D3B, S5, R6/S4K B1,
Database Schema R1–R10/numeric/transfer checks, canonical editors, authorization,
quotas, revisions and existing README/Environment Variables/Deployment behavior.

| Check | Result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | Passed, exit 0. |
| `npm.cmd run build` | Passed, exit 0 (`tsc` production build). |
| Lint | Unavailable: package.json has no configured lint command; not counted as passed. |
| `git -c core.safecrlf=false diff --check` | Passed, exit 0; no whitespace errors. |
| New-file trailing-whitespace/EOF validation | Passed for the source helper, synthetic fixture and this handoff; exit 0. |
| SHA-256 fixture preservation | All 32 original backend fixtures and seven frontend fixtures unchanged. Both pinned DB bundle/conformance checks passed in the combined run. |

Temp logs retain the failed and successful focused/diagnostic/regression runs:
`mappr-readme-r3-initial.log`, `mappr-readme-r3-focused.log`,
`mappr-readme-r3-diagnostic.log`, `mappr-readme-r3-focused-final.log`,
`mappr-readme-r3-regression.log`, `mappr-readme-r3-regression-mock-failure.log`,
`mappr-readme-r3-mock-diagnostic.log`, `mappr-readme-r3-regression-final.log`,
`mappr-readme-r3-typescript.log`, `mappr-readme-r3-build.log`.

## 9. Git and transferred-fixture preservation

Original backend inventory comparison: 264 existing files, **260 byte-identical**;
only the four existing R3 paths in Section 2 differ. No original file is missing.
Three new paths are expected: the source helper, synthetic fixture and this report.
All **32 pre-existing backend fixture files** remain byte-identical, including
transferred S4K/DB Schema/ADR manifests and raw HTTP captures. Frozen README
contract, earlier handoffs, registry, generators, schemas, migrations and gates
remain unchanged. Final comparison is retained in Temp as
`mappr-readme-r3-preservation-final.json`.

Backend remains main at `0866be45f221cd5579e1f252f582884538a9a850` with an empty
staged index. Frontend remains main at
`b6cf06ddc5936566c4bd98fc507d8771d01fd98e`, empty staged index; all **285** original
frontend files (including seven fixture files) are byte-identical and none added
or deleted. No persistent Git configuration was changed. The comparison covers
nonignored existing files and staged contents, not a retrospective byte hash of
Git's index file or ignored build output. No reset/clean/restore/commit/push occurred.

## 10. Native limitations, next stages and verdict

The query executor, parent locks, transactions and review evidence are simulated.
Native PostgreSQL parsing of the UNION/projection, JSONB candidate fingerprint
serialization, RLS/roles, retention, timestamp/timezone behavior, lock ordering,
concurrency, atomicity, uncertain COMMIT and query performance remain unverified.
Later isolated native tests must prove those properties; mocks do not certify
database durability or production readiness.

R4 remains separately authorized work: summary grounding, truthful setup labels
and README-specific versions. R5 must implement strict operations/sourceIndices,
candidate reconstruction and complete diffs. R6 adds gated Preview and deterministic
admission; R7 adds atomic reviewed publication/receipts using this foundation.
R8 adds private history/privacy projections/fixtures; R9 adds frontend integration
and composite export checks. No later workflow is enabled by this stage.

No migration or frozen-contract contradiction was identified for this bounded
foundation. Native retention proof and future complete R7 transaction evidence
remain prerequisites. ADR D4, Database Schema P3 mounting, all-view verification
and explicit release approval restrictions remain unchanged.

**Final verdict: R3 COMPLETE for the bounded offline foundation.**

Stop for independent review. This result does not authorize R4, native verification,
frontends, user editing enablement, feature activation or deployment.
