# README R8 — Owner history, revision privacy and HTTP fixtures

Recovery completion: December 4, 2026. Authority: frozen README contract Sections
16–17, particularly 16.2 and 16.5–16.9. This report covers backend implementation
and offline mocked verification. Production README editing remains disabled.

## 1. Recovery and interruption evidence

The existing R8 implementation, tests and completed fixture packet were recovered
from the working tree. No R8 report existed. The original pre-R8 inventory was
available in Temp as `mappr-readme-r8-preservation-baseline.json`: 284 backend and
285 frontend nonignored files, original branches/HEADs, statuses and empty staged
indexes. It was preserved, not recreated as retrospective evidence.

The saved `mappr-readme-r8-combined-final.log` contains a complete final TAP run:
2,265 passed, zero failed, five optional PostgreSQL skips, 2,270 total. The saved
R3–R7 regression log contains 421 passes, zero failures/skips. The saved build log
contains the completed production `tsc` build. The fixture manifest already records
132 captures and the final bundle identity below. These were inspected rather than
inferring completion from the screenshot's isolated EXIT=0 or byte count.

Recovery independently reran the 87 focused tests and the combined command with
explicit process exit capture. No application source, test, fixture or source pin
needed a further correction during this final recovery. The only additional
project file created during recovery is this handoff. Recovery logs and comparison
results are in Temp; they do not replace the original baseline.

No applicable backend AGENTS.md was found in accessible repository/ancestor
locations. A broad parent-directory enumeration was denied; that inspection's
status 1 was unrelated to test/application behavior. The frozen contract and
R3–R7 handoffs remain intact. The frontend R2 compatibility audit was inspected
read-only during R8; no frontend file was changed. The previously missing master
cross-account handoff was not fabricated.

## 2. Exact R8 file inventory

These are changes against the original pre-R8 inventory, not every path in the
already dirty Git status. All implementation and fixture paths in this section
already existed before this final recovery.

| Existing path modified by R8 | Bounded change |
| --- | --- |
| `src/app.ts` | Mount the read-only README history router. |
| `src/routes/iterate.ts` | SQL-projected defensive public revision summaries. |
| `src/routes/diff.ts` | Coherent owner check, private README events and public-only evidence projection. |
| `src/services/changes/readmeCommit.ts` | Export the existing pure receipt verifier as `verifyReadmeAppliedReceipt`; no publication/decision semantics changed. |
| `tests/auth/map-edit-authorization.test.mjs` | Support bounded read-only history transactions separately from mutation counting; retain concealed-404 assertions. |
| `tests/revisions/revision-safety.test.mjs` | Recognize the real read-only transaction and history query boundaries. |
| `tests/changes/overview-preview-apply.test.mjs` | Shared SQL simulator snapshot support, R8 test registration and explicit old-capture header compatibility. |
| `tests/changes/readme-commit-cases.mjs` | Read the simulator's coherent transaction snapshot in the existing committed-evidence fixture. |
| `tests/changes/db-schema-contract-capture.mjs` | Verify the narrow shared-diff header transition on comparison copies. |
| `tests/changes/db-schema-bundle-integrity.test.mjs` | Follow the explicit retained source-transition chain. |
| `tests/changes/db-schema-conformance.test.mjs` | Follow the same pinned chain without changing original fixture bytes. |

| New path | Responsibility |
| --- | --- |
| `src/routes/readmeHistory.ts` | List/detail GET and implicit Express HEAD, safe responses and identity headers. |
| `src/services/readmeHistory.ts` | Owner snapshot, selection/protection, strict snapshot projection, timestamps and keyset pagination. |
| `src/services/readmeHistoryEvidence.ts` | Fixed README-marker SQL and independent retained event/receipt/source validation. |
| `tests/changes/readme-history-cases.mjs` | 85 real-handler mocked cases and the deterministic R8 capture producer. |
| `tests/changes/readme-r8-fixture-integrity.test.mjs` | Two packet/source-pin integrity tests. |
| `tests/fixtures/readme-r8-contract.json` | Version-1 frontend contract packet with 132 HTTP scenarios. |
| `tests/fixtures/readme-r8-manifest.json` | Exact bundle/raw-file byte lengths and SHA-256 hashes; producer identity. |
| `tests/fixtures/readme-r8-raw/*.txt` | 132 exact captured response-text files, including empty HEAD bodies. |
| `tests/fixtures/readme-r8-source-transition.json` | Current implementation pins and one explicit R7 verifier-export transition. |
| `tests/fixtures/readme-r8-source-transition.mjs` | Strict retained/current pin verifier. |
| `tests/fixtures/readme-r8-http-compatibility.mjs` | Assert only the approved no-store/Vary Cookie diff-header transition on old comparison copies. |
| This report | Final recovery, implementation and verification handoff. |

There are 11 changed existing paths and 143 new paths including this report.
No original file was deleted. No migration, dependency, configuration, release
gate, frozen contract or frontend source was changed.

## 3. Owner-only generation-history HTTP contract

Implemented routes:

```text
GET /maps/:id/readme/generations
HEAD /maps/:id/readme/generations
GET /maps/:id/readme/generations/:generationId
HEAD /maps/:id/readme/generations/:generationId
```

`readReadmeHistory` uses the existing bounded `artifactReadTransaction`:
REPEATABLE READ, READ ONLY, statement/lock timeouts, rollback and release. Every
request requires an established session, then a map/actor owner query before
readiness, archive, cursor-boundary or protection disclosure. Generation queries
are scoped by map and `artifact_type='readme'`. Missing/non-owned maps and
foreign/missing/wrong-kind generations are concealed uniformly. Owner proof is
repeated for every page. No mutation middleware is treated as read authorization.

Every success is HTTP 200 JSON with `Cache-Control:no-store`, Vary including
Cookie and existing CORS variation, and `X-Mappr-Current-Revision` matching the
body. Detail alone sets `X-Mappr-Artifact-Generation`, matching the requested/body
generation. Express HEAD runs the same handlers/checks and returns no body.
Errors have no success-only identity headers or private details:

| Status | Body |
| --- | --- |
| 400 | `{"error":"invalid_request"}` |
| 401 | `{"error":"session_required"}` |
| 404 | `{"error":"not_found"}` |
| 503 | `{"error":"revision_not_ready"}` |
| 503 | `{"error":"artifact_safety_not_ready"}` |
| 500 | `{"error":"internal_error"}` |

History performs no writes, archival, generation, AI usage or quota settlement.
The simulator rejects writes/locks in read-only requests and tests compare all
map/revision/proposal/generation/usage/attempt/provider state before and after.
This is offline execution evidence, not proof of native PostgreSQL permissions.

## 4. DTO, provenance and protected selection

Projection follows frozen 16.6 exactly. The common fields are contractVersion,
mapId, artifactType, currentRevision, selectedGenerationId, readMode,
inspectionOnly and protection. List adds generations and pagination; detail adds
one generation with document and reviewEvent. Metadata contains only the 13
declared generation fields. Document contains only mapId, version, overview,
gettingStarted, createdAt and updatedAt. ReviewEvent contains only revision,
proposalId, baseArtifact, diff and publication. No raw archive root, prompt,
private request capture, model diagnostics or approval/status properties escape.

Generated records retain their original source revision/fingerprint/generator;
publishedAt equals recordedAt, with null review fields. Reviewed records require
their same-map README parent and original committed proposal/receipt/event. Their
applied revision, storage version and sourceRevision agree. Validated delta flags
determine content_edit versus source_reaffirmation. Legacy and legacy_edit map to
legacy_archive only after declared saved-structure validation, with unknown source,
generator, publication and review metadata explicitly null. Legacy extensions
are not revalidated with R4's strict new-provider schema.

Snapshot payload hashes, map/storage bindings, original source text and recorded
policy fingerprints are checked before projection. Parent records, when present,
must be retained same-map/readme evidence with valid payload/source bindings.
All page rows, the limit+1 continuation row and cursor boundary are validated;
corrupt entries are never filtered into an apparently valid partial result.

Selection reuses unchanged R3 `readmeProtection` and `resolveArtifact` rules in the
same snapshot. The latest verified reviewed head remains selected even when stale;
older fresh generated records cannot replace it after A→B→A. The same latest head
can become fresh again without rewriting its source identity. Selected and fresh
are independent, including selected generations outside the page. Unprotected
maps retain S5 selection. An unarchived source-unknown row gains no invented UUID
or archive from a GET. Valid empty history returns 200 with no entries.
Missing/contradictory protected partners fail closed with the safe safety error.

## 5. Independent retained-event validation

`readReadmeEvents` reads only authorized in-range recorded evidence. It calls the
existing R7 `verifyReadmeReady` and newly exported pure receipt verifier, reusing
R5 operation reconstruction, exact candidate and historical delta validation.
It checks original request intent/processor, sourceReview for reaffirmation,
proposal/map/actor/base revision, unchanged canonical source, full candidate/diff,
policy, parent, payload hash, generation/publication, original receipt and captured
protection. Stored eventVersion must be 1; the public event is the five-field
projection. Orphan/contradictory markers and duplicate revisions fail safely.

The reader does not call an Apply function, rebase an old proposal or compare a
historical event against today's generation. Historical parent receipt protection
must agree with the original captured protection. Per-event /diff validation is
restricted to `(from,to]`; unrelated private corruption outside that interval is
not opportunistically inspected. History selection still performs R3's required
whole protection-chain validation. These are distinct purposes.

## 6. Exact timestamps, cursors and JSON values

Metadata recording time uses fixed PostgreSQL `to_char(... AT TIME ZONE 'UTC',
'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`. It is calendar-validated UTC with exactly six
fractional digits and never passes through JavaScript Date. Generated/review
publishedAt is that same string; legacy publishedAt is null. Saved payload dates
are validated for calendar and explicit timezone, then copied verbatim, including
retained spaces, offsets and fractional precision. Current-table dates are not
substituted. Existing private v1 proposal audit-date handling remains unchanged;
it is not used to construct history recording keys or document dates.

List accepts only one canonical decimal limit (default 20, maximum 50) and one
cursor. Detail accepts no query keys. Pagination orders database recording
`(published_at,id)` descending and reads limit+1. Cursor encoding is canonical
unpadded base64url over exact UTF-8 JSON key order `{v:1,mapId,at,generationId}`.
Re-encoding rejects extra/duplicate keys, alternate escapes, whitespace, padding,
invalid UTF-8, wrong map/version/UUID/time and noncanonical input. Boundary identity
and exact microsecond time must match a retained valid record. Two records within
one JavaScript millisecond and equal-time UUID ties are covered. Each request has
its own snapshot; pages across requests are not a frozen snapshot.

Raw SQL payload/source text and the existing scoped `parseSchemaJson`,
`schemaJsonEvidence`, `schemaJsonEqual` and safe raw-number transport preserve the
complete ordered step objects. Unicode, empty strings/arrays, nullable versus
empty commands, nested extensions, prototype-sensitive own keys, huge positive/
negative integers, decimals and exponents remain data. Unknown archive root fields
are excluded. Numbers are not strings or public BigInt. Insufficient/inconsistent
source evidence fails instead of being rebuilt from rounded Numbers.

Captures distinguish 9007199254740992 from 9007199254740993, negative unsafe
integers, 0.123456789012345678901 and 1.234567890123456789e30 through history and
the actual Preview/replay/Apply/replay/tracked/diff paths. Ordinary JSON.parse or
response.json still rounds those values; R9 needs scoped lossless response-text
handling. Pre-JSONB spelling/whitespace is not a storage guarantee.

## 7. Public /versions and owner-specific /diff

`readmeMarkerSql` supplies a fixed server-side predicate for readmeEvent,
diff.readme, and joined README request/Preview/receipt evidence. `/versions`
returns exactly **README documentation updated** for any such row, including
null/scalar/array/mixed markers and joined-proposal-only signals. It never falls
back to a private stored summary when a marker is incomplete. This is read-time
defense; no rows are rewritten. Other summaries, version numbers and creation
times retain their established public behavior.

`/diff` retains public canonical/API/schema access and runs a separate established
owner check in the coherent read snapshot. Public SQL projects only the evidence
required by existing public validators, removes private README event/delta data
and excludes README operations even in mixed malformed markers. It does not
validate hidden events or calculate public hasChanges from them. A README-only
or reaffirmation-only interval with equal canonical data returns public false,
with no readme/readmeEvents. Private corruption cannot fail an otherwise valid
public comparison. Mixed canonical/API/SQL/Mongo information remains visible and
validated; existing decoded/raw inconsistency tests still fail as intended.

For authorized ascending ranges, validated README events set hasChanges true.
Adjacent ranges expose the recorded delta in diff.readme and its identical event;
wider ranges expose ordered readmeEvents only, with no synthesized net delta.
Reverse comparisons retain canonical behavior without invented reverse README
events. Owner malformed in-range evidence fails with fixed internal_error.
Both owner and non-owner responses use no-store and Vary Cookie. No historical
content is installed as current, rendered as historical complete Markdown,
restored or used to authorize an export. Existing current Markdown guards and
optional-support render fingerprints remain unchanged.

## 8. Actual HTTP fixture handoff

The version-1 packet was captured from the implemented Express app over controlled
SQL/provider boundaries, including real existing R7 publication code for review
records. It is not hand-written successful HTTP evidence or native PostgreSQL
evidence. Isolated setup/validator inputs remain synthetic. Only synthetic UUID
aliases and corresponding cursor UUID bytes are normalized; numeric/prose/time
text is retained. Request cookies/Set-Cookie are omitted; relevant origin,
idempotency, fixture session and owner context are declared.

| Asset | Final inventory |
| --- | --- |
| `tests/fixtures/readme-r8-contract.json` | 132 unique scenarios; 302,649 bytes; fixtureVersion 1, contractVersion 1, nativeEvidence false. |
| Bundle SHA-256 | `159f4b0f2a078fb6aba841312524949d6327788780c30142273e8c3f254d0b82` |
| `tests/fixtures/readme-r8-raw/` | 132 files, 108,485 total bytes; individual lengths and SHA-256 in the manifest. |
| `tests/fixtures/readme-r8-manifest.json` | Producer Node 24.14.1, Express 5.2.1; test source SHA `8eefaa159514e8f8f9819498dd9f38c3657f66f072cacbbca61aa90a9328848f`. |
| Source-transition assets | Seven current implementation pins; retained R6/R7 manifests/verifiers and explicit R7 receipt-verifier export before/after pin. |

The packet includes 60 GET 200, 21 GET 500, 23 GET 400, seven GET 404, five GET 503,
two GET 401; two HEAD 200 and one each HEAD 400/401/404/500/503; four POST 200 and
three POST 201. Each scenario records ID, method/path/query, session context,
test/setup sequence and predecessors, expected status, required headers, raw text,
raw-text hash and file path. HEAD files are intentionally empty; raw captures
are checked by hashes, not reformatted to add line endings.

Coverage includes generated/legacy/empty/old-version, first/later reviewed content
and reaffirmation, selected stale/fresh/unselected/outside-page and A→B→A; source,
parent/receipt/event/protection corruption; owner/session/foreign-kind probes;
microseconds/UUID ties/canonical pagination; lexical document dates and exact step
extras; adjacent/wide/reverse owner/public diff; defensive public summaries;
actual Preview/ready replay/Apply/receipt replay/Reject replay and tracked reads.
The setup-array edit covers added/removed/changed/position-shift full snapshots.

Normal tests compare newly captured results against saved files without writing.
Only the explicit `MAPPR_README_R8_WRITE_FIXTURES=1` producer mode writes the new
R8 packet. It was used during R8 preparation, not final recovery verification.
No earlier S4K, Schema, ADR or README packet was recaptured.

## 9. Intermediate failures and corrections

The first packet writer completed its route assertions but failed in teardown:
a file-URL string passed to readFileSync was treated as a Windows path and raised
ENOENT. It now passes `new URL(import.meta.url)`. This was a capture-path defect,
not an application response failure or a reason to weaken assertions.

The initial combined run recorded 2,256 passes, seven failures and five optional
skips (2,268 total). Nested parent failures are included in those counts. Actual
causes and bounded corrections were:

- S2 counted a newly introduced read-only BEGIN as a mutation transaction. The
  fixture now distinguishes read snapshots; existing no-mutation/security checks
  remain intact.
- S3 recognized only literal BEGIN, so REPEATABLE READ BEGIN reached an unsupported
  mock branch. The simulator now recognizes the real transaction command.
- The new public-history simulator accidentally made decoded/raw corrupt evidence
  agree. It now projects each independently; R10's corruption rejection is kept.
- Preserved S4K/Schema captures lacked the newly required diff no-store/Vary Cookie
  headers. A narrowly asserted transition is applied to comparison copies only;
  bodies, numeric text, status, old packet bytes and all other headers stay pinned.

The targeted diagnostic rerun passed 71 tests, zero failures/skips. Further scoped
privacy inspection added README-operation exclusion from public mixed evidence
and its negative route capture. No canonical/API/schema validation was weakened.

During final recovery the in-sandbox focused command failed before assertions:
tsx's Windows `uv_os_get_passwd returned ENOMEM` startup error registered two
failed file workers, zero passing tests. The same offline command outside that
sandbox passed all 87 tests. No test was removed or skipped to resolve it.

## 10. Executed verification

The successful mocked runs use the established Windows outside-sandbox test
environment. Native-test config variables MAPPR_S4F_PG_TEST_CONFIG through
MAPPR_S4J_PG_TEST_CONFIG and old/new fixture writers are absent from the combined
child process. No native database, live provider, browser or production service
is invoked. The local.browser.mode integration test is excluded by the existing
offline combined command. Focused and combined totals overlap and are not added.

| Check | Actual final result |
| --- | --- |
| R8 focused, including source pins and packet verification | 87 passed, 0 failed, 0 skipped; exit 0. |
| README R3–R7 focused regression run | 421 passed, 0 failed, 0 skipped; exit 0. |
| Applicable combined backend suite | 2,265 passed, 0 failed, 5 skipped; 2,270 total; exit 0. |
| TypeScript noEmit | Passed, exit 0. |
| Production build | Passed, exit 0. |
| Lint | Unavailable: no configured package.json lint command; not counted as passed. |
| git diff --check | Passed, exit 0. |
| New source/test/JSON/report whitespace, EOF and report fences | Passed; exact raw HTTP files validated by checksum instead. |
| Fixture/source-transition integrity | Passed in focused and combined tests; original fixture bytes separately compared to baseline. |

The five skips are the existing optional isolated native PostgreSQL projection
tests, not passes. The combined suite covers shared Preview/Apply/Reject,
authorization, quota/admission, revisions, canonical domains, S5, S4K, Database
Schema R1–R10/numeric/transfer checks, ADR D1–D3B and existing README, Environment
Variables and Deployment behavior.

Exact focused commands:

```powershell
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='README R8' tests/changes/overview-preview-apply.test.mjs tests/changes/readme-r8-fixture-integrity.test.mjs
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='README R[34567]' tests/changes/readme-changes.test.mjs tests/artifacts/readme-generation.test.mjs tests/artifacts/artifact-safety.test.mjs tests/changes/overview-preview-apply.test.mjs
```

Exact combined command:

```powershell
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/changes/readme-r8-fixture-integrity.test.mjs tests/changes/readme-changes.test.mjs tests/artifacts/readme-generation.test.mjs tests/artifacts/adr-derived.test.mjs tests/artifacts/adr-history.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/schema-json.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/changes/architecture-changes.test.mjs tests/changes/tech-stack-changes.test.mjs tests/changes/database-changes.test.mjs tests/changes/daily-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

Other exact commands:

```powershell
node node_modules/typescript/bin/tsc --noEmit
npm.cmd run build
git -c core.safecrlf=false diff --check
```

Saved evidence in Temp includes mappr-readme-r8- combined.log (initial failures),
combined-final.log, regression-diagnostic.log, packet-final.log,
focused-verified.log, r3-r7.log, typescript-final.log and build-final.log.
Recovery adds mappr-readme-r8-recovery-focused.log (sandbox startup failure),
recovery-focused-final.log and recovery-combined-final.log (explicit exit marker).
No historical R7 counts are substituted for these R8 executions.

## 11. Git and transferred-fixture preservation

Original pre-R8 SHA-256 comparison: **273 of 284 existing backend files remain
byte-identical**. Exactly the 11 existing paths in Section 2 differ. There are
143 expected new paths including this report and 132 raw captures; no original
path is missing. All **37 original backend fixture files** are byte-identical,
including transferred HTTP captures, pinned checksum manifests and both R6/R7
source-transition asset pairs. Frozen contract and R3–R7 handoffs are unchanged.

The explicit source-transition chain retains the old DB source inventory, R6 and
R7 bytes and unaffected implementation pins. The sole new R7 implementation
transition exports its existing pure receipt verifier. Shared engine, publisher,
R3 protection, R4 markers and R5/R6 behavior remain pinned. No wildcard source
exception or historical checksum rewrite is used.

All **285 frontend files** remain byte-identical, including seven fixture files;
zero additions/deletions. Backend remains main at
`0866be45f221cd5579e1f252f582884538a9a850`; frontend remains main at
`b6cf06ddc5936566c4bd98fc507d8771d01fd98e`. Both staged indexes retain their
original empty state. Final comparison is saved in Temp as
`mappr-readme-r8-preservation-final.json`; the recovery-before-report comparison
is `mappr-readme-r8-recovery-preservation-before-report.json`.

The inventory covers nonignored project file bytes and staged contents, not
ignored compiler output or a retrospective byte hash of Git's index file.
No unrelated settings, migration, release flag or frontend file changed. No
reset/clean/restore/checkout/rebase, commit, push, activation or deployment occurred.

## 12. Native limitations, R9 handoff and verdict

No frozen-contract, security or retention/migration blocker was identified for
this bounded offline implementation. Existing storage is reused. Mocked SQL/HTTP
does not establish native PostgreSQL syntax/planner behavior, RLS/roles,
constraints, lifetime evidence retention, JSONB normalization/exact numeric
projection, timestamp/timezone precision, real repeatable-read isolation,
pagination under concurrency, query performance or transaction durability. Those
remain separately authorized database gates. No live AI, command execution,
browser/mobile/E2E or operational setup verification is claimed.

R9 must receive the contract packet, manifest, all 132 raw files, source-transition
and compatibility assets, frozen Sections 16–17 and prior retained reference
fixtures. It must implement scoped lossless parsing; owner/session/map/epoch
private history and diff state; cancellation and clearing on access loss; distinct
current versus historical selection; generated/reviewed and suggested-setup labels;
and authoritative tracked refresh after decisions. Adjacent delta and event are
one visual change, wide events are not a net diff, reaffirmation changes provenance
rather than wording. Historical responses/old receipts never replace current
cache authority or authorize copy/download/restore/historical Markdown export.

Current composite export requires the frozen tracked checks and HEAD/GET/HEAD
agreement on revision/generation/render fingerprint. Same-revision support drift
refreshes rendering without AI. These frontend requirements are not implemented
or certified by R8. Production README Preview/Apply/Reject remains closed through
the existing default-disabled constructor path; no public enablement flag changes.

**Final verdict: R8 COMPLETE for bounded offline backend implementation.** Stop
for independent review. R9 has not started. ADR D4, Database Schema P3 remaining
unmounted, native/browser and all-view verification, and explicit release
authorization remain mandatory. No deployment or feature activation is authorized.
