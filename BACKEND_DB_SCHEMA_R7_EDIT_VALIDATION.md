# DB Schema R7 — strict editing validation and complete deltas

2026-11-20. **R7 COMPLETE for the bounded offline stage.** R7 is pure data-layer
work: no schema scope is registered with Preview, and no proposal, artifact,
revision or history is persisted. R8–R10 have not begun.

## Interruption recovery and files

Resumed branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`,
with an empty index and the existing S4I/S4J/S4K and R1–R6 working changes.
No applicable repository/ancestor AGENTS.md was found. The frozen contract,
decision audit, final frontend ACK, backend review and R5/R6 handoffs establish
the unchanged policy. No frontend source was assumed available.

Before interruption, the pure R7 module, synthetic fixture, 111 focused tests
and small document-renderer helper exports were already written. TypeScript
control-flow typing had been corrected. The handoff and final verification were
unfinished. Those files were continued in place, rather than recreated.

| File | R7 change |
| --- | --- |
| `src/services/changes/dbSchema.ts` | New side-effect-free operation/base validation, candidate construction, semantic equality, full artifact deltas and SystemDiff verification for both kinds. |
| `src/services/documentRender.ts` | Exposes the existing validator builder and a shared pure effective-identity helper; reference export validation uses that same conditional mapping. Existing R4 export rules remain intact. |
| `tests/changes/db-schema-changes.test.mjs` | New 111-case R7 suite. On resume, corrected one invalid test fixture and its expected changedFields. |
| `tests/fixtures/db-schema-r7.json` | Synthetic canonical bindings, nested extension data and frozen MySQL key charges, alongside existing R1/R4 fixtures. |
| `BACKEND_DB_SCHEMA_R7_EDIT_VALIDATION.md` | This handoff. |

The old test process/output could not be recovered from the previous execution
session. The necessary focused rerun reproduced **110 passed, 1 failed**, exit 1.
The metadata-preservation test set `nullable:true` on a composite-PK member.
`validateKeys` correctly rejected that candidate as `change_not_valid`; this was
a test-fixture error, not an environment or validator defect. The test now
removes that member's PK flag while leaving the other non-null PK member, and
asserts `changedFields:["primaryKey"]`. Its unchanged-reference/retargeted-reference
metadata assertions remain. No policy or validation was relaxed. The corrected
focused run passes all 111 tests, exit 0.

## Pure API and operation boundaries

Exports include per-kind `*OperationsSchema`, `*OutputSchema`,
`validate*EditingBase`, `*Candidate`, `build*Delta`, `validate*Delta`,
`validate*Diff`, `*SemanticallyEqual` and context assertions. Candidates return
`candidate`, normalized `operations`, `diff`, `affectedSections`, server-derived
`summary` and `warnings`. No lifecycle, provider, database or HTTP dependency is
introduced.

Only complete declared container operations are accepted:

```text
upsert_item / relationalSchema.tables / value: complete RelationalTable
remove_item / relationalSchema.tables / key: existing entityId
upsert_item / documentSchema.collections / value: complete DocumentCollection
remove_item / documentSchema.collections / key: existing entityId
```

Each output is exactly `{operations:[...]}`, with at least one operation.
Unknown operation/container/column/field/reference properties, duplicate writes,
missing removals, mixed-artifact operations and canonical mutation paths fail
closed. Context must be the matching `relational_schema` or `document_schema`
with `selectedTarget:null`. No instruction/request ceilings were changed and no
new endpoint, string or collection-count ceiling was added.

## Relational editing eligibility

- Base and candidate must contain complete valid declared structures, explicit
  nulls/booleans, nonblank unique entityId keys and faithfully renderable names.
  Empty whole artifacts are valid; an emitted table needs a valid PK.
- Existing relational IDs, including generated joins, remain opaque immutable
  artifact keys. Matching a canonical spelling proves no association. Warnings
  explicitly say that association is unverified. New containers require unused,
  exact, uniquely resolved canonical entity IDs; no synthetic IDs are created.
- R1's pinned name comparison, Unicode/filename bounds, exact references and
  deterministic allocation are reused through the actual corrected exporters.
- Each table requires at least one explicitly non-null PK column. Composite
  source PKs remain supported. The selected MySQL InnoDB declared-index profile
  allows at most 16 parts and 3072 bytes: uuid 144, string/enum 1020, integer 4,
  bigint 8, decimal 6, boolean 1, datetime 5, date 3. Text/json keys fail.
  Required scalar FK indexes count against the 64-secondary-index budget unless
  the leading PK column supplies the index. No prefix indexing or implicit PK
  byte charge is invented.
- Exact FK targets must exist uniquely and be a sole PK of the same logical
  type; enum targets require equal exact domains. Scalar references to composite
  targets fail. Composite source PKs, supported cycles and parent-id self-links
  remain supported; direct same-column self-links do not.
- R3 enum domain/encoding rules and all PostgreSQL, MySQL and SQLite renderability
  checks run on the complete payload. No constraints are inferred from extras,
  silently removed, normalized or repaired. MySQL's key arithmetic makes no
  PostgreSQL B-tree tuple or SQLite runtime-capacity guarantee.

## Document editing eligibility

- Every collection key resolves uniquely and case-sensitively to a canonical
  entity. Collection/raw-field uniqueness, MongoDB 8.0 unsharded namespace/name
  rules, BSON logical types and enum rules reuse R4's corrected exporter.
- Identity mapping is shared with export: neither name adds nothing; id-only
  exports as _id; _id-only remains literal; both retain ordinary id and effective
  _id independently. Raw names, types and required flags are never rewritten.
  Initial editing permits implicit identity or scalar objectId effective identity.
  Representable legacy custom-identity exports/reads remain unchanged.
- Relation targets resolve uniquely to canonical entities. References require
  one emitted target with compatible implicit/effective identity; source is
  objectId or array. Embeds require object/array but no emitted target collection.
  The exporter does not enforce live target existence or model complete embedded
  shapes. Warnings retain those limits.
- No SQL enum-label/field-name limit is imposed on MongoDB. The generated
  string/object/array validator's BSON size is calculated and rejected above
  16 MiB as a whole. This is not a per-field ceiling or proof of native command
  envelope acceptance. Native validator/command boundaries remain to be tested.

## Lossless candidates and exact diffs

Inputs and canonical MapprSystem are never mutated. Raw saved JSON is validated
without using stripped schema projections, then cloned. Unknown JSON extensions
survive at stable entityId and raw column/field-name identities. Unchanged
containers survive verbatim. Surviving containers/children keep their original
relative order; new items append in operation/list order. Returned declared
operations reproduce that same candidate ordering.

Reference extras survive only for an unchanged `[table,column]` tuple; relation
extras survive only for unchanged `[kind,targetEntityId]`. Retargeting replaces
the link object and keeps old extras in before snapshots. Renames are explicit
remove/add for nested identities, with no inferred metadata transfer. Dangling
references reject the complete candidate; no hidden cascade runs.

`diff.relationalSchema` contains complete `{before:{tables},after:{tables},tables}`;
`diff.documentSchema` contains the corresponding complete collection payloads.
Each container delta has full added/removed rows and changed rows with full
before/after, truthful changedFields and complete nested column/field deltas.
Container changedFields are tableName/columns or collectionName/fields. Nested
changedFields are type/nullable/primaryKey/references/enumValues for SQL and
type/required/enumValues/relation for documents. Identity keys are excluded.

Only keyed container/child ordering is ignored for semantic comparison. Enum
order and arbitrary raw arrays remain significant. No-op/reorder-only proposals
fail. Supplied deltas are structurally checked and independently reconstructed;
membership, snapshots, extras and changedFields must match server truth.
The other canonical SystemDiff sections must be exactly empty, hasChanges true,
and affectedSections exactly `["relationalSchema"]` or `["documentSchema"]`.
No history across independent generations is fabricated.

Malformed/edit-ineligible bases use existing `invalid_base_artifact`; invalid
operations/candidates/claimed deltas use `change_not_valid`; semantic no-ops use
`no_changes`; unsupported context uses `unsupported_scope`. No new HTTP error
contract is registered. Unexpected exporter/programming errors are not
misrepresented as validation failures.

## Verification

Focused command:

```text
node --import tsx --test --test-reporter=tap tests/changes/db-schema-changes.test.mjs
```

Corrected result: **111 passed, 0 failed, 0 skipped/cancelled; exit 0**.
Coverage includes bindings/opaque joins, additions/removals, key and name limits,
PK/FK/enum compatibility, identity mappings, generated-empty artifacts,
readable-but-edit-ineligible legacy bases, explicit retargeting, nested metadata,
frozen inputs, complete diffs, forged deltas, no-ops and scopes staying disabled.

Final regression command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs
```

Final regression result: **1094 passed, 0 failed, 2 skipped, 0 cancelled;
1096 tests total; exit 0**. The two optional PostgreSQL-dependent S4I/S4J
tests were skipped, not executed or counted as passes.

| Regression group | Passed |
| --- | ---: |
| R7 validation/candidate/diff | 111 |
| R6/B1 and existing artifact safety | 121 |
| R5 export boundary | 75 |
| R4 Mongo renderer | 119 |
| R3 enum/profile | 79 |
| R2 relationships | 54 |
| R1 names | 36 |
| S4K validation and shared Preview/Apply/Reject | 440 |
| S4I/S4J focused compatibility | 59 |

| Other command | Actual result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `git diff --check` | PASS, exit 0; existing LF/CRLF notices only. |

Test output was captured locally to prevent truncation. Tests run outside the
sandbox with approval because the previous stages established its Windows tsx
profile-lookup failure. All provider/database boundaries are mocked; temporary
HTTP test fixtures are not live backend services. No native execution was done.

## Preservation, limitations and next gate

A resumed SHA-256 manifest checks 62 existing modified/untracked project files
after the explicitly documented fixture correction; all remain byte-identical
at verification. The earlier session's hash values are not available in this
resumed tool state, so no reconstructed pre-interruption hash comparison is
claimed. Existing R1–R6/S4K sources are preserved; only the listed R7 helper
extensions and new pure files belong to this stage. HEAD, branch and empty index
remain unchanged. No configuration, frozen policy, migration, release gate or
canonical schema changed; no commits/pushes were made.

R7 verifies payload eligibility, not provenance/freshness or coherent live base
capture. R8 must bind these pure results to the existing immutable proposal and
R6 capture/ready-publication protocol; R9 must replay operations and revalidate
the complete saved base/candidate/diff under the established transaction locks.
Neither is authorized here. Reorder-only support remains excluded.

Real PostgreSQL map/artifact lock ordering, visibility, CAS and atomic persistence
remain unverified. R1–R5 native PostgreSQL/MySQL/SQLite/MongoDB export behavior,
including MySQL index/collation capacity and BSON/command limits, also remains
outstanding. Frontend schema-operation/diff integration and later browser tests
remain separate. No mocks or source checks establish those native behaviors.

Final verdict: **R7 COMPLETE for this bounded offline stage**. No unresolved
R7 test failure or policy contradiction remains. Stop for independent R7 review;
do not automatically begin R8. Native concurrency verification remains mandatory
before schema Preview/Apply enablement; all-view verification and explicit
authorization remain mandatory before deployment.
