# DB Schema R1 — SQL identifiers and deterministic names

2026-11-16. **R1 PARTIAL: naming implementation and focused offline checks pass;
the explicit MySQL table-profile DDL remains a documented cross-stage dependency.**
No R2–R10 implementation, feature activation, database/native-engine operation,
commit, push or deployment occurred. SQL output is not release-ready.

## Scope and exact files

Inspected branch main / HEAD `0866be45f221cd5579e1f252f582884538a9a850`, existing
diff/status and applicable instruction locations. No applicable AGENTS.md was
found. Reviewed the frozen contract, decision audit and final frontend ACK,
renderer/schema/route/export helpers and existing artifact test conventions.
Preserved all 35 pre-existing changed/untracked files byte-for-byte.

| File | R1 change |
| --- | --- |
| `src/services/relationalRender.ts` | Consistent quoting; pre-render name/reference checks; named PK/FK/CHECK declarations and required MySQL supporting indexes; deterministic table traversal. |
| `src/services/relationalNames.ts` | Pure frozen name predicate, pinned comparator/filename codec, scoped collision/reference checks and tuple-based symbol allocation. Internal errors only; no new HTTP mapping. |
| `src/services/reference/mysql-8.4.0-identifiers.ts` | Checked-in extracted lookup data, source/version/checksum provenance and retained upstream copyright/license notice. No runtime network dependency. |
| `scripts/extract-mysql-identifier-reference.mjs` | Offline, exact-source-checksummed extraction/reproduction utility; creation refuses overwriting, --check performs no write. |
| `tests/artifacts/relational-names.test.mjs` | 36 focused R1 tests, including renderer regressions and forced allocator collisions. |
| `tests/fixtures/relational-r1.json` | Synthetic conformance vectors and representative generated-style composite join shape. No private map data. |
| `BACKEND_DB_SCHEMA_R1_SQL_NAMES.md` | This report. |

No existing modified tests, application routes, lifecycle/provider/provenance
code, schemas, migrations, configuration or reconciliation documents were edited.

## Implemented behavior

- PostgreSQL/SQLite identifiers double embedded double quotes; MySQL identifiers
  double embedded backticks. Every emitted table, column, reference target and
  generated symbol uses the same dialect quoting. No name normalization,
  truncation, qualifier splitting or stored-data mutation.
- Name text is nonempty, valid BMP Unicode/no NUL or surrogates, ≤63 UTF-8 bytes,
  with the exact frozen trailing ASCII whitespace exclusions. SQLite table prefix
  exclusion is ASCII-case-insensitive. Names remain exact raw reference identities.
- The pinned per-scalar MySQL tolower map plus separate ASCII comparison detects
  table collisions and per-table-column collisions. It uses neither runtime JS
  Unicode casing nor general_ci sort weights. Opaque entityId is unconstrained by
  SQL name rules; key/reference model validation beyond naming remains R7.
- The filename codec uses actual nonzero source lookup entries, not broad Unicode
  ranges. It preserves device-name suffix behavior and rejects an encoded table
  basename plus .ibd over 255 bytes. Actual data-directory/full-path/profile
  prerequisites cannot be verified from an artifact and were not probed.
- Exact JSON identity tuples are SHA-256 hashed to 24 hex digits. Allocation is
  code-unit sorted with a shared table/generated/index collision registry and
  deterministic base-36 generated-only suffixes. Overflow fails, never truncates.
  PK member and enum label order is preserved. MySQL PK remains native PRIMARY;
  PostgreSQL/SQLite get bounded PK symbols. FK supporting indexes use ix_fk tuples
  only when the source is not the leading PK member; no editable index model.
- Rendering sorts a copied table traversal, preserving original column/PK order
  and all input JSON/extensions. SQL ordering/symbols are independent of table
  traversal order. Empty generated artifacts still render as empty text.
- Existing cycle classification/omission is deliberately unchanged. R1 replaces
  ambiguous dotted lookup keys with JSON tuples so a dotted name cannot suppress
  an unrelated FK. Existing omission diagnostics encode raw names into a safe
  single line; newline-bearing identifiers cannot escape into comment payload.
  This is not the R2 constraint-preserving cycle correction.

## Reference evidence

Pinned public source: mysql/mysql-server tag mysql-8.4.0, strings/ctype-utf8.cc.
Downloaded to Temp after sandbox connectivity failed and network access was
approved. No credentials, Mappr connection or native MySQL process was involved.

Source SHA-256:
`0804d0c588d2615b4ac451d32fb772d3726950327da460405310cd85c364d2f6`

Canonical extracted-data SHA-256:
`bbbeadc0b0e689c578d51c62caba5d4dad39ebd75751cef6a3f971720bd5ca9a`

Extraction reads all 256 default-page pointers, validates each referenced
256-entry triple table, retains 696 nonidentity tolower entries and 1510 nonzero
filename mappings. Null pages remain identity. The ASCII filename safe-set is
checked against the source too; native NUL handling does not override the SQL
name predicate. Runtime data integrity and tests check the exact data hash.

## Actual verification

| Command | Result |
| --- | --- |
| `node --import tsx --test tests/artifacts/relational-names.test.mjs` | 36 passed, 0 failed, 0 skipped, outside sandbox. |
| `node --experimental-test-module-mocks --import tsx --test tests/artifacts/artifact-safety.test.mjs` | 69 passed, 0 failed, 0 skipped, outside sandbox; database/providers mocked. |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `node scripts/extract-mysql-identifier-reference.mjs C:\Users\HomePC\AppData\Local\Temp\mappr-r1-mysql-8.4.0-ctype-utf8.cc --check` | PASS, exit 0; matches the checked-in module exactly. |
| `git diff --check` | PASS, exit 0; existing LF/CRLF notices are warnings. |

Initial environment-only failures: sandboxed tsx stopped at uv_os_get_passwd /
ENOMEM before tests could run; the same focused suite passed outside the sandbox.
PowerShell blocked npx.ps1 under its existing execution policy; direct Node tsc
and npm.cmd succeeded without changing that policy. No application test failure
was observed. The extractor's final additional source safe-set guard was covered
by the successful --check; it did not change the generated data or application.

Focused cases cover delimiters/reserved/injection-looking/literal dotted names,
BMP/UTF-8/whitespace limits, pinned Unicode collisions/distinctions, filename
holes/device names/255-byte boundary, exact references, all symbol tuple kinds,
forced digest collisions and base-36 suffixes, generated/table/PK-index conflicts,
symbol exhaustion, composite source PK order, required support-index coverage,
raw-extension preservation, deterministic output and normal exports in all three
dialects. Existing artifact-safety coverage retains S4K B1 races, S5 tracked reads/
exports, selective freshness and mocked daily accounting/rollback behavior.

## Remaining issues and compatibility boundaries

**Specific remaining contract dependency:** Section 12.A requires explicit MySQL
ENGINE/ROW_FORMAT/default utf8mb4/utf8mb4_0900_bin table options. R1 does not emit
those options yet. Setting default collation can alter the old enum CHECK's
comparison behavior, while this instruction expressly excludes R3 enum semantics.
No partial/implicit substitute was added and the frozen policy was not changed.
Coordinate that required DDL with R3 under a later stage instruction; do not
describe the full emitted MySQL profile as complete before then. This is why the
verdict is PARTIAL rather than a claim that every Section 12.A requirement shipped.
The authorized pure naming/comparator/allocation work itself has no missing data
or failing offline check.

SQL symbols, quoting and table ordering change intentionally. Invalid names,
collisions or non-exact references now fail internally before text is returned.
R5 typed export422 handling and renderer fingerprint markers are **not** added:
the current routes still use their existing sanitized error behavior. Deploying
this output change without the coordinated R5 boundary/version work is prohibited.

R2 must restore every supported cyclic FK; the existing explicitly noted omission
behavior is not faithful universal schema export. R3 must correct enum encoding/
membership and coordinate the MySQL profile options. R4 Mongo is untouched. R6
cross-version CAS for both schema generators remains mandatory before enabling
schema Preview/Apply. R7–R10 editing validation, capture/commit/replay and mixed
history remain future work; no new API editing scope is enabled here.

No MySQL/PostgreSQL/SQLite instance or native DDL was run. These are pure-renderer
and mocked HTTP/publication checks, not proof of native naming/filesystem,
constraint/index capacity or locking compatibility. B-KEY's limited MySQL claim
and separate PostgreSQL/SQLite value-capacity requirements remain unchanged.

Stop for independent R1 review. Do not automatically begin R2, deploy, change
release gates or claim all-view completion.
