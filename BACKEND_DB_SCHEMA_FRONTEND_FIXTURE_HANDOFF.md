# DB Schema frontend fixture and numeric-fidelity handoff

2026-11-21. **BLOCKED for frontend P1 certification.** The versioned synthetic
fixture/evidence bundle is prepared and verified. Both schema modes have confirmed
numeric precision loss in tracked GET, Preview and Apply response paths. History
preserves the simulated stored numeric tokens on the wire, but ordinary JSON
decoding still rounds them. No application repair or policy change was made.

## Recovery and scope

Before the final interruption, inspection and fixture capture were complete:
87 protocol scenarios, export/conformance/reference assets, 17 raw JSON files,
16 numeric-boundary probes and five passing focused tests. Full regression and
TypeScript/build checks had been launched. The function cell/result envelope was
no longer recoverable, but the completed regression TAP log was: **1462 passed,
0 failed, 2 skipped**. This was not assumed from a screenshot or rerun needlessly.

After resuming, recovered the original 69-file SHA-256 baseline, checked Git and
all existing outputs, and confirmed that only two existing test files changed.
Application source, frozen contracts and R1–R10 work remain byte-identical. The
remaining coverage check found that the mixed fixture used an unchanged canonical
revision. Added actual Overview Preview/Apply captures to that existing sequence,
bringing protocol captures to 89, and verified its real canonical summary diff.
Rechecked the final saved bundle without write mode. Completed this report and
reran only TypeScript/build/diff checks whose process results had been lost.

Read/reused the unchanged frozen contract, final frontend ACK and R4/R5/R7–R10
handoffs alongside current source/serializers/tests. No applicable AGENTS.md was
found. `FRONTEND_DB_SCHEMA_R1_R10_INTEGRATION_AUDIT.md` is not present; the user's
precise transferred requirements governed. Frontend source was not assumed
accessible. No frontend P1–P5 work or new backend implementation stage began.

## Exact files added or extended

Two existing test files were extended:

- `tests/changes/overview-preview-apply.test.mjs`: invokes the new capture helper
  using its existing real engine/HTTP and mocked transaction/provider fixture.
- `tests/artifacts/schema-export-boundary.test.mjs`: records real guarded export
  responses and explicitly labeled typed-error injections.

New files:

| File | Purpose |
| --- | --- |
| `tests/changes/db-schema-contract-capture.mjs` | Test-only HTTP capture, replay/sequence assertions and raw-token probes. |
| `tests/changes/db-schema-conformance.test.mjs` | Executable pure-policy conformance and reference-manifest generation/checking. |
| `tests/changes/db-schema-bundle-integrity.test.mjs` | Saved bundle, raw-byte hash, transfer integrity and installed pg decoder checks. |
| `tests/fixtures/db-schema-contract.json` | Main v1 bundle: 89 complete actual HTTP request/response examples. |
| `tests/fixtures/db-schema-export-contract.json` | 36 export HTTP captures and 5 separately labeled frontend robustness inputs. |
| `tests/fixtures/db-schema-conformance.json` | 83 actual pure-validator/renderer input/output cases. These are cases within a test, not 83 separately counted tests. |
| `tests/fixtures/db-schema-reference-manifest.json` | Version/provenance/checksums for 27 transfer files. |
| `tests/fixtures/db-schema-raw/numeric-source.json` | Exact synthetic source numeric probe, not private proposal evidence. |
| `tests/fixtures/db-schema-raw/{relational_schema,document_schema}.{boundary}.json` | 16 exact response-body text files; boundaries listed below. |
| `BACKEND_DB_SCHEMA_FRONTEND_FIXTURE_HANDOFF.md` | This report. |

The eight raw boundary stems per mode are `numeric_tracked_before`,
`numeric_preview`, `numeric_preview_replay`, `numeric_apply`,
`numeric_apply_replay`, `numeric_tracked_after`, `numeric_history_adjacent` and
`numeric_history_wide`. These are original HTTP **body** bytes as UTF-8 text;
selected headers/status are separately retained in the main bundle. Each response
file has its SHA-256 recorded there. Do not format/rewrite raw fixtures.

## Bundle usage, provenance and coverage

`fixtureVersion:1`, common API `contractVersion:1`. Each protocol scenario has a
unique ID, artifactMode, method/path, relevant request headers/body, exact selected
response headers/status, complete response body and expected compatibility result.
Sequence IDs, predecessor IDs and reset-state references identify dependencies.
Resets reference transferred canonical/R1/R4 fixtures and their explicit overrides.

All captures use synthetic maps, UUIDs, timestamps, user instructions and generated
records. An established signed owner cookie is supplied privately by the test;
cookies, Set-Cookie, secrets, internal prompts and private proposal evidence are
not transferred. Availability is injected only inside the offline fixture; the
real release/local gates are unchanged. Do not treat these examples as evidence
that schema editing is enabled or copy synthetic IDs into an application database.
Date/connection/ETag transport headers are excluded; fixture proposal clocks are
synthetic. Selected content/cache/Cookie-variation/replay/retry/revision/generation/
render headers retain their actual captured values.

Actual bodies are not hand-constructed. Fixture replay checks normalize only
transient transport identities, timestamps and fingerprints, preserving UUID
equivalence relationships; stored examples retain actual captured synthetic
values. Raw-byte hashes and decoded-body equality are checked separately.
Evidence token annotations and fixture bookkeeping are outside API bodies; they
are not new wire fields or JSON-number-to-string conversions.

| Coverage | Evidence |
| --- | --- |
| Both selected artifact modes | 43 relational and 42 document scenarios, plus 2 API and 2 Overview captures in the mixed sequence. |
| Tracked reads | Fresh older version/source, generated-empty, readable/edit-ineligible legacy, post-Apply and numeric before/after. |
| Preview | Complete container add/update/remove and nested deltas, full before/after metadata, exact affectedSections, impacts/context, original ready replay and replay after Apply/expiry. |
| Apply | Complete authoritative receipt, original replay, tracked post-Apply record and original replay after later revision/regeneration/expiry. |
| Reject | HTTP 200 original-base receipt after map advancement and identical replay. |
| Safety/errors | Missing/unverified/stale/invalid generations, legacy bases, revision/head/source-binding conflicts, malformed operations, no-op, provider failure, daily allowance and global capacity. |
| Mixed history | Actual SQL R2, document R3, API R4 and Overview R5 commits; ordered recorded events plus truthful canonical diff. Adjacent/wider numeric histories remain separate. |
| SQL conformance | Pinned Unicode collisions/filename vectors, byte boundaries, quoted delimiters/injection-looking names, deterministic and forced-collision symbols, generated joins/composite PKs/scalar FKs, SCC cycles, enum bytes/Unicode and all three SQL outputs. |
| MySQL capacity | Exact 3072/3073-byte, 16/17-part and 64/65-required-secondary-index cases. These certify only the frozen declared-index algorithm, not native indexed-value capacity. |
| Mongo conformance | All four id/_id outcomes in both orders/required variants, optional identity, readable/exportable but edit-ineligible custom identity, special own properties, references/arrays/descriptive embeds, namespace and dot/dollar/name boundaries. |
| Exports | Three SQL successes, Mongo success, real renderer failures, every one of the ten trusted 422 reasons, untrusted/unknown/malformed internal failures sanitized to 500, and S5 precedence. |

`key_limit_exceeded` and other trusted reason-vocabulary injections are explicitly
synthetic boundary tests, not invented runtime renderer capabilities. The five
malformed/unknown/non-JSON/hostile-message 422 examples are **frontend robustness
inputs, not backend captures**. Their expected fixed-message/no-download/no-cache/
no-regeneration behavior comes from the accepted frontend policy; no frontend
adapter was executed. Real backend unexpected failures remain sanitized 500.

## R4 and reference transfer inventory

Transfer the bundle/supporting assets and the 27 exact paths in the reference
manifest. It includes the existing R4 report, actual `documentRender.ts`, document
schema, R4 tests/fixtures, the frozen contract/final ACK, R5/R7–R10 evidence,
SQL naming/enum/render code and fixtures, and the pinned reference/extractor.
Keep the reference file's license/provenance. Byte and normalized-LF hashes are
both supplied so line-ending-only transport changes are distinguishable.

Pinned MySQL reference:

```text
version: mysql-8.4.0
source: mysql/mysql-server/mysql-8.4.0/strings/ctype-utf8.cc
source SHA-256: 0804d0c588d2615b4ac451d32fb772d3726950327da460405310cd85c364d2f6
semantic data SHA-256: bbbeadc0b0e689c578d51c62caba5d4dad39ebd75751cef6a3f971720bd5ca9a
reference file SHA-256: ff531ab0f3fcd60812140ae190159f652f76b1b5b641cbfdb6d70af32d477ea1
entries: 696 lower-map, 1510 filename-map
```

No live source download or replacement mapping was used. The tests verify actual
lookup data against the pinned digest, not JavaScript lowercase/normalization.
R4's 119 existing tests also pass in the recovered regression run. This resolves
the missing **transfer evidence**; native Mongo validator enforcement is not
established by that evidence.

## Confirmed exact-number incompatibility

Each mode has eight raw HTTP probes, each checked at three locations: container
extension, nested column/field extension and FK/reference relationship metadata.
The probe includes nested arrays and these distinct lexical tokens:

| Synthetic source | Tracked/Preview/Apply emitted JSON |
| --- | --- |
| `9007199254740992`, `9007199254740993` | Both `9007199254740992`. |
| `-9007199254740992`, `-9007199254740993` | Both `-9007199254740992`. |
| `0.123456789012345678901`, `0.123456789012345678902` | Both `0.12345678901234568`. |
| `1e3` | `1000`: lexical change, equivalent value. |
| `1.0000000000000001e+0` | `1`: actual value precision lost. |
| `9.007199254740993e15` | `9007199254740992`: actual value precision lost. |

These findings use original response text and JSON.parse **source-context tokens**,
not stringify of decoded numbers as proof. Distinct-token and ordinary-decoding
assertions serve different purposes. No numeric API value was replaced by a string.

| Public boundary, both kinds | Exact source/storage evidence | Actual wire result |
| --- | --- | --- |
| A. Tracked GET before Preview | Exact mock payload text and verified fingerprint. | LOSS: decoded record is reserialized with rounded numbers. |
| B. Ready Preview and replay | Private source capture retains original tokens; ready candidate/delta and saved Preview are decoded review projections. | LOSS on both original and replay. Stored Preview JSON is already rounded by JSON.stringify before persistence. |
| C. Apply and original replay | Mock fixed JSONB projection and saved receipt text retain original tokens. | LOSS: RETURNING/reloaded receipt is decoded, then res.json serializes it; original/replay both round. |
| D. Tracked GET after Apply | Mock published artifact text retains original tokens. | LOSS again through the decoded tracked record. |
| E. Adjacent and wider history | Same-query recorded metadata text retains original tokens in the mock. | PRESERVED on wire by R10; ordinary frontend JSON decoding rounds them again. |

Exact implementation boundaries:

- Installed `pg-types/lib/textParsers.js` registers JSON/JSONB (OIDs 114/3802)
  using JSON.parse. A new connection-free test invokes the actual installed JSONB
  decoder on the raw probe and proves positive/negative/decimal collapse.
  `src/db/pool.ts` installs no alternative parser; no source parser override was
  found. This establishes the decoder behavior without connecting to PostgreSQL.
- `src/services/artifacts/provenance.ts:storedArtifacts` retrieves both decoded
  record and exact payload_text. `registry.ts:serializeArtifact` and
  `middleware/artifactReads.ts` serialize the decoded record, ending in res.json.
- `changes/engine.ts` builds the artifact Preview from decoded candidates and
  stores `JSON.stringify(response)`; `changes/dbSchemaCommit.ts` also decodes the
  immutable source for validation. The separate source text is not an exact
  public review representation. Replay returns the saved decoded Preview.
- The R9 JSONB projection preserves raw source values in the simulated stored
  artifact/history/receipt. However, Apply returns `RETURNING p.apply_receipt`
  as a decoded object, and replay returns `proposal.apply_receipt`; both go through
  `routes/changes.ts` res.json. Storage evidence is not wire-fidelity evidence.
- `schemaHistory.ts:recordedMetadata` uses the metadata text plus source-context
  token validation/JSON.rawJSON. Both history responses preserve the synthetic
  source tokens, including exponent spelling. A later ordinary response.json()
  style JSON decoder still cannot distinguish all values. Actual frontend code
  and browser behavior were not inspected or run.

**Certification stops here.** A preview can show rounded metadata while the
approved artifact/immutable stored history retains distinct exact values. This
is a backend transport/review incompatibility, not merely a frontend parser
issue. An exact-number frontend parser alone cannot recover tokens already lost
on GET/Preview/Apply. Existing Number-based equality checks are not proof that
reviewed values and stored raw values are identical.

Native PostgreSQL JSONB normalization remains unverified: exponent notation,
whitespace/key order and numeric spelling may normalize in the database. These
fixtures establish fidelity relative to supplied synthetic stored-text evidence,
not that PostgreSQL preserves every original input lexeme. Real numeric values,
especially the distinct integers, must remain distinguishable. No claim is made
that the SQL projection has been executed or exact native receipt persistence
proven. No repair or new wire field was introduced to obscure this limitation.

## Actual verification

Fixture generation used `MAPPR_DB_SCHEMA_WRITE_FIXTURES=true` only in the test
child process, then final verification ran with it unset. Initial new-fixture
failures were an empty-base helper constructing an update for no container and
an overbroad leak check rejecting legitimate Vary: Cookie. Corrected only those
test assertions/helpers; no application policy was weakened.

Final saved-bundle command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern=DB.schema tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/db-schema-conformance.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/changes/overview-preview-apply.test.mjs
```

**5 passed, 0 failed/skipped/cancelled; exit 0**, after the real canonical-history
capture was added. Assertions intentionally prove the observed precision defect;
test PASS does **not** mean the wire is lossless. All five test bodies collectively
check 89 protocol examples, 36 exporter examples, 83 conformance cases, 16 numeric
boundaries/48 locations, raw file hashes and 27 transfer-file checksums.

Recovered completed full regression command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

Complete TAP: **1462 passed, 0 failed, 2 skipped, 0 cancelled; 1464 total**.
This run preceded the two additional canonical capture scenarios within the
existing fixture test; that final fixture test and all bundle checks then passed
again as above. The interrupted tool's process exit envelope was unavailable;
the full completed TAP/log was recovered, not fabricated. No broad regression
was rerun unnecessarily. The 1457 pre-existing regressions remain intact.
Two optional S4I/S4J isolated PostgreSQL tests were skipped, not counted as passes;
their configuration was cleared only in the child process. The fixed-port local
browser fixture was excluded by name. Ephemeral HTTP listeners are test fixtures,
not production services or manual browser tests.

| Check recovered/re-executed after interruption | Actual result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `git diff --check` | PASS, exit 0; existing LF/CRLF notices only. |

Tests ran outside the sandbox with approval for the established Windows tsx
limitation. No dotenv/private operator configuration, native database, provider
credential, real AI transport or hosted service was used.

## Preservation, outstanding gates and decision

Original baseline: 69 modified/untracked project files, **67 byte-identical**;
only the two existing test files listed above were extended. All application,
R1–R10, frozen policy, migration and gate files match their original hashes.
New files are only the test/helper files, fixture assets and this report.
Branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850` and empty
index are preserved. Temporary synthetic verification logs are retained outside
the project; no credential or recovery evidence was read or altered.

Remaining mandatory native work includes isolated PostgreSQL JSONB source/
projection/receipt round trips and real concurrency/atomicity, and native
PostgreSQL/MySQL/SQLite/Mongo exporter/profile/validator tests. Frontend integration
and coordinated later browser verification are also outstanding; none is
authorized or completed by this bundle.

**Final verdict: BLOCKED for frontend P1.** R4 transfer evidence and versioned
protocol/conformance assets are available. Exact-number evidence is sufficient
to establish a real incompatibility; it is not simply missing evidence. The next
recommended task is review and separately authorize bounded lossless numeric
transport/review remediation for tracked GET/Preview/Apply/replay, coordinated
with the frontend's exact-number decoding requirements. Do not repair this by
stringifying numbers, dropping metadata or silently weakening the frozen policy.
After an approved fix, refresh only affected captures and reverify native numeric
semantics under separate authorization before claiming end-to-end fidelity.

No frontend P1–P5, native engine/database operation, migration, live AI, browser
test, service restart, gate change, commit, push, deployment or activation occurred.
Stop for independent review. Deployment remains prohibited until universal
editing and verification across required views and explicit release approval.
