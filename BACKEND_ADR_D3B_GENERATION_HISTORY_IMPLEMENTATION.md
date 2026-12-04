# ADR D3B — owner-only generation history

2026-11-27. **D3B COMPLETE for the authorized offline backend stage.**
Two history endpoints implemented against D3A-FINAL Section 11. Final verification:
**93 D3B passes; 168 focused D1/D2/D3B passes; 1,757 combined passes, zero failures,
five optional PostgreSQL skips**. These overlapping runs are not additive.
TypeScript, production build, fixture comparison and Git diff checks passed.
No native database behavior, frontend implementation or deployment is certified.

## 1. Recovery, contract and exact files

The intentionally interrupted D3B turn left no source, tests or report. Inspected
the current branch/status before edits and preserved the existing D1/D2/S4K/DB
Schema dirty tree. Used the complete D3 proposal, especially final Section 11,
frontend compatibility audit, D1/D2 and relevant S5 documentation/current source.
The user-authorized independent review is the implementation basis; the historical
proposal header was preserved rather than rewriting the approved contract.

`MAPPR_CROSS_ACCOUNT_HANDOFF_2026-11-23.md` remains unavailable as recorded in
D1–D3A; no contents were invented. No applicable backend AGENTS.md was found.
Frontend audit remained accessible and unchanged. No frontend source was edited.

| Exact file | Change by D3B |
| --- | --- |
| `src/services/adrHistory.ts` — new | Read-only owner/context/archive reader, source/payload validation, declared-content projection, timestamp/cursor validation and keyset pagination. |
| `src/routes/adrHistory.ts` — new | Exactly two GET handlers, automatic HEAD, established-session guard, safe response headers and fixed errors. |
| `src/app.ts` | Import and mount the new router: two added lines only. Existing routes/middleware unchanged. |
| `tests/artifacts/adr-history.test.mjs` — new | 93 synthetic/offline tests using actual Express handlers, mocked SQL, forbidden provider fallback and HTTP capture/fixture comparison. |
| `tests/fixtures/adr-history-contract-v1.json` — new | 37 sanitized actual mocked HTTP captures; complete relevant headers, bodies, raw JSON text, request/session descriptors and reset/sequence notes. No authentication credentials. |
| `tests/auth/map-edit-authorization.test.mjs` | Add two missing provenance mock exports so the existing S2 fixture can import the application with the new reader. Both throw if called; no existing assertions changed. |
| `BACKEND_ADR_D3B_GENERATION_HISTORY_IMPLEMENTATION.md` — new | This implementation/frontend handoff. |

No other existing application/test/contract/fixture files were intentionally
changed. There are no migrations, dependencies, generator/renderer version changes
or new ADR mutation routes.

## 2. Endpoints, authorization and snapshot behavior

```text
GET /maps/:id/adrs/generations?limit=20&cursor=<opaque token>
GET /maps/:id/adrs/generations/:generationId
```

Express serves HEAD through the same GET handlers: same authorization, queries,
selection/status/headers, no body. No body, Idempotency-Key or approval required.
No historical export, restoration, generation or decision-status action exists.

`src/routes/adrHistory.ts:7` sets no-store/Vary Cookie before any outcome and
requires `hasEstablishedAnonSession`. Newly issued/invalid cookies get 401 for
that request, even though existing global middleware may issue its ordinary
session cookie. Path UUIDs use existing syntax and normalize identity to lowercase.

`readAdrHistory` (`src/services/adrHistory.ts:110`) uses the existing bounded
`artifactReadTransaction`: REPEATABLE READ READ ONLY, existing statement/lock
timeouts, rollback/release. Its **first data query is explicit map ownership**,
before canonical readiness, cursor details, current selection or archive reads.
This is necessary because mutation-only map authorization deliberately skips GET,
and `withArtifactSnapshot` would check canonical readiness before its callback.
Ownership is checked for every GET/HEAD and continuation request.

All archive/boundary/detail queries use parameters, map ID and fixed ADR type.
Other maps/kinds, missing resources and non-owners are concealed with the same
404. There is no arbitrary table/type/storage-key input. Owner, coherent canonical
revision, resolver selection, fingerprints and archives come from one request
snapshot. Different requests have independent snapshots and authorization.

The reader imports no publisher, AI, allowance/admission or mutation callback.
Tests reject write/publication-lock/commit SQL, assert connection release and zero
provider calls after every test. History does not archive legacy projections,
allocate generations/revisions, settle usage, touch receipts or regenerate ADRs.

## 3. Historical projection and integrity

`document` and `project` (`adrHistory.ts:63,82`) verify before returning data:

- Retained generation/map/type/slot identity, valid UUID/hash syntax and exact
  SHA-256 of authoritative `g.payload::text`.
- Generated source revision is a positive bounded integer no greater than current
  revision. Source is joined by that map/revision to its retained canonical
  snapshot; its selected-input text must reproduce the saved fingerprint using
  the **original** generator/policy markers. Missing/contradictory source fails.
- Legacy origin requires null source revision/fingerprint/generator/policy and no
  bound canonical source. Normal generated and legacy origins map to the approved
  recordKind values; unsupported origins fail safely.
- Snapshot map/hash and row identity, valid saved dates and legacy declared ADR
  structure. No current-subject association, D1 coverage/nonblank/rationale rule
  or empty-alternative policy is retroactively imposed on old text.

Projection is a newly constructed allowlisted DTO: no raw archive, internal row
ID/policy/payload hash/parent, prompts, diagnostics, status or unknown extensions.
All declared strings, whitespace/Unicode/newlines, empty strings and array positions
survive unchanged. Unknown numeric extras remain stored but are excluded, not
rounded and misrepresented as preserved public data. This is not a raw backup API.

List returns metadata only but validates the snapshot/content evidence, including
the fetched lookahead row. Corrupt records are not silently filtered. Detail
returns the complete declared saved document, never the current projection.
Malformed evidence produces a fixed 500 without partial response or repair.

## 4. Exact timestamps, cursors and pagination

The SQL reader formats authoritative `g.published_at` as text:

```sql
to_char(g.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
```

Metadata `recordedAt` and generated `publishedAt` are identical validated
six-fractional-digit UTC strings. Legacy publishedAt is null; recordedAt identifies
archive/preservation time, not an invented original publication date.

Document createdAt/updatedAt are copied verbatim from `payload.created_at` and
`payload.updated_at`. No padding, timezone conversion or Date round trip. The
calendar validator (`validAdrHistoryTimestamp`, line 19) implements the agreed
finite AD Gregorian rules, leap years, time/offset ranges and separate metadata
versus saved-string grammars. Malformed evidence fails closed.

Default 20/max 50 limit spelling is strict. List selects limit+1 in SQL, descending
`(g.published_at,g.id)` order, and uses a strict tuple `<` boundary. Source revision
and JS Date are never pagination keys. UUID only breaks equal timestamps.

`decode` (line 39) validates canonical unpadded base64url, fatal UTF-8 decoding,
exact JSON version/key order/identity/time, and re-encoding equivalence. This also
rejects duplicates, unknown keys, noncanonical whitespace/escapes and padding.
Boundary lookup must find the exact generation/time in the authorized map/ADR
scope. Missing/deleted/mismatched boundary is safe 400. Cursors confer no access.
No total count, permanent list session, chronology inference or shared transaction
across page requests is implied.

## 5. Selection, freshness, legacy and HTTP contract

The current pointer uses existing `resolveArtifact` in the same snapshot; archive
compatibility uses existing S5 `freshness` with the verified original snapshot.
No global hash or strict publication-CAS change. Generated status is fresh /
inputs_unchanged, stale / generator_changed or stale / source_changed; legacy is
stale / provenance_unknown. Original version/source values are never relabeled.

A→B→A tests show the older A can be selected fresh even with later B first in
history. Same-hash replacement leaves prior immutable content available; old A
may remain fresh but unselected. Selected generation may be stale. Both endpoints
always return contractVersion 1, artifactType adrs, inspectionOnly true and
readMode history. No `isCurrent`, acceptance or supersession fields are invented.

Success: HTTP 200 JSON, Cache-Control no-store, Vary Cookie plus existing CORS,
X-Mappr-Current-Revision equal to body. Detail's generation header equals the
requested/body generation, not current selected pointer; list omits it. HEAD
has no body. No download or render-fingerprint authority is provided.

| Status | Exact safe body code (`{"error":"<code>"}` only) |
| --- | --- |
| 400 | invalid_request |
| 401 | session_required |
| 404 | not_found |
| 503 | revision_not_ready or artifact_safety_not_ready, according to established failure type |
| 500 | internal_error |

Query validation follows owner and canonical-readiness checks. Wrong query
shape/limit/cursor fails; detail accepts no query keys. Unexpected exceptions,
archive corruption and driver errors never return raw messages/private details.
Valid stale/unknown retained history returns 200 inspection; current readers and
current-only Markdown retain their existing independent 404/409/inspection rules.

## 6. Actual fixture evidence and transfer inventory

New bundle: `tests/fixtures/adr-history-contract-v1.json`, contractVersion 1,
**37 scenarios, 76,975 bytes**, SHA-256:

```text
cc197a868891b2ac4fb72797d0e10dec96f6f952ba6b0ad9f01342f43822b423
```

These are **actual HTTP responses from implemented handlers over synthetic
mocked SQL boundaries**, with original raw response text. They are not hand-built
success DTOs, live provider output or native PostgreSQL evidence. Bundle explicitly
sets nativePostgreSqlVerified false. Relevant deterministic headers are retained;
volatile Date/ETag and authentication cookies are not transfer data.

Inventory groups:

- Generated list/detail and successful list/detail HEAD.
- Missing/invalid session, other owner, missing/bad map, cross-map/kind, bad or
  missing generation, uppercase requested identity and missing-detail HEAD.
- Legacy list/detail, old-version list/detail, generated-empty list/detail,
  unarchived legacy and empty retained history.
- A→B→A list, retained same-hash detail, selected stale list and old-policy detail.
- Three microsecond/UUID-boundary pages, deleted boundary and invalid cursor.
- Corrupt detail/lookahead list, revision/safety unavailable and unexpected failure.

Each scenario has ID, evidence classification, method/path, relevant request
headers, noncredential session descriptor, reset/sequence notes, status, full
body, raw response text and relevant exact headers. Fixtures never include actual
session signatures, private snapshot extensions or customer data. Current-route
compatibility is covered by existing D1/D2/S5 HTTP tests, not a new current API.

Capture is opt-in only with `MAPPR_ADR_HISTORY_WRITE_FIXTURES=true` in the test
child. Normal verification deep-compares recaptured responses with the checked-in
bundle and validates raw JSON/body agreement and sanitization. Final focused and
full regressions ran with capture disabled; old S4K/DB Schema fixture-write flags
were disabled too. Existing transferred fixtures/manifests were not recaptured.

Frontend D3C should receive this bundle, `tests/artifacts/adr-history.test.mjs`,
the approved D3 contract and this handoff. No frontend implementation is claimed.

## 7. Executed checks and corrections

Node 24.14.1, backend root. Offline tsx/module-mocking commands used authorized
outside-sandbox runs for the established Windows sandbox user-info failure.
HTTP listeners were ephemeral loopback mock fixtures, not an application service,
browser or native database connection. No providers or migrations were invoked.

| Command/run | Actual result |
| --- | --- |
| Initial D3B capture command below | 81 passed, 1 failed, 0 skipped; corrected new test fixture boundary assumption. |
| Final D3B capture command below | 93 passed, 0 failed, 0 skipped; 37 responses saved. |
| Final focused D1/D2/D3B command below, capture disabled | 168 passed, 0 failed, 0 skipped. |
| First combined command below | 1,705 passed, 1 failed, 5 skipped; S2 test file failed to import because its provenance mock lacked new reader imports. |
| Final combined command below | **1,762 total; 1,757 passed, 0 failed, 5 skipped, 0 cancelled**, exit 0. |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0; ignored dist output refreshed. |
| Lint | Unavailable: package.json still has no configured lint command. Not run or counted as passed; no tooling installed. |
| `git diff --check` and explicit new-file whitespace checks | PASS, exit 0. Existing LF/CRLF warnings only. |

Capture command (initial/final logs are distinct; opt-in only on capture runs):

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap tests/artifacts/adr-history.test.mjs
```

Final focused command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern="ADR D[123]|ADR D3B" tests/artifacts/adr-history.test.mjs tests/artifacts/adr-derived.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs
```

Final combined command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/artifacts/adr-history.test.mjs tests/artifacts/adr-derived.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/schema-json.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/changes/architecture-changes.test.mjs tests/changes/tech-stack-changes.test.mjs tests/changes/database-changes.test.mjs tests/changes/daily-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

All five `MAPPR_S4F/S4G/S4H/S4I/S4J_PG_TEST_CONFIG` opt-ins were unset; their optional
PostgreSQL tests are the five skips, not passes. Fixed-port local-browser-mode
test excluded by name. Regressions cover D1/D2, S5/R6 publication/provenance,
S4K, DB Schema R1–R10/numeric transport, authorization, shared editing, quotas,
history and README/Environment Variables/Deployment. No assertions were weakened.

Initial failures and corrections were test-only: deleted-boundary setup removed
an assumed UUID rather than the actual returned cursor boundary; corrected to
remove that unselected boundary record. S2 mocks needed `artifactReadTransaction`
and `freshness` named exports just to import the new router; throw-only stubs retain
S2 isolation. No publication/generation bug or contract deviation was hidden.
Logs remain in operator Temp as `mappr-adr-d3b-*.log`.

## 8. Preservation, limitations and D3C stop point

Pre-edit baseline covers 257 existing nonignored backend files, branch main,
HEAD `0866be45f221cd5579e1f252f582884538a9a850`, empty index. Final verification
**passed**: only the two intended existing files changed and the five named files
were added; all other 255 existing files, including transferred bundles/raw
captures/reference checksums and all D1/D2/S4K/DB Schema source, remain unchanged.
Zero missing/unexpected paths or new-file whitespace issues; branch, HEAD and
index unchanged. Fixture checksum and frontend audit checksum matched.
Baseline/result are in operator Temp as `mappr-adr-d3b-preservation-baseline.json`
and `mappr-adr-d3b-preservation-result.json`. Frontend audit SHA-256 remains
`85bb3a4a6664ad8ea2be2bf6df30ea73f6197d0f5fc1f44ae5d1ac595f5d2e0c`.

No native PostgreSQL execution is claimed. Separately authorized verification must
prove real timestamp formatting/precision/timezone behavior, tuple/index ordering,
source/snapshot constraints, role/RLS access, retention/deletion and REPEATABLE READ
visibility under real concurrent connections. SQL string assertions and a controlled
simulator do not prove engine isolation, locking or crash durability. Prior D2/R6/
R9/native exporter verification and coordinated frontend/browser gates remain open.

D3C must implement its dedicated owner-scoped history DTO validation/state, epochs/
cancellation, cache retirement, truthful generated/legacy labels and Return to
current tracked refetch. History must never be installed into current cache or
enable output actions; current generation remains explicit. The existing runtime
Accepted-style rendering and legacy-alternative labels are frontend follow-up,
not modified by this backend stage. Use fixtures with their evidence limitations.

**D3B COMPLETE offline; stop for independent review.** No D3C/D4, ADR editor,
approval/supersession, new dependency, gate change, migration, native database,
live AI, browser testing, service restart, commit/push, activation or deployment.
Database Schema P3 mounting and all-view completion/explicit release-authorization
requirements remain unchanged.
