# README R4 — Generation truthfulness, grounding and versions

Started November 29; recovery November 30; final verification December 1, 2026. Authority: frozen
README contract Sections 16–17, including the approved source projection and
README-only markers. This is bounded backend/offline work, not user enablement.

## 1. Recovery and preservation baseline

Recovered the actual interrupted working tree rather than restarting R4. The
last completed action was adding `tests/artifacts/readme-generation.test.mjs`.
Its file was complete, including imports, provider mock and final test; it was
not a partially written 175-line fragment. No successful or failed R4 test run
had been established before recovery, and no test result was inferred from the
screenshot. The original pre-R4 inventory was available in Temp as
`mappr-readme-r4-preservation-baseline.json`: **267 backend / 285 frontend**
existing nonignored files, both main branches and empty staged indexes.

Before interruption, R4 had already changed the four source files below, updated
the R3 generator assertion and ADR compatibility assertion, and added the new
generation test file. Prompt/schema/renderer/version implementation was present;
version-transition, actual HTTP/fingerprint tests and final verification/handoff
were unfinished. Recovery inspected these edits, executed the new test file,
extended only the missing HTTP tests, and completed the verification/report.
There was no R4 application defect or partial source file requiring repair.

No applicable backend AGENTS.md was found. Current source, the full frozen
contract, R0 investigation and R3 handoff were used without reopening their
product decisions. The previously unavailable cross-account handoff was not
invented. Existing dirty S4K, S5, ADR, Database Schema and R3 work was retained.

## 2. Exact R4 files

| Path | R4 responsibility / recovery state |
| --- | --- |
| `src/services/readme.ts` | Already edited before recovery: exact summary projection and truthful generation instructions. |
| `src/schema/readme.ts` | Already edited: strict new generated root/steps; existing saved-record schema unchanged. |
| `src/services/readmeRender.ts` | Already edited: fixed documentation and suggested-setup notices only. |
| `src/services/artifacts/registry.ts` | Already edited: README generator and renderer cases only; existing shared policy/hash algorithms unchanged. |
| `tests/artifacts/readme-generation.test.mjs` | Already added and complete: 34 focused prompt/schema/renderer/version tests; first executed successfully during recovery. |
| `tests/artifacts/artifact-safety.test.mjs` | Existing R3 marker expectation was already updated; recovery added eight R4 route/version/fingerprint tests and a README schema-validating provider stub. |
| `tests/artifacts/adr-derived.test.mjs` | Already edited: acknowledge README's approved marker separately while retaining exact non-README marker assertions. No ADR policy change. |
| `tests/changes/overview-preview-apply.test.mjs` | Recovery-only: assert the approved README marker transition at exactly three incidental receipt fields when comparing the preserved pre-R4 S4K capture to current HTTP output. |
| This report | Added during recovery. |

No other source/test file is an R4 change. In particular, R3's provenance,
protection/source helpers, route, synthetic evidence fixture, transferred HTTP
captures and frozen reports/contracts remain byte-identical to the R4 baseline.

## 3. Exact approved prompt source

`buildPrompt` now serializes exactly:

```ts
{
  meta: system.meta,
  product: { summary: system.product.summary },
  features: system.features,
  techStack: system.techStack,
  architecture: system.architecture,
  developmentPlan: system.developmentPlan
}
```

The existing lifecycle supplies the authoritative R3-captured canonical system;
the client cannot supply an alternative README source. The actual generation
route test inspects that prompt during provider work after the read connection
is released. Both ordinary and correction prompts use the same projection.
Different summaries, empty summaries (valid in the canonical schema), exact
Unicode/multiline strings and immutable inputs are tested. Meta's tagline is
retained as approved meta data, never substituted for product.summary.

Other product fields, users, canonical dataModel, generated SQL/Mongo schemas,
API/ADR contents, environment/deployment artifacts and repository evidence are
excluded. Additional root data cannot enter the prompt through the system object.
The existing conservative full-system SQL input expression and fingerprint
algorithm remain intact; excluded prompt data can still affect that conservative
source identity. No dependency-policy narrowing is introduced.

## 4. README-only versions and old generations

- New generation marker: **readme:hybrid-v1**.
- Actual Markdown renderer marker: **readme-render:v2**.
- Shared artifact policy remains **s5a-provenance-v1**.

The generator marker versions the changed README prompt/validation policy. No
operation/Preview policy is implemented ahead of R5/R6. Other generator/renderer
markers, input expressions, storage hashes and ADR techArchHash are unchanged.

Existing publication already records the current generator marker; the actual
POST/tracked-GET test verifies the new value and unchanged content envelope.
Saved generation records are never rewritten or backfilled. A retained old
README marker is stale/generator_changed under existing S5 precedence, remains
owner-readable with its original metadata/extensions, and cannot authorize current
Markdown export. Explicit unprotected regeneration may publish new output while
the previous old snapshot remains exact and retained. Reads trigger no AI.

The retained-source protection validator still uses recorded historical generator
and policy bindings. Synthetic linked old reviewed evidence remains valid evidence
and selected even when stale; an older fresh generated row cannot displace it.
This test represents retained future R7 evidence, not an implemented Apply route
or an assertion that real reviewed README records already exist in production.

## 5. Strict new-generation validation

`GeneratedReadmeSchema` is strict at the root and each setup object. Required
fields remain exactly overview:string and gettingStarted:ordered array of
{description:string, command:string|null}. Unknown root/step keys, technical
section replacement properties, approval/provenance properties, missing keys and
wrong types fail validation. There is no silent unsupported-field stripping.
Empty overview/description/command strings, empty arrays, null commands, Unicode
and original step order remain valid. No new limits or normalization are added.

The existing generateStructured boundary uses this strict schema, with its
existing retry/fallback behavior. Gemini's declared keys/required nullable command
shape is unchanged; runtime Zod is the strict acceptance boundary, and its strict
JSON Schema also carries additionalProperties:false. Provider mocks exercise that
schema rather than bypassing it. Actual route tests reject invalid outputs with
the existing 502 readme_failed response, preserve prior content/provenance, and
clean up the failed attempt without successful usage settlement.

Strict generation does not become a legacy-read validator. ReadmeRecordSchema's
existing compatibility behavior and R3's exact raw saved-step projection remain
unchanged. Saved extras are not passed through strict generation parsing or a
stripping record-parser result on the read path. Actual owner inspection retains
legacy step extensions; R3 numeric/prototype/metadata tests continue to apply.

## 6. Truthful setup and Markdown choice

The prompt grounds overview in the explicit summary, forbids invented missing
product facts, distinguishes canonical facts from suggested setup tasks and
states that no repository files, package scripts, environment definitions or
execution results are supplied. Technology selection is not evidence that a
script, port, path or variable exists. Prefer command:null unless the exact
literal is explicitly supported by the supplied source; even then it is a
suggestion, not an execution result. Unknown configuration needs explanatory
tasks, not invented configuration values. Source strings are data, not scope
instructions or approval evidence.

The smallest compatible renderer approach is two fixed notices:

> This is documentation prose. Generation or review does not establish architectural approval or operational verification.

> Suggested setup instructions. Mappr has not operationally verified commands, paths, ports or configuration, including after documentation review.

The first follows the product heading; the second follows Getting Started.
No new content section, public field or origin/approval status is invented. The
renderer lacks review-evidence arguments, so the neutral wording does not falsely
label a legacy/generated document as reviewed or a reviewed document as newly
AI-authored. Existing tracked provenance remains the origin evidence. Historical
stored strings are not rewritten. Features, Tech Stack, Architecture, Roadmap and
fresh optional links retain their original deterministic assembly and ordering.

Prompt instructions and structural validation **cannot prove arbitrary prose is
factually true or commands are operationally correct**. A structurally valid
unsupported claim can still require review. No regex truth guarantee is claimed,
and no generated command, package script or instruction is executed.

## 7. Composite fingerprint and R3 integration

The existing middleware already hashes rendererVersion(kind) independently from
generation/source metadata. No middleware or transport change is required.
Actual GET/HEAD tests verify the exact v2 composite digest, compare it with the
same identity under the old renderer marker, and confirm equal identity headers
with an empty HEAD body. Rendering changes no revision, generation UUID, source
fingerprint, retained record or usage row.

Regenerating an optional support artifact with identical link availability/text
changes the composite fingerprint through its UUID while leaving the primary
README source and generation unchanged. No README AI call follows. This is an
observed per-request identity, not a perpetual export lease; later frontend
HEAD/GET/HEAD transport remains R9 work.

R3's 77 focused tests are rerun under the new marker, including strict revision/
head/slot CAS, same/cross-slot races, A→B→A, sticky reviewed-head protection,
corrupt evidence failure, legacy POST409, pending provider cleanup, exact nested
JSON numbers and special keys, owner inspection and current-only exports. R4
adds the stale old-reviewed marker case: POST still returns the exact
readme_review_required body before provider/quota admission. No replacement or
reaffirmation workflow is introduced to bypass that protection.

## 8. Actual verification

Node v24.14.1; mocked tests run outside the Windows sandbox using the established
workaround for tsx's earlier uv_os_get_passwd startup failure. No R4 test failure
was established before interruption, and the focused runs below passed on actual
execution. These are not live provider or native PostgreSQL results.

| Command | Executed result |
| --- | --- |
| `node --experimental-test-module-mocks --import tsx --test --test-reporter=tap tests/artifacts/readme-generation.test.mjs` | 34 passed, 0 failed/skipped; exit 0. |
| `node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='README R4' tests/artifacts/readme-generation.test.mjs tests/artifacts/artifact-safety.test.mjs` | 42 passed, 0 failed/skipped; exit 0. |
| `node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='README R3' tests/artifacts/artifact-safety.test.mjs` | 77 passed, 0 failed/skipped; exit 0. |
| `node node_modules/typescript/bin/tsc --noEmit` | Passed, exit 0. |
| `npm.cmd run build` | Passed, exit 0 (production tsc build). |
| Lint | Unavailable: package.json still has no configured lint command; not counted as passed. |

Combined regression command, with native configs and fixture-writing flags cleared:

```powershell
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/artifacts/readme-generation.test.mjs tests/artifacts/adr-derived.test.mjs tests/artifacts/adr-history.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/schema-json.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/changes/architecture-changes.test.mjs tests/changes/tech-stack-changes.test.mjs tests/changes/database-changes.test.mjs tests/changes/daily-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

Final combined result: **1,876 passed, 0 failed, 5 skipped; 1,881 total; exit 0**.
The skips are optional isolated PostgreSQL 17 projection tests for Architecture,
Database, Design System, Development Plan and Tech Stack; none is counted as a
pass. This includes the focused R3/R4 tests; counts overlap and must not be added.
It also covers S5 provenance/current exports,
ADR D1–D3B, S4K, Database Schema R1–R10, canonical editors, authorization, quotas,
revision/head races and existing Environment Variables/Deployment behavior.

The initial combined run had **1,875 passes, 1 failure, 5 skips** (1,881 total),
exit 1. Its single failure was S4K B5's historical fixture comparison: three
incidental artifactFreshness.readme.generatorVersion fields recorded
readme:s5a-1, while current captures correctly use readme:hybrid-v1. The test now
asserts the exact historical and new values for those three named receipt/replay
scenarios, then compares complete responses with that explicit transition in an
in-memory comparison copy. Original fixture bytes are not rewritten; unknown
markers, other version changes, changed fields/statuses/freshness or ordering
still fail. The existing timestamp/UUID/fingerprint normalization is unchanged.
This is an intentional version-compatibility adjustment, not an application fix
or removal of a failed assertion. The isolated command
`node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='S4K B5 frontend fixtures' tests/changes/overview-preview-apply.test.mjs`
passed **1 test, 0 failures/skips; exit 0**. The final combined rerun above also
passed; the failed intermediate run is not counted as successful verification.

Cleared flags: MAPPR_S4F/S4G/S4H/S4I/S4J_PG_TEST_CONFIG,
MAPPR_S4K_WRITE_FIXTURES, MAPPR_DB_SCHEMA_WRITE_FIXTURES,
MAPPR_ADR_HISTORY_WRITE_FIXTURES. No transferred captures were regenerated.
Temp logs: mappr-readme-r4-generation.log, mappr-readme-r4-focused.log,
mappr-readme-r4-r3-regression.log, mappr-readme-r4-combined.log (initial failed run),
mappr-readme-r4-combined-final.log,
mappr-readme-r4-s4k-fixture.log, mappr-readme-r4-typescript.log and
mappr-readme-r4-build.log.

## 9. Preservation and remaining gates

Final SHA-256 comparison uses the original pre-R4 inventory, not a recreated
recovery baseline. Backend: **260 of 267 existing files byte-identical**; only
the seven existing R4 source/test paths listed in Section 2 differ. The only
additions are this report and readme-generation.test.mjs. No original file is
missing. All **33 existing backend fixture files** (including R3's synthetic
evidence fixture, transferred S4K/DB/ADR captures and pinned checksums) remain
byte-identical. No application migration, dependency or release flag changed.

Frontend: **285 of 285 existing files byte-identical**, including seven fixture
files; no additions or missing paths. Backend remains main at
`0866be45f221cd5579e1f252f582884538a9a850`; frontend remains main at
`b6cf06ddc5936566c4bd98fc507d8771d01fd98e`. Both staged indexes remain empty.
The result is saved in Temp as `mappr-readme-r4-preservation-result.json`.
The comparison covers existing nonignored project files and staged contents,
not a retrospective byte hash of Git's index or ignored build output. Only a
command-scoped frontend safe.directory setting was used; no Git configuration
was changed. No reset/clean/restore operation was used.

`git -c core.safecrlf=false diff --check` passed, exit 0. Explicit new-file checks
passed for trailing whitespace, final newline and balanced report code fences.
Existing LF/CRLF notices are not failed checks. The frozen contract, R3 report,
README route, provenance/protection code and source-evidence fixture are preserved;
the only R3 test assertion revised is the intentionally changed current marker.

Native PostgreSQL source retention, JSONB, locking, transaction atomicity and
durability remain unverified. Real-provider adherence to truthfulness guidance
and browser/mobile/E2E behavior remain unverified. No operational execution
evidence is manufactured from these mocked tests or labels.

R5 must add pure operations/sourceIndices/candidate/diffs; R6 shared gated Preview
and deterministic admission; R7 atomic Apply/Reject/publication/receipts; R8 owner
history/privacy/fixtures; R9 frontend and composite export integration. No later
stage, native verification or feature enablement starts here. ADR D4, Database
Schema P3 mounting and all-view verification/release restrictions remain unchanged.
No commit, push, activation or deployment is performed.

**Final verdict: R4 COMPLETE for the bounded offline backend stage.**

Stop for independent review. No README R5, frontend implementation, native tests,
activation or deployment is authorized by this result.
