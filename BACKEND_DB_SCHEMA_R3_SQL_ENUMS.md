# DB Schema R3 — SQL enum fidelity and MySQL table profile

2026-11-16. **R3 COMPLETE for the bounded offline implementation stage.**
238 tests pass. R1's deferred MySQL table-profile DDL dependency is now resolved
in source. This does not establish native SQL compatibility or exporter release
readiness; R5 and separately authorized native verification remain necessary.

## Scope and files

Inspected branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`,
status/diffs, applicable instruction locations, all five requested documents,
schemas, renderer/naming helpers, generation/export paths and test conventions.
No applicable AGENTS.md or frozen-policy contradiction was found. The index
remains empty. R1/R2 historical reports and frozen policy documents are unchanged.

| File | R3 change |
| --- | --- |
| `src/services/relationalEnums.ts` | New pure domain validator, internal safe errors and dialect-specific byte CHECK encoder. |
| `src/services/relationalRender.ts` | Validates all enum declarations before rendering; reuses validation for reference-domain compatibility; emits byte CHECKs, explicit MySQL enum charset/collation and frozen table options. |
| `tests/artifacts/relational-enums.test.mjs` | 79 focused offline enum/profile/compatibility regressions. |
| `tests/fixtures/relational-r3.json` | Synthetic labels with explicit expected UTF-8 hex, MySQL options and unchanged ordinary type expectations. |
| `tests/artifacts/relational-names.test.mjs` | Updates only the old literal-CHECK expectation to the new byte expression; all 36 R1 tests retained. |
| `tests/artifacts/relational-relationships.test.mjs` | Extends the independent declaration parser for complete byte CHECKs and the exact MySQL table suffix; updates the enum-test description. All 54 R2 tests retained. |
| `BACKEND_DB_SCHEMA_R3_SQL_ENUMS.md` | This handoff. |

No application routes, canonical/artifact schemas, generation/provider logic,
provenance, migrations, database configuration, quotas, flags or frontend files
were changed. R1 names, pinned reference data, extractor, allocator and fixtures,
and R2 SCC/relationship-placement algorithms remain intact.

## Enum validation and encoding

Each enum domain must be a nonempty array of distinct exact strings. Empty
labels are allowed. Labels must contain 0–255 Unicode scalar values, be
well-formed Unicode and contain no NUL. Supplementary Unicode is accepted;
UTF-16 code units and UTF-8 byte counts are not substituted for scalar counts.
No trimming, sorting, normalization, case folding or replacement is performed.
Non-enum columns require `enumValues:null` and receive no enum CHECK.

Invalid domains fail before any SQL is returned. Internal enum errors carry
fixed messages and positional paths, using `invalid_schema`, `invalid_enum` or
`unrepresentable_literal`. Missing keys/type failures are distinguished from
null/empty/duplicate domains and unsafe scalar encoding. Public typed HTTP 422
mapping is deliberately deferred to R5; existing sanitized route errors remain.

Every valid enum gets its existing R1-named CHECK. Values are encoded to exact,
lowercase UTF-8 hex in original array order:

| Dialect/profile | CHECK expression |
| --- | --- |
| PostgreSQL UTF8 | `CHECK (pg_catalog.convert_to(quoted_column,'UTF8') IN (pg_catalog.decode('H','hex'), ...))` |
| MySQL utf8mb4 | `CHECK (CAST(quoted_column AS BINARY) IN (X'H', ...))` |
| SQLite UTF-8 | `CHECK (CAST(quoted_column AS BLOB) IN (X'H', ...))` |

Here H is the complete label byte sequence, including the empty sequence. SQL
source never interpolates raw label characters. Apostrophes, backslashes,
tabs/newlines, supported controls, accents, normalization variants and trailing
spaces retain their bytes. Columns stay text/varchar; no native ENUM, binary
storage, cast length, padding or implicit label substitution is introduced.
Nullable NULL retains SQL CHECK UNKNOWN; NOT NULL remains independent, including
the existing legacy PK rendering convention. No stored nullable flag is repaired.

Enum FK domains continue to compare as exact sets, with original arrays untouched
and potentially different array order. R2 now calls the same domain validator.
Its reference-phase rejection and error precedence remain unchanged, including
invalid reference domains. Unequal valid domains cannot publish SQL. Raw nested
extensions are read-only, preserved in input, and never inferred as constraints.

## Coordinated MySQL profile and compatibility

Every MySQL CREATE TABLE now ends with exactly:

```sql
ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin
```

Every MySQL enum column additionally declares:

```sql
varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin
```

This implements the accepted Sections 12.A/12.C together and closes R1's safe
deferred dependency. No global/session SET or database mutation is emitted.
PostgreSQL/SQLite receive neither MySQL table nor column options. Empty artifacts
still render as empty text.

The table default intentionally also governs ordinary string/text/char(36) UUID
columns. Their SQL types and lengths are unchanged; comparisons inherit the
accepted binary/no-pad collation rather than an unknown target default. This can
change case/accent/trailing-space comparisons relative to older exports. Native
CHAR handling, type coercion and engine storage rules remain separate; no promise
is made that every logical type compares like an arbitrary raw UTF-8 string.

Parents and children in this export use matching table defaults; enum FK columns
explicitly use the same charset/collation on both sides. Exact logical types and
equal enum domains remain required. R1 identifier comparison is separate and is
not replaced by this data collation. R2 named supporting indexes, PK member order,
SCC bridges, deferred PostgreSQL/MySQL FKs and SQLite inline FKs are unchanged.

CHECK membership, PK/FK comparison and declared-index capacity are separate
guarantees. An enum still occupies declared varchar(255) capacity for future
B-KEY checks, regardless of observed label length. R3 introduces no universal
PostgreSQL/SQLite key-byte guarantee or broader key-capacity validation stage.

## Actual verification

Executed once against the final source/test set:

```text
node --experimental-test-module-mocks --import tsx --test tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/artifacts/artifact-safety.test.mjs
```

**Exit 0: 238 passed, 0 failed, 0 skipped, 0 cancelled.**
Breakdown: **79 R3 + 54 R2 + 36 R1 + 69 artifact-safety** tests.

| Check | Actual result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `git diff --check` | PASS, exit 0. |

R3 checks complete operand grammar, decodes hex back to expected ordered bytes,
and models byte membership/NULL without executing SQL. It covers empty labels,
empty/duplicate/missing domains, case/accent/composed/decomposed distinctions,
trailing spaces, quotes/backslashes/control characters, supplementary values,
255/256-scalar boundaries, malformed surrogates/NUL, nullable/required checks,
non-enum behavior, injection-looking labels, compatible/incompatible enum FK
cycles, raw metadata, exact table/column profiles and ordinary key compatibility.

R2's independent SQL-subset lexer still verifies complete modeled P/K/F/E
declaration identities: all PKs/members, every FK and every ordered enum CHECK,
including named supporting indexes and inline/deferred placement. Its byte CHECK
parser now consumes the full expression and validates every hex operand rather
than counting SQL-looking substrings. Cycles, separate SCC bridges, self-links,
composite source joins, quoted references and deterministic traversal all pass.
R1 checksum/comparator/name/forced-collision coverage passes unchanged in scope.

The existing artifact suite retains B1 publication races, tracked reads,
current-only exports, authorization, selective freshness and mocked accounting/
rollback checks. Database/providers are mocked; its ephemeral local HTTP test
server is not the application backend or a live service.

No functional failure occurred. The test command ran outside the sandbox with
approval because earlier R1/R2 runs established the sandbox-only tsx Windows
profile lookup failure. Node module-mocking experimental notices and existing
Git LF/CRLF notices are warnings. No native SQL or PostgreSQL-dependent suite ran.

## Preservation and remaining gates

Captured SHA-256 hashes for 45 pre-existing modified/untracked files. **42 remain
byte-for-byte unchanged.** Only the renderer and the two intentional R1/R2 test
extensions differ; four new files are the enum helper, test, fixture and report.
Pre-existing S4I/S4J/S4K work, artifact-safety tests, frozen documents and private
configuration are untouched. No Git staging, commit or push occurred.

Native verification still needs separately authorized isolated PostgreSQL 17,
MySQL 8.4 and SQLite 3.37+ targets under the frozen profiles. Import full scripts;
inspect PK/FK/CHECK/index identities and MySQL table/column settings; verify actual
stored UTF-8 bytes, NULL/coercion/strict-mode behavior, byte membership and
case/accent/trailing-space uniqueness/FK enforcement, including cyclic enum FKs.
SQLite must use UTF-8 and separately enable FK enforcement. Test physical/native
key and row limits independently. Offline parsing does not prove any of these.

R5 typed export errors and coordinated renderer fingerprints remain required
before release. R4 and R6–R10 are untouched. Both schema generators still require
cross-version CAS before DB Schema Preview/Apply enablement. No migration,
database/provider call, service restart, browser test, deployment or activation
occurred. All-view completion/verification and explicit release authorization
remain mandatory. Stop for independent R3 review; do not automatically begin R4.
