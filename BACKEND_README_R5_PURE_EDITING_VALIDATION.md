# README R5 — Pure editing validation, lossless candidates and complete diffs

December 2, 2026. Frozen contract authority: Sections 16–17 of the README contract,
especially 16.2 positional mapping and 16.3 source reaffirmation. Backend pure
helpers and offline tests only. No Preview/Apply/Reject, publication, history
route, admission policy or user-facing README editing is activated.

## 1. Recovery and exact interruption state

Recovered the original pre-R5 Temp baseline,
`mappr-readme-r5-preservation-baseline.json`, containing **269 backend / 285
frontend** existing nonignored files, both original main/HEAD identities and
empty staged indexes. No baseline was recreated to claim retrospective proof.

The prior session had completed the new pure helper and test file. It had also
demonstrated Zod's own-key projection issue and added the shared README-only guard
and R4 regression tests. Those edits were intact and complete, not partial files.
The last started action was a README R3–R5 focused run and TypeScript check. On
recovery the focused log did not exist; the TypeScript log was empty without a
recorded completion status. Neither was counted as successful evidence. Final
checks below were actually executed during recovery.

Available earlier logs established these intermediate outcomes:

- First R5 run: 130 passed / 1 failed (131 total). A purported redundant-operation
  vector used a literal backslash-n instead of the saved newline. The implementation
  correctly treated that as a real edit. Test inputs were corrected, assertions
  retained, and an explicit newline/backslash distinction regression was added.
- Corrected run: 132 passed. Expanded run: 138 passed / 1 failed (139 total), exposing
  silent `__proto__` stripping. The first explicit guard then passed all 139.
- A schema-only R4 diagnostic confirmed the same existing behavior at root and
  step levels: own key on input, success:true, own key absent on parsed output.
  This justified sharing the pure guard rather than accepting silently stripped
  provider properties. No live provider was involved.

After the latest interruption, **no further source correction or test rewrite was
needed**. Recovery inspected the current source/diffs and existing evidence,
executed the final checks, and added this report. The old missing/unconfirmed run
was not represented as a passing result. Original R5 instructions and current
contract/report evidence remained available; the earlier missing master handoff
was not fabricated. No applicable backend AGENTS.md was found.

## 2. Exact files changed by R5

| Path | Change / timing |
| --- | --- |
| `src/services/changes/readme.ts` | Added before interruption: pure context/operation/base validation, content and reaffirmation construction, exact deltas and independent history/diff validators. |
| `tests/changes/readme-changes.test.mjs` | Added before interruption: 140 final focused tests, including deterministic mapping vectors, exact source corruption and historical reconstruction. |
| `src/schema/readme.ts` | Modified before interruption: shared `readmeObjectSchema` own-property guard; use it for the existing new-generation root/steps. Legacy record schema is unchanged. |
| `tests/artifacts/readme-generation.test.mjs` | Modified before interruption: two generation-boundary regressions rejecting root/step own `__proto__` properties. |
| This report | Sole project file added during final recovery/completion. |

No other source/test/fixture path is an R5 change. The README generation source
projection, generator/renderer markers, renderer, routes, R3 evidence/provenance,
CAS/protected selection, shared lifecycle, canonical schemas and release gates
are unchanged. These are additions to pure validation, not registration of a
README editing mode in the existing endpoint dispatch.

## 3. Strict objects, scope and operations

`readmeObjectSchema` inspects original own data descriptors before Zod projection.
Every declared property is required; unknown strings/symbols, missing own keys,
accessors/non-JSON object behavior and inherited-field substitutes are rejected.
This closes the demonstrated own-`__proto__` stripping hole. Null-prototype JSON
dictionaries remain representable. The same guard protects R5 contexts, operation
wrappers, step values, base identities, delta wrappers and source-review objects.

Applying it to the existing R4 pure generation schema narrowly restores its
already-approved reject-extra-fields behavior. It does not change its JSON shape,
prompt/source policy, version markers, provider lifecycle or saved legacy parsing.
R4's JSON Schema conversion/required/nullability and generation regressions pass.
Retained step snapshots deliberately use permissive validation without consuming
Zod's projected copy, so their original special keys remain ordinary raw data.

`assertReadmeContext` requires exactly `{activeView:"readme",selectedTarget:null}`.
`ReadmeContentOperationsSchema` / `ReadmeContentOutputSchema` require one or two
unique operations, wrapped only as `{operations:[...]}`:

```ts
{op:"set_field",path:"readme.overview",value:string}
{op:"set_field",path:"readme.gettingStarted",value:Step[],sourceIndices:(number|null)[]}
// Provider Step is exactly {description:string,command:string|null}.
```

Arbitrary paths, whole Markdown, cross-artifact/canonical changes, unknown fields,
missing command, provider metadata, summaries/diffs and mixed reaffirmation are
rejected. Construction returns overview then gettingStarted in canonical operation
order without changing the input array. Strings/Unicode/step order are not trimmed,
sorted or normalized. Empty strings/arrays and nullable commands remain valid.

Pure errors reuse existing ChangeError codes/status/retry semantics:
unsupported_scope; change_not_valid; no_changes; invalid_base_artifact and
artifact_not_ready for base failures. No new HTTP envelope is exposed. Later R6
must supply the frozen README-scoped transport wording without rewriting S4K's
existing API-specific messages.

## 4. Verified saved evidence and immutable base identity

`ReadmeEditingEvidence` takes the R3 stored row (record, raw payload_text,
generation_id and provenance), raw historical canonical sourceText, map/current
revision and original baseArtifact `{artifactType:"readme",version,generationId,
sourceRevision}`. `validateReadmeEditingBase` validates local bindings:

- Exact map/kind/generation/storage version, valid original G/V/S and revision bounds.
- Verified generated/review_edit origin and recorded source/policy/generator.
- Payload SHA-256 against exact retained SQL text and original input fingerprint
  against recorded policy/generator/raw source, including old generator versions.
- Exact record/driver consistency through R3's `exactReadmeRecord`, known saved
  field validity and cloned editable projection through `savedReadmePayload`.

Missing verified generation is artifact_not_ready; contradictory, malformed or
insufficient exact evidence is invalid_base_artifact. Malformed legacy fields are
not repaired. Unknown private root storage fields are not new editable columns;
the original retained record remains untouched.

These are pure **consistency checks on server-supplied captured evidence**, not
authentication, live head selection, database freshness or proof of retention.
R6/R7 must obtain that evidence from authorized coherent R3 capture and revalidate
the authoritative head/protection at the correct transaction boundary. A client
must never become the source of these evidence arguments.

## 5. sourceIndices and lossless construction

`buildReadmeContentChange` validates each replacement against the immutable base:
M values require M mappings; each entry is null or a unique integer in `[0,N)`.
Null creates a known-field-only object. Nonnull clones the entire exact original
raw step and overlays only description/command. Unreferenced sources are removed.
Repeated descriptions or commands never establish identity; no persistent step
IDs or inferred text matches are introduced.

Unknown nested objects/arrays, prototype-sensitive own keys, Unicode/multiline
strings, null/empty distinctions and original metadata attachment are preserved.
Cloning uses the proven scoped exact-JSON helpers, not structuredClone or a
Number round trip for retained values. JSON numeric primitives remain numbers on
serialization; no numeric strings/public BigInt are introduced. Only fixed known
fields are assigned; arbitrary extension keys are never object instructions.

Base, provider operations and canonical system are not mutated or aliased.
Candidate and full delta snapshots are cloned independently. Tests freeze input
objects and mutate returned candidates to verify original/delta independence.

## 6. Equality and no-ops

The existing `schemaJsonEqual` compares exact numeric meanings from raw evidence,
ignores object-key order and preserves array order and exact strings. It distinguishes
large values that ordinary Number decoding collapses. Metadata movement matters;
rendered Markdown equality is never consulted.

A complete semantically identical normal candidate yields **422 no_changes /
new_preview**, including swaps of truly identical objects or equal numeric meanings
such as 1e2 and 100. If the whole candidate changes but one supplied field operation
is redundant, the result is **422 change_not_valid / new_preview**. No operation
is silently dropped and no source is rebound. Malformed operations remain invalid,
not successful no-ops. No proposal or revision exists in this stage.

## 7. Complete deterministic delta and canonical separation

Every accepted change returns the complete candidate, original baseArtifact,
canonicalized operations, affectedSections:["readme"] and a normal empty canonical
SystemDiff augmented with hasChanges:true and diff.readme. There is no fake canonical
edit or model-authored summary/diff authority.

`contentDelta` produces full before/after editable snapshots and root changedFields
in overview/gettingStarted order. Its setup lists are:

- Added: exactly null-mapped outputs, ascending afterIndex, full after snapshots.
- Removed: unused sources, ascending beforeIndex, full before snapshots.
- Changed: mapped pairs with actual known-field changes, ascending afterIndex then
  beforeIndex, full snapshots and nonempty description/command-order changedFields.
- Positions: every mapped pair whose index changed, including insertion/removal
  shifts. A changed pair may also have a position entry; no deliberate-move claim.

Overview-only edits retain the full unchanged setup array and empty nested lists.
Normal content deltas require sourceReaffirmed:false and prohibit sourceReview.
Each constructed delta also passes the separate historical reconstruction algorithm.

## 8. Independent historical reconstruction

`validateReadmeDeltaText` requires raw retained JSON text. Optional decoded data is
only a driver-consistency check; an optional exact expectedBefore binds it to the
captured base. It never guesses source text from a rounded object. Callers must
not manufacture that text by stringifying an ordinary response.json() result.

After strict structural validation, it builds a partial bijection from changed and
positions pairs. Identical pairs across those lists coalesce; duplicates within
one list, conflicting assignments and out-of-range indices fail. Added and removed
indices cannot be mapped. Remaining unpaired index sets must be identical and
their raw objects equal at the same indices. Every source and output must be covered.

Mapped after objects are independently reconstructed by fixed known-field overlays;
unknown extensions must agree exactly. New after objects must be known-only.
The complete delta is recomputed and compared, including all snapshots, ordering,
positions and changedFields. Missing move evidence, fabricated snapshots, unexplained
metadata changes and duplicate/conflicting coverage are rejected. Text equality is
never used to assign identity.

`validateReadmeDiffText` additionally checks every canonical diff field against the
unchanged-system diff and rejects extra/fabricated canonical changes. Neither helper
reads /diff/history or authenticates a recorded event: R7/R8 still must verify the
original proposal/receipt/generation/revision/source relationships through R3 evidence.

## 9. Pure source-reaffirmation boundary

`ReadmeReaffirmationOperationsSchema` permits only the singleton
`[{op:"reaffirm_source",path:"readme"}]`. `buildReadmeReaffirmationChange` requires
separate server-owned sourceReview, with exactly the seven frozen original/reviewed
revision/fingerprint/generator fields and staleReason. Original source fields and
reviewedRevision must agree with the supplied validated base/current binding.

The keys are originalSourceRevision, originalSourceFingerprint,
originalGeneratorVersion, reviewedRevision, reviewedSourceFingerprint,
reviewedGeneratorVersion and staleReason (source_changed or generator_changed).

The strict delta union requires sourceReaffirmed:true, identical complete before/
after content (including exact metadata), empty root and nested change lists and
the sourceReview object. SystemDiff.hasChanges is true for provenance review,
not prose changes. Content operations and reaffirmation cannot mix.

This checks **structure and supplied consistency only**. It does not establish
stale eligibility, selected-head authority or reviewed SQL fingerprints, and does
not certify any command. R6/R7 must obtain server-owned sourceReview from the
authoritative sources and enforce actual eligibility. No deterministic Preview,
allowance exemption, admission limit, provider call, publication or receipt is added.

## 10. Executed offline verification

Node v24.14.1; tests run outside the Windows sandbox using the established tsx
startup workaround. No native database, live provider, production service or browser
was invoked. SQL/provider boundaries in existing route regressions are mocked.

| Command | Actual final result |
| --- | --- |
| `node --experimental-test-module-mocks --import tsx --test --test-reporter=tap tests/changes/readme-changes.test.mjs` | 140 passed, 0 failed/skipped; exit 0. |
| `node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='README R[34]' tests/artifacts/readme-generation.test.mjs tests/artifacts/artifact-safety.test.mjs` | 121 passed, 0 failed/skipped; exit 0 (77 R3 + 44 R4-related cases, including two new own-key regressions). |
| `node node_modules/typescript/bin/tsc --noEmit` | Passed during recovery, exit 0; empty output is accompanied by the captured successful tool result. |
| `npm.cmd run build` | Passed during recovery, exit 0 (production tsc build). |
| Lint | Unavailable: no configured backend lint command; not counted as passed. |

The 140 R5 tests include deterministic subset/permutation vectors with insertion,
complete independently validated deltas, raw positive/negative large integers,
precise decimals/exponents, prototype keys, no aliasing, invalid evidence, semantic
no-ops/redundancy, delta corruption and reaffirmation exclusivity. Tests validate
raw exact values, not Number equality or stringify of an already rounded source.

Combined command (native-test configs and fixture-writing flags cleared):

```powershell
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/changes/readme-changes.test.mjs tests/artifacts/readme-generation.test.mjs tests/artifacts/adr-derived.test.mjs tests/artifacts/adr-history.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/schema-json.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/changes/architecture-changes.test.mjs tests/changes/tech-stack-changes.test.mjs tests/changes/database-changes.test.mjs tests/changes/daily-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

Final combined result: **2,018 passed, 0 failed, 5 skipped; 2,023 total; exit 0**.
The skips are optional isolated PostgreSQL 17 projection tests for Architecture,
Database, Design System, Development Plan and Tech Stack, not passing tests.
It includes the focused tests; overlapping counts must not be added. This covers
existing canonical editors, S4K, Database
Schema R1–R10, ADR D1–D3B, S5 current/stale/read/export, exact-JSON/transfer checks,
authorization, admission/quota, revision safety and Environment Variables/Deployment.

Cleared child flags: MAPPR_S4F/S4G/S4H/S4I/S4J_PG_TEST_CONFIG,
MAPPR_S4K_WRITE_FIXTURES, MAPPR_DB_SCHEMA_WRITE_FIXTURES and
MAPPR_ADR_HISTORY_WRITE_FIXTURES. No transferred fixtures were regenerated.
Temp evidence includes mappr-readme-r5-focused*.log,
mappr-readme-r5-r4-own-key-diagnostic.log, mappr-readme-r5-r3-r4-recovery.log,
mappr-readme-r5-typescript-recovery.log, mappr-readme-r5-build-recovery.log and
mappr-readme-r5-combined.log. Earlier failed runs remain identified as failures.

## 11. Preservation and final checks

Original baseline SHA-256 comparison: **267 of 269 existing backend files
byte-identical**. Only src/schema/readme.ts and tests/artifacts/readme-generation.test.mjs
differ, for the documented pure own-key correction. The only additions are the
new R5 source, focused test and this report. No original file is missing. All
**33 existing backend fixtures** remain byte-identical, including S4K, DB Schema,
ADR captures, raw numeric files, pinned manifests and R3's synthetic evidence.

All **285 frontend files** (including seven fixtures) remain byte-identical, with
no additions/deletions. Backend remains main at
`0866be45f221cd5579e1f252f582884538a9a850`; frontend remains main at
`b6cf06ddc5936566c4bd98fc507d8771d01fd98e`. Both staged indexes remain empty.
The original-baseline comparison passed and is saved in Temp as
`mappr-readme-r5-preservation-result.json`. Both branches/HEADs and the original
empty staged-index states match that baseline. `git -c core.safecrlf=false diff --check`
passed, exit 0. Explicit checks passed for trailing whitespace/final newlines in
all five R5 added/changed files and balanced report code fences. Existing LF/CRLF
notices are not whitespace failures. Pinned fixture-integrity/conformance checks
also passed in the combined run; no fixture-writing mode was enabled.
The inventory covers nonignored existing files and staged content, not ignored
build output or a retrospective byte hash of Git's index. No persistent Git
configuration, reset/clean/restore, commit, push or deployment operation occurred.

## 12. Remaining gates and stop point

No migration or frozen-contract contradiction was needed. Native PostgreSQL raw
JSONB projection, retention, roles, locking/CAS and transaction/receipt atomicity
remain unverified. Pure tests do not prove those properties or real-provider
semantic truth, operational command correctness, frontend parsing or browser/E2E
behavior. Existing ADR D4, Database Schema P3 and all-view release restrictions
remain unchanged.

R6 must add authorized coherent capture, scoped dispatch/error wording, provider
output integration, readiness CAS and deterministic reaffirmation eligibility/
admission. R7 must independently reconstruct against original evidence and publish
atomically with receipt/event/protection validation. R8 must verify linked retained
history and owner/privacy rules before calling these pure historical helpers.
R9 frontend integration and native/browser verification require separate stages.
No R6–R9 work is started here.

**Final verdict: R5 COMPLETE for the bounded pure backend/offline stage.**

Stop for independent review. No R6, frontend integration, native verification,
feature activation or deployment is authorized by this result.
