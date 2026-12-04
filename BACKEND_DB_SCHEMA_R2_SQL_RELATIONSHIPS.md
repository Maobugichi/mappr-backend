# DB Schema R2 — preserve supported SQL relationships

2026-11-16. **R2 COMPLETE for the bounded relationship-rendering stage.**
159 offline tests pass. This is not complete exporter fidelity, native database
compatibility or release readiness. R1 remains PARTIAL WITH A SAFE DEFERRED
DEPENDENCY: MySQL table-profile DDL must be coordinated with R3.

## Files and scope

Branch main, HEAD `0866be45f221cd5579e1f252f582884538a9a850`; index remains empty.
Inspected instructions/status, frozen policy, R1 report/audit, renderer/naming
helpers, relational schema and generation synthesis, fixtures and test conventions.
No applicable AGENTS.md was found. No frozen policy contradiction was discovered
and no reconciliation document was changed.

| File | Change |
| --- | --- |
| `src/services/relationalRender.ts` | SCC condensation ordering, dialect-specific FK placement, shared FK clause construction and scoped unsupported-reference rejection. |
| `tests/artifacts/relational-names.test.mjs` | Retains all 36 R1 tests; updates only the two characterizations that expected the superseded cycle omission/diagnostics. |
| `tests/artifacts/relational-relationships.test.mjs` | 54 new offline relationship/accounting regressions with an independent SQL-subset lexer. |
| `tests/fixtures/relational-r2.json` | Synthetic graph and quoted-name fixtures; existing R1 join fixture reused. |
| `BACKEND_DB_SCHEMA_R2_SQL_RELATIONSHIPS.md` | This handoff. |

R1 comparator, checksum-pinned data, extractor, name allocator and fixtures are
unchanged. No routes, HTTP error envelopes, canonical schemas, generation helpers,
migrations, provenance, billing, flags or frontend code were modified.

## Exact rendering correction

Retain the existing Tarjan SCC computation and map every table to its component.
Construct the condensation DAG from cross-component dependencies. Topologically
emit components, sorting ready components and members by exact code-unit name.
Fail internally if ordering cannot account for all input tables. Traversal uses
a copied table array; original column order, PK member order, literal names and
raw extension metadata are preserved.

A non-self reference is cycle-internal only when source and target belong to the
**same** SCC. It is not inferred from membership in one global cyclic-table set.
This retains bridges between separate SCCs and acyclic parents/children.

- PostgreSQL/MySQL: keep acyclic/cross-component and supported same-table FKs
  inline. Emit all tables first, followed by named ALTER TABLE ADD CONSTRAINT
  statements for cycle-internal FKs, each exactly once.
- MySQL: emit R1-named full-column supporting indexes in CREATE even when their
  FK is deferred. The leading PK column already supplies support; no redundant
  explicit index is added in that case. PRIMARY naming stays native.
- SQLite: keep every supported FK inline, including forward references. Emit no
  ALTER ADD CONSTRAINT and no PRAGMA or claim of enabled connection enforcement.
- Both phases call the same FK clause formatter and existing R1 symbol plan and
  dialect quoting; no omission comments or omitted-relationship path remain.

The SCC implementation is private to this renderer. No new editing lifecycle,
dependency or schema/model abstraction was introduced.

## Relationship eligibility and model limits

After R1's exact name/reference resolution, validate each declared scalar FK:
target is a uniquely resolved sole-PK column, declared logical types match and
the type is a frozen supported scalar key type. Reject text/json full-key targets
that require absent prefix/expression capabilities. Composite **source** PKs remain
supported with original member order; scalar-to-composite targets fail rather than
being approximated by independent references or inferred uniqueness.

Preserve parent_id→id self-links inline, including within a multitable SCC. Reject
direct same-column self-reference under the frozen common MySQL-compatible
profile; this is not a claim that every other engine natively forbids it.

For enum references only, require compatible valid declared domains, compared as
sets of exact strings without sorting/mutating arrays. Invalid/empty/duplicate,
malformed Unicode/NUL/overlength or unequal reference domains fail. This validates
relationship compatibility, not SQL CHECK byte membership or index collation.
Standalone enum rendering/validation and the old CHECK encoder remain unchanged
for R3. No claim of complete enum fidelity follows from this check.

Missing/non-PK/incompatible targets fail with safe internal reference errors;
scalar-to-composite and unsupported-key cases have distinct internal codes. R5's
public export422 mapping is not added; existing sanitized route error behavior
remains. JSON reads/generation storage are unchanged. No private payload is put
in these errors, and unsupported relationships are never silently nulled/dropped.
Read-only unique/action/index extension metadata is preserved but never emitted
as unsupported modeled constraints.

## Declaration accounting

For each successful supported fixture in each dialect, an independent lexer
parses quoted identifiers and literals as data. It compares complete declaration
identities, not substring counts that could mistake a name/value for SQL:

- P: one PK per modeled table with flagged PK members.
- K: exactly all flagged PK members, in original per-table order.
- F: one declaration per non-null modeled reference, with exact source/target
  columns and R1 symbol; no duplicate source relationship or missing edge.
- E: every valid modeled enum CHECK with its exact column, ordered literal domain
  and R1 symbol. This proves declaration preservation, not R3 membership semantics.
- MySQL required supporting-index identities/columns match R1's coverage rule.

Representative checked graph totals:

| Fixture | P | K | F | E | PostgreSQL/MySQL deferred FKs |
| --- | ---: | ---: | ---: | ---: | ---: |
| Two-table cycle | 2 | 2 | 2 | 1 | 2 |
| Three-table cycle plus child | 4 | 4 | 4 | 0 | 3 |
| Separate cycles, bridge, self-link, root and leaf | 6 | 6 | 9 | 1 | 4 |
| Multiple FKs to one cyclic target | 2 | 2 | 3 | 0 | 3 |
| Acyclic multiple FKs plus self-link | 3 | 3 | 4 | 0 | 0 |
| Quoted/dotted/newline-name cycle | 2 | 2 | 2 | 0 | 2 |
| Composite source join | 3 | 4 | 2 | 1 | 0 |

SQLite retains the same P/K/F/E identities with all FKs inline. Tests also verify
every ALTER follows every CREATE, inline PostgreSQL/MySQL target tables exist
first, valid self-links remain inline, table traversal permutations yield identical
SQL and input JSON remains unchanged. Valid empty artifacts and unreferenced
legacy tables do not acquire fabricated keys.

## Actual verification

Run once against the final application/test source:

```text
node --experimental-test-module-mocks --import tsx --test tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/artifacts/artifact-safety.test.mjs
```

**159 passed, 0 failed, 0 skipped:** 54 R2 + 36 R1 + 69 artifact-safety tests.
The last suite includes existing S4K B1 races, S5 inspection/current-only exports,
selective freshness, authorization and mocked accounting/rollback behavior.

| Other command | Actual result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `git diff --check` | PASS, exit 0. |

No functional or new environmental failure occurred in this run. The test command
ran outside the sandbox with approval because R1 had established a sandbox tsx
Windows-profile lookup failure. Database/provider interactions in the existing
suite are mocked; no native instance/live backend/provider was started or used.
Node's experimental module-mocking notice and existing Git LF/CRLF warnings are
warnings, not failed checks. No unrelated or PostgreSQL-dependent suite was run.

## Preservation and remaining gates

Captured hashes for 42 pre-existing modified/untracked files. Forty remain
byte-for-byte unchanged; the only two intentional extensions are the renderer
and the two R1 cycle-characterization tests. R1 naming helpers/data, prior S4/S5/
S4K work, frozen documents and all other existing changes are preserved.

R2 is complete as an offline relationship correction. The exporter is **not**
fully faithful/release-ready while R3's known enum literal/membership behavior and
the frozen MySQL engine/row-format/charset/collation table options remain pending.
No table-wide charset/collation option was added here. R1's accepted safe deferred
dependency is neither redone nor silently completed.

R3, R5 typed export errors/renderer markers and separate native verification must
precede exporter release readiness. Native acceptance still requires isolated
PostgreSQL/MySQL/SQLite imports, introspection and FK/PK/CHECK enforcement tests,
including SCC bridges, forward references, self-links and complete supporting
indexes. SQLite FK enforcement must be enabled by that test connection. Cyclic
constraint retention is not a promise that arbitrary cyclic row inserts succeed
without appropriate data/transaction ordering. Physical/native key/value limits
remain separate under B-KEY's limited claim; mocks/text parsing prove none of them.

R4 and R6–R10 are untouched. Both schema generators still require cross-version
revision/head CAS before DB Schema Preview/Apply enablement. All-view completion,
verification and explicit deployment authorization remain mandatory. No commit,
push, deployment, activation, migration, database write or manual browser test
occurred. Stop for independent review; do not automatically begin R3.
