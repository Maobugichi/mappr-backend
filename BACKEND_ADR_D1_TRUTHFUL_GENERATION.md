# ADR D1 — truthful derived generation

2026-11-23. **D1 COMPLETE for the authorized offline backend stage.**
54 focused tests passed; final combined regressions: **1,643 passed, 0 failed,
5 optional PostgreSQL tests skipped**. TypeScript and production build passed.
Lint could not run: this repository has no lint script/configuration. No hosted,
native database, provider or browser verification is claimed.

## 1. Approved D0 policy and starting state

Applied the November 23 Option B decision: ADRs explain canonical Architecture
and Tech Stack. They remain generated artifacts, not an independent editing
scope or a human-approved decision ledger. No Database/schema/API/previous-ADR
inputs, approval records, supersession model or new editing lifecycle were added.

Read the completed `BACKEND_ADR_DEPENDENCY_AND_HISTORY_AUDIT.md`, relevant S5
documentation and actual ADR/S5 source. The old audit's undecided product status
is historical; this instruction supplies the approved D0 decision. The audit was
preserved rather than rewritten. No applicable repository/ancestor AGENTS.md was
found. Branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`, index empty.

`MAPPR_CROSS_ACCOUNT_HANDOFF_2026-11-23.md` was absent from this checkout and the
checked Desktop/Downloads/Documents/Temp transfer locations. It was not read or
fabricated. Implementation follows the explicit, self-contained D0/D1 instruction;
any additional requirements in an untransferred handoff remain unverified.

## 2. Exact files changed by D1

| File | Change |
| --- | --- |
| `src/schema/adr.ts` | Added generation-only strict schema, exact source-fact helpers, coverage/identity validation and generated-text safeguards. Existing legacy JSON/read schemas remain unchanged. |
| `src/services/adr.ts` | Replaced speculative rejection prompt; supplies only existing canonical inputs and derived literal source facts; uses strict validation inside existing provider retry handling and rechecks returned output. Removed silent subject filtering. Provider diagnostics are redacted. |
| `src/services/adrRender.ts` | Removed hardcoded Accepted status; distinguishes canonical evidence, generated interpretation, hypothetical implications and unverified legacy alternatives. Optional source argument preserves existing two-argument callers. |
| `src/routes/adr.ts` | Existing legacy Markdown route passes its already loaded canonical context to the renderer. POST/auth/accounting/upsert logic unchanged. |
| `src/middleware/artifactReads.ts` | Guarded ADR Markdown branch passes the existing coherent canonical context. No read/export guard change. |
| `src/services/artifacts/registry.ts` | ADR-only generator and renderer markers. Input selection, shared hashes, storage keys, global policy and other kinds' versions unchanged. |
| `tests/artifacts/adr-derived.test.mjs` — new | 43 pure/service/prompt/render/version tests with mocked AI. |
| `tests/artifacts/artifact-safety.test.mjs` | Ten additional actual-router/S5 tests over mocked SQL/provider boundaries; scoped ADR provider-output fixture. Existing tests retained. |
| `tests/artifacts/schema-export-boundary.test.mjs` | Existing version/fingerprint regression now expects ADR D1 markers while retaining SQL/Mongo markers. |
| `tests/changes/overview-preview-apply.test.mjs` | Fixture seeding uses the registry generator version instead of hardcoding the old version for every artifact. No lifecycle assertions or application editing code changed. |
| `tests/fixtures/s4k-contract.json` | Recaptured from existing offline HTTP test: three ADR generator-version values updated to D1; no S4K envelope or operation changes. |
| `tests/fixtures/db-schema-reference-manifest.json` | Refreshed existing transfer checksum/byte count for the changed `artifactReads.ts` call site. Schema protocol/raw numeric fixtures and conformance results unchanged. |
| `BACKEND_ADR_D1_TRUTHFUL_GENERATION.md` — new | This handoff. |

## 3. Prompt, grounding and validation

`adrSourceFacts` and `createAdrGenerationSchema` keep the existing subject types:
`tech_stack`, `architecture_node`, `architecture_edge`. Exact case-sensitive
category/node/from:to identities are retained. No new stable decision identity
is invented; ambiguous edge encodings or selected subjects fail validation.

For new generations:

- Every canonical technology category requires exactly one record. Unknown and
  duplicate subjects, ambiguous categories, selected ambiguous nodes/edges,
  dangling selected edges and unsupported subject types fail; none are filtered
  away as a successful generation. Architecture records remain optional.
- `decision` must equal the source choice or the deterministic description of
  the selected node/edge. `context` must equal the explicit stack rationale
  verbatim, or the server's unknown-rationale statement. Architecture has no
  dedicated rationale field, so it receives an explicit unknown-rationale context.
  Source descriptions/edge labels are facts, not invented reasons for choosing them.
- New output rejects additional properties, including status/approval/supersession
  fields. Required strings must be nonblank. Whitespace in actual nonblank source
  rationale is retained; source values are not normalized or rewritten.
- New `alternatives` is always `[]`. Inputs supply no structured historical
  rejection evidence. Reusing `reasonRejected` for hypothetical comparisons would
  misrepresent its existing JSON meaning, so no invented rejection entries are
  accepted. Legacy populated arrays remain readable.
- Optional `consequences` entries begin with `Potential: ` and must contain a
  nonblank implication. Empty consequences are valid when implications are unknown.
  Generated title/implication text rejects approval/supersession terminology and
  explicit historical deliberation/rejection formulations. Canonical rationale
  itself remains verbatim evidence, not a declaration of human approval.
- An empty generated set is valid when no mandatory Tech Stack subjects exist;
  it cannot silently omit a nonempty Tech Stack. Accepted record ordering is
  preserved; renderer grouping/numbering stays compatible.

The same generation-only schema is supplied to `generateStructured`, putting
grounding failures inside its established schema correction/provider fallback
path. A second service-boundary parse rejects even a mocked/incorrect provider
adapter that ignores that schema. `AdrValidationError` retains the existing 502
`adr_failed` route behavior; publication/accounting is not reached on invalid output.

These checks do not prove the truth of arbitrary natural-language implications.
They are visibly hypothetical, not accepted reasoning. English wording checks
are not a multilingual truth detector. Exact source equality and the prohibition
on generated rejection entries provide the stronger deterministic guarantees.
No claim of historical human reasoning is inferred from subject matching.

## 4. Truthful presentation and legacy compatibility

Markdown labels records **Generated architectural explanation**, explicitly
states that no human approval/supersession is established, and separately shows:

- Canonical source facts and source rationale from the already captured context.
- Stored/generated context and description, identified as generated interpretation.
- Hypothetical implications, not verified outcomes.
- Populated legacy alternatives as **unverified legacy alternatives**, retaining
  their text without presenting it as evidence of actual consideration/rejection.

Stored prose is blockquoted so multiline content does not become new unquoted
status headings. If a two-argument renderer caller has no source context, it says
source rationale is unavailable; it does not infer evidence from the stored prose.
Legacy payloads are neither migrated nor mutated by reads/rendering.

Public JSON fields/types and routes remain unchanged:

```text
POST /maps/:id/adrs  -> 201 {mapId,techArchHash,adrs,createdAt,updatedAt}
GET  /maps/:id/adrs
GET  /maps/:id/adrs?freshness=tracked
GET  /maps/:id/adrs?freshness=tracked&includeStale=true
GET  /maps/:id/adrs/markdown
```

The ADR item still contains
`subjectType,subjectId,title,context,decision,alternatives,consequences`.
No status, evidence, approval or decision-history wire fields were added.

Version markers are scoped:

```text
generatorVersion(adrs) = adrs:derived-d1-v1
rendererVersion(adrs)  = adrs-render:v2
```

Old `adrs:s5a-1` generations become `stale/generator_changed` under existing S5
rules. Legacy JSON and owner stale inspection preserve their payloads/generation
identities. Current-only Markdown export remains blocked for stale generations;
there is no new stale-export bypass. The pure renderer still handles legacy
arrays truthfully. Regeneration is explicit; no read automatically invokes AI,
rewrites provenance or consumes allowance. Frontend renderers must remove any
independent hardcoded Accepted labels; no frontend code was changed here.

## 5. Preserved publication and dependency safeguards

The existing S5 capture, relevant-input fingerprint, parent-map/row lock order,
same-slot guard, exact generation snapshots, legacy archival, atomic publication
and usage settlement are unchanged. Daily admission, failure cleanup, ownership,
Origin checks, fresh/current exports and owner-only stale inspection remain active.

Only canonical `techStack` and `architecture` participate. A Database-only or
unrelated change can retain freshness; changing the selected canonical inputs
makes old output stale. `techArchHash`, `legacyTechArchHash`, storage keys and
`ARTIFACT_POLICY` were not changed. README/Environment Variables/Deployment
sources, writers and versions are unchanged. README's existing artifact-availability
rendering can reflect ADR freshness through its existing S5 resolver.

D2 strict revision/cross-slot ADR head CAS is **not implemented**. The earlier
selective-input/same-hash behavior remains. D3 history APIs, decision approval,
supersession, independent Preview/Apply/Reject and new migrations remain absent.
Shared editing source and Database Schema P3 availability gates are unchanged.

## 6. Offline verification and exact commands

Commands ran from the backend root with Node 24.14.1. `tsx` failed inside the
Windows sandbox before tests started (`uv_os_get_passwd ENOMEM`); authorized
outside-sandbox reruns used mocked database/provider boundaries. No actual
PostgreSQL or AI service was contacted. HTTP tests use ephemeral loopback fixtures,
not a production application service or manual browser session.

Final focused command, exit 0: **54 passed, 0 failed, 0 skipped**. This includes
43 new pure/service tests, ten new S5/HTTP tests and the existing marker regression.

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern="ADR D1" tests/artifacts/adr-derived.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs
```

Affected fixture regression/capture, exit 0: **7 passed, 0 failed, 0 skipped**.
`MAPPR_S4K_WRITE_FIXTURES=true` was set only for that child invocation:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern="S4K B3 Preview captures|S4K B4 Apply commits|S4K B5 frontend fixtures|R8 .*captures immutable|R9 .*Apply commits exactly" tests/changes/overview-preview-apply.test.mjs
```

Transfer-manifest refresh, exit 0: **1 test passed**, retaining all 83 pure
conformance scenarios. `MAPPR_DB_SCHEMA_WRITE_FIXTURES=true` was set only for it:

```text
node --import tsx --test --test-reporter=tap tests/changes/db-schema-conformance.test.mjs
```

Final combined command, exit 0: **1,648 tests total; 1,643 passed, 0 failed,
5 skipped, 0 cancelled**. Fixture-write flags and all five
`MAPPR_S4F/S4G/S4H/S4I/S4J_PG_TEST_CONFIG` opt-ins were unset in the test child.
The fixed-port local-browser-mode test was excluded by name; no browser testing
was performed. The five skips are optional Architecture, Tech Stack, Database,
Design System and Development Plan PostgreSQL projection tests, not passes.

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/artifacts/adr-derived.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/schema-json.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/changes/architecture-changes.test.mjs tests/changes/tech-stack-changes.test.mjs tests/changes/database-changes.test.mjs tests/changes/daily-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

Coverage includes R1-R10/numeric transport, S4K B1-B5, S5 exports/provenance,
shared editing/replay/rejection, history, authorization, quota and generation races.
Mocks establish behavior at those boundaries, not native SQL locks or atomicity.

Other final checks:

| Command | Actual result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0; ignored `dist` output refreshed. |
| `npm.cmd run lint` | Unavailable, exit 1: missing `lint` script. No lint configuration/dependency exists; no tooling was added. npm also reported its sandboxed log-directory write failure. This is not a lint pass. |
| `git diff --check` | PASS, exit 0; existing LF/CRLF warnings only. New/untracked D1 files also receive explicit whitespace checks. |

The first HTTP-focused run had 51 passes/1 failure because a test attempted four
generations on one two-unit allowance day. Fixed the fixture to use separate
synthetic days; no quota policy was weakened. The first expanded regression had
1,636 passes/7 failures/5 skips: its shared seeder hardcoded the old ADR marker,
making supposed-current seeded artifacts correctly stale. Fixed the seed and
recaptured existing S4K fixture metadata; final regressions pass without weakening
freshness or lifecycle assertions. Test counts above overlap; they are not additive.

Synthetic logs and the preservation baseline remain in the operator Temp
directory as `mappr-adr-d1-*.log` and
`mappr-adr-d1-preservation-baseline.json`, outside the project.

## 7. Limitations, preservation and stop point

No incompatible JSON envelope or persistence-model change was needed. Supporting
structured hypothetical alternatives, formal approvals or supersession later
would require its own reviewed contract; it is not hidden in legacy field names.
Live provider adherence, native PostgreSQL publication/concurrency, frontend
labels, native exporter behavior and browser integration remain unverified.
The missing cross-account handoff and absent lint setup are explicit limitations.

The persistent SHA-256 baseline covers 253 pre-existing nonignored project files.
Final preservation verification passed, exit 0: the 11 intended existing files
changed and the two intended files (test and report) were added. The other
**242 pre-existing files are byte-identical** to the baseline; zero missing,
unexpected or whitespace-error paths were found. HEAD, branch and index match
the baseline. The result is retained as `mappr-adr-d1-preservation-result.json`
in Temp.
Earlier audit/reports/contracts, remaining fixtures, S4I/S4J/S4K/R1-R10 source,
canonical schemas, migrations, operator/recovery tooling, release gates and
package files were preserved. No ignored private configuration/evidence was read
or modified. HEAD/branch/index remain unchanged; no commit or push occurred.

**D1 COMPLETE for bounded offline review**, with the documented lint/handoff and
native/frontend limitations. No D2/D3/D4 or other view was started. Database Schema
P3 mounting restrictions and native/browser verification requirements remain.
No deployment, feature activation, service restart, migration or roadmap mutation
occurred. Stop for independent review; explicit authorization remains required
before any next stage or release.
