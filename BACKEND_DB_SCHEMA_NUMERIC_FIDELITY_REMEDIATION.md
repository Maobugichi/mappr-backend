# DB Schema — bounded numeric-fidelity remediation

2026-11-21. **BACKEND WIRE FIDELITY VERIFIED OFFLINE** for the relational_schema
and document_schema paths below. Final results: 39 focused tests passed;
1499 combined regressions passed, 0 failed, 2 optional PostgreSQL tests skipped.
TypeScript, build and diff checks passed. Frontend P1 certification and native
PostgreSQL verification remain outstanding. No activation/deployment is authorized.

This supersedes the backend transport blocker in
`BACKEND_DB_SCHEMA_FRONTEND_FIXTURE_HANDOFF.md`. That report and six original
lossy captures remain historical negative evidence, not acceptable current output.
The frozen policy/envelopes/statuses, canonical schema and release gates are
unchanged. This is not a global pg parser or JSON serialization replacement.

## Root cause and corrected boundaries

The installed pg JSON/JSONB text decoders use JSON.parse. Distinct stored decimal
values can therefore become the same Number before application validation or
Express serialization. Exact source text already existed, but earlier paths used
the decoded objects. Number equality and stringify of those objects could not
establish exactness. R9's exact storage projection and R10's raw history output
did not repair tracked reads or Preview/receipt transport.

| Boundary, both schema kinds | Original failure | Implemented correction |
| --- | --- | --- |
| A. Stored source | Driver record is rounded; payload_text retains authoritative text. | Decode the verified same-query text with source-context numeric preservation. Decoded data is only a consistency check, never proof of fidelity. |
| B. Tracked GET before Preview | serializeArtifact/res.json consumed the rounded record. | Schema reads serialize the exact-text record. Existing freshness/inspection/auth checks run first. |
| C. Preview capture | Source text was saved, but the editable payload used decoded values. | R8 validates/captures the exact payload; private payload persistence retains its numeric values. |
| D. Provider/candidate/diff | structuredClone lost raw-token identity; Number comparisons could accept hidden substitutions. | Schema-specific cloning preserves raw primitives; R7 uses exact decimal-value comparisons and lossless copies throughout before/after/nested metadata. Provider argument clones cannot mutate captured evidence. |
| E. Ready Preview/replay | Preview JSON was already rounded before persistence; replay decoded saved JSONB again. | Ready snapshots persist exact values. Same-query request/Preview JSONB text hydrates replay. Revalidation uses the original saved canonical/artifact evidence, not current heads. Missing/inconsistent evidence or an old rounded review fails safely. |
| F. Apply/receipt/replay | SQL stored exact values, but RETURNING/reloaded receipt objects were rounded. | Revalidate saved exact evidence; validate projected items/delta text; publish existing R9 SQL projection; return the exact saved receipt text from RETURNING/replay. |
| G. Tracked GET after Apply | Same decoded-record serialization loss as B. | Same corrected tracked reader; no new generation/revision/freshness change is introduced by serialization. |
| H. Adjacent/wider history | R10 already preserved recorded wire tokens; ordinary decoding still rounded them. | R10 source and behavior retained, with full numeric/history regressions. Wider fixtures now include actual canonical changes alongside schema events. |

The canonical data in a schema Apply receipt is also read from its already
verified canonical text, preserving any unrelated numeric extensions without
assigning maps.data. Canonical writers/readers and API Contract editing semantics
were not broadened into a general exact-number implementation.

## Exact source and test changes

| File | Change |
| --- | --- |
| `src/services/schemaJson.ts` — new | Scoped source-context parser, raw-preserving clone, decoded/text consistency check, exact decimal structural comparison and exact record adapter. |
| `src/middleware/artifactReads.ts` | Uses exact source records for relational/document JSON reads only. Export guards and other artifact behavior remain intact. |
| `src/services/changes/artifacts.ts` | Strict schema capture uses exact selected artifact text; API capture retains its original path. |
| `src/services/changes/dbSchema.ts` | R7 cloning/comparison preserves raw numbers and distinguishes mathematically different values that Number collapses. |
| `src/services/changes/dbSchemaCommit.ts` | Hydrates schema proposal fields from their text projections; reconstructs source/candidate/diff exactly; verifies SQL projection text against reviewed values. |
| `src/services/changes/engine.ts` | Selects existing proposal fields as text, uses schema-only hydration/cloning/replay checks, and returns the exact saved schema receipt. Existing transaction/lock/replay ordering is retained. |
| `tests/changes/schema-json.test.mjs` — new | Eleven pure exact-JSON/comparison/candidate tests. |
| `tests/changes/overview-preview-apply.test.mjs` | Extends the native-decoder simulation with text projections; adds 26 schema numeric/tamper/rollback tests/subtests and strengthens two existing R9 token assertions. |
| `tests/changes/db-schema-contract-capture.mjs` | Captures lossless v2 bodies and nine numeric boundaries per mode; retains original negatives and adds mixed-history/future-replay evidence. |
| `tests/changes/db-schema-bundle-integrity.test.mjs` | Requires v2 exact fixtures/raw hashes and validates historical negatives separately. |
| `tests/changes/db-schema-conformance.test.mjs` | Refreshes the transfer manifest/version/checksums and includes remediation source evidence. |
| `tests/fixtures/db-schema-contract.json` | Updated actual HTTP captures, fixtureVersion 2; API contractVersion remains 1. |
| `tests/fixtures/db-schema-reference-manifest.json` | Updated v2 manifest for 33 transfer files. Pinned MySQL mapping/version/digest unchanged. |
| `tests/fixtures/db-schema-raw/*.json` | Refreshes 16 response bodies; adds each mode's numeric Apply replay after revision/regeneration/expiry. The source probe is unchanged. |
| `tests/fixtures/db-schema-numeric-loss-v1.json` — new | Six original complete lossy captures, with original raw body text/checksums and explicit negative-only expectations. |
| `BACKEND_DB_SCHEMA_NUMERIC_FIDELITY_REMEDIATION.md` — new | This handoff. |

R10 history, R1–R6 exporters/generation CAS, provider dispatch implementation,
provenance registry, global pg configuration, migrations, canonical structures,
authorization, quota policy and release controls are unchanged. Shared proposal
queries add text projections of existing columns; hydration is restricted to
schema scopes. S4K keeps its original capture, commit and response behavior.

## Preservation and comparison approach

`parseSchemaJson` uses JSON.parse source context and JSON.rawJSON only for numeric
tokens whose ordinary serialization would change them. JSON.rawJSON validates a
JSON primitive; fragments come from successfully parsed JSON, never unchecked
SQL/script interpolation. Object/array/string/boolean/null semantics stay intact.
Ordinary objects with a rawJSON property are not treated as branded primitives.
Special own names such as __proto__ remain data. No eval or new dependency exists.

Schema clones reparse serialized exact JSON instead of structuredClone, which
strips RawJSON branding. Comparisons canonicalize decimal coefficient/exponent
without floating-point arithmetic. Thus 9007199254740992 and 9007199254740993
remain different, while 1e3 and 1000 compare as the same numeric value. Object
key order is ignored; arbitrary raw array order is retained. Existing R7 keyed
collection comparison rules remain unchanged. Original source token spelling is
retained on tested wire paths; equivalent JSONB numeric formatting is compared
by exact value, not approximate Number equality.

BigInt is used only for private exponent arithmetic; it is never placed in a DTO,
stored JSON or public response. JSON numbers are not converted to strings and no
public fields are added. Token annotations in test evidence are outside API bodies.

Validated text is required at authoritative boundaries. The decoded/text check
only verifies driver consistency; exact values always come from text. Missing,
malformed or inconsistent source cannot be fabricated from an already-rounded
object. Tests prove that a substituted number with the same decoded Number fails
proposal/projection/receipt verification. Existing fixed errors sanitize failures:
invalid saved proposals use proposal_obsolete; unexpected inconsistent tracked
source uses the existing internal_error response.

Runtime tested: Node 24.14.1, including JSON source-context/rawJSON/isRawJSON support.
Unsupported facilities fail closed. Deployment runtime compatibility is not
certified by this local offline result and must be checked before enablement.

## Persistence, locking and immutable replay

Use the existing parent-map → proposal → selected artifact locks and existing
transaction. No lock/transaction is held during provider work. Proposal SELECTs
add request_payload::text, preview_response::text and apply_receipt::text; no
columns or migration were added. First ready output and persisted Preview carry
the exact numeric values. Replays do not recapture a newer artifact, rerun AI,
extend expiry or settle allowance again.

Apply reconstructs the complete candidate/delta from immutable captured source
and saved operations. Exact SQL projection text must match reviewed values;
same-Number substitutions cannot pass. The existing R9 projection, publication,
history, provenance and receipt writes remain one transaction. RETURNING includes
the saved receipt text, validated before commit and sent with ordinary res.json
using branded numeric primitives. A post-write mismatch throws and rolls back
every write. Apply replay still precedes expiry/current-revision/head rejection
after authorization and original-base matching; it uses the original saved
receipt rather than today's artifact/canonical state.

An old rounded ready Preview cannot be silently certified as exact: revalidation
against its captured source fails when numeric values differ, requiring a new
review through the existing error policy. This does not repair history or change
existing map data. Applied receipts are recovered from their original saved text;
no duplicate revision/publication/history/usage is created.

## Updated fixture transfer and wire evidence

Transfer the new handoff plus:

1. `db-schema-contract.json` v2 and all `db-schema-raw` files.
2. `db-schema-numeric-loss-v1.json`, strictly as historical negative evidence.
3. `db-schema-reference-manifest.json` v2 and its 33 exact paths/checksums.
4. Existing `db-schema-conformance.json`, `db-schema-export-contract.json` and
   their referenced R1/R4/R7/reference assets. Their valid policies/cases remain.

The main bundle contains **95 actual offline HTTP captures**, including complete
schema operations/deltas, ready/apply/reject replay, all previous failure coverage,
mixed API/schema/canonical history and exact metadata. There are **19 raw files**:
one unchanged numeric source probe plus nine response boundaries per mode.
Each raw response has a checksum. The public bodies in the bundle are now captured
and written losslessly too; ordinary parsing of the bundle itself is insufficient.
S4K fixtures and existing successful export examples were not rewritten.

Across **18 response boundaries / 54 metadata locations**, raw HTTP text retains:

```text
9007199254740992 and 9007199254740993
-9007199254740992 and -9007199254740993
0.123456789012345678901 and 0.123456789012345678902
1e3, 1.0000000000000001e+0, 9.007199254740993e15
```

Locations include container extras, nested column/field extras, arrays and
references/relations. Covered boundaries are tracked-before, Preview, Preview
replay, Apply, Apply replay, tracked-after, adjacent history, wider mixed history
and original Apply replay after later revision/regeneration/expiry. Metadata is
preserved while other declared fields change. Raw text/source-context assertions
and checksums establish fidelity; stringify of a rounded object is not used as
proof. Negative tests explicitly demonstrate why Number-only equality is unsafe.

The six v1 losses are marked unacceptable current behavior and excluded from
positive certification. No invented successful response or hand-written transport
approximation replaced actual captures. Fixtures contain only synthetic data;
cookies, credentials, provider prompts and private proposal evidence are excluded.

## Actual verification

Final focused capture/numeric command, with fixture-write mode enabled only for
the synthetic capture process:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern="numeric.fidelity|DB.schema.frontend.contract.bundle|DB.schema.conformance.fixture" tests/changes/schema-json.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/overview-preview-apply.test.mjs
```

**39 passed, 0 failed/skipped/cancelled; exit 0.** Includes the 37 new numeric
tests/subtests and two fixture/conformance tests. A separate tamper/R9 run passed
37 cases before the final two missing-capture cases were added. These counts are
tests, not the larger number of fixture scenarios or conformance vectors.

Final full offline command, with fixture rewriting disabled and the optional
S4I/S4J PostgreSQL test configuration unset only in the child process:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/schema-json.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

**1499 passed, 0 failed, 2 skipped, 0 cancelled; 1501 total; exit 0.** Includes
all existing fixture, R1–R10, R9 rollback/replay, R8 quota/provider, R7 validation,
S4K response/history, S5 guards, B1/R6 races, ownership and revision regressions.
The two optional isolated PostgreSQL tests were not run or counted as passes.
The fixed-port browser-mode fixture was excluded by name; ephemeral HTTP fixture
listeners are not a backend service or manual browser test.

| Check | Actual final result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `git diff --check` | PASS, exit 0; existing LF/CRLF notices only. |

The initial unit run had one incorrect test assertion expecting typeof bigint;
it was corrected to assert its absence. Initial lifecycle verification had
238 passes/2 failures because two old R9 assertions expected rounded returned
numbers. They now assert the original unrounded numeric token, rather than
weakening preservation. Later full runs passed 1497 before the final missing-
capture replay cases, then all 1499 on final source. No failure is unresolved.
The established sandbox-only tsx uv_os_get_passwd error occurred on a probe;
approved offline execution outside the sandbox succeeded. No native result is
inferred from mocks, successful SQL-looking text or TypeScript/build checks.

## Frontend and native gates

Raw backend wire JSON now preserves tested values. **Ordinary response.json()
still produces rounded Numbers**; this remains true for tracked reads, receipts,
history and the fixture bundle. Backend wire correction is not frontend P1
certification. Minimum scoped client requirements are:

- Retain response text and use a verified lossless JSON parser/evidence adapter
  for schema records, complete deltas, proposals, receipts and history.
- Keep numeric extension values opaque/lossless through validation, copying,
  comparison and caching. Do not validate snapshots by stringify of Number-based
  objects or silently serialize rounded metadata back into a reviewed payload.
- Preserve existing declared-field validation and revision/generation/proposal
  bindings. Apply old receipts only under established revision high-water rules.
  Rehydrate prior lossy caches from authoritative text; unchanged provenance IDs
  do not make a rounded cache exact. No new API field or number-as-string wire
  convention is proposed.
- Load v2 fixture assets losslessly and treat v1 losses as negative cases. Keep
  existing export-error/freshness and S4K/canonical contracts intact.

No frontend source was changed or browser tested. Frontend parser/runtime choice
and coordinated P1 verification remain separate work after review.

Native PostgreSQL verification remains mandatory: actual JSONB normalization and
numeric value round trips, same-query text/decoded consistency, exact source/
Preview/projection/receipt/history persistence, real lock visibility/CAS,
rollback/atomicity and uncertain-commit recovery. Exponent spelling can normalize
in JSONB; this implementation compares exact numeric meaning and tests token
fidelity relative to captured stored-text evidence, not preservation of every
pre-storage input lexeme. R1–R5 native exporter/profile checks also remain open.

## Git preservation and verdict

Original baseline: 94 modified/untracked files. **67 are byte-identical; 27 were
deliberately updated** as listed above (five application files, four existing
test/helper files, main bundle/reference manifest and 16 old raw captures).
Six new files comprise the scoped helper, numeric unit tests, historical negative
fixture, two extra replay captures and this handoff. Frozen policies, earlier
handoffs, migrations, reference data, unrelated work and release gates are intact.
Branch remains main, HEAD `0866be45f221cd5579e1f252f582884538a9a850`, index
empty. Synthetic test logs are retained outside the project.

**Verdict: BACKEND WIRE FIDELITY VERIFIED OFFLINE.** No material wire-contract
change was required. Native behavior and frontend exact-number handling are
uncertified. No database/migration, live AI, browser test, service restart, commit,
push, deployment or activation occurred. Stop for independent review; do not
automatically begin P1, native testing or another stage. All-view completion,
verification and explicit authorization remain prerequisites for deployment.
