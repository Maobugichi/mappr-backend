# DB Schema R4 — MongoDB export fidelity

2026-11-16. **R4 COMPLETE for the bounded offline implementation stage.**
357 tests pass. Native MongoDB execution, R5 export-boundary/version work and
schema-generator CAS remain separate gates. This is not exporter release readiness.

## Interruption recovery and scope

Before interruption, the repository/instruction checks, frozen-contract reading,
renderer/schema/generation/export inspection and test-convention review were
completed. The last successful action read the document route/export helpers,
remaining acknowledgment/report sections and existing test references. No R4
source edits, R4 files or test execution had occurred at that point.

On resuming, Git status, the actual renderer and relevant diffs confirmed that
state. Branch remains `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`.
No applicable AGENTS.md was found. The 49-file pre-interruption preservation
baseline was retained. Implementation, new fixtures/tests, verification and this
handoff were completed after resuming; completed preflight was not restarted.

| Exact file | Change |
| --- | --- |
| `src/services/documentRender.ts` | Shape/name/domain/reference preflight, conditional identity interpretation, safe property dictionary and JSON.parse script transport. |
| `tests/artifacts/document-render.test.mjs` | 119 new focused offline tests, including full wrapper parsing and mocked existing generation synthesis. |
| `tests/fixtures/document-r4.json` | Synthetic BSON type expectations, Unicode/enum labels, special-property metadata and representative generated collections. |
| `BACKEND_DB_SCHEMA_R4_MONGO_EXPORT.md` | This handoff. |

R1–R3 SQL source/tests/fixtures, existing S4/S5/S4K work, schema definitions,
generation code, routes, migrations, flags, provenance and frozen policies are
unchanged. No new dependency or public wire shape was introduced.

## Property construction and script serialization

Validate declared shape using the existing schema, but retain the original raw
objects instead of using its stripped projection. Check all collections/fields
before constructing output. Duplicate raw names and duplicate effective output
keys fail, never overwrite. Shape, names, reference compatibility and enum checks
run in deterministic phase/input traversal order.

Build the properties dictionary with a null prototype. Literal `__proto__`,
`constructor`, `prototype` and `hasOwnProperty` become ordinary own data keys.
Required arrays retain their declared flags and input order after the agreed
alias mapping. No additionalProperties rule or mandatory identity is inserted.

The exported wrapper is now:

```javascript
db.createCollection("collection name", {
  validator: JSON.parse("escaped JSON text containing the complete validator")
});
```

Both collection names and validator JSON text use JSON string serialization with
explicit U+2028/U+2029 escaping in JavaScript source. Raw names/values never become
executable expressions or object-initializer prototype setters. No eval, reviver
or Extended JSON conversion is used. The tests decode both JSON layers and
consume the entire fixed wrapper grammar; they do not execute generated scripts.

All existing logical-to-BSON type mappings remain unchanged. Enum domains are
nonempty distinct exact string arrays, preserving label order, spelling, control
characters, supplementary Unicode and empty labels. Malformed Unicode/NUL labels
fail the accepted domain rule; no SQL 255-scalar limit is applied. Non-enum
enumValues must be null. Missing/invalid domains cannot become unrestricted strings.

Input field/collection/relation metadata and nested extensions remain unchanged.
Unknown extensions are not interpreted as additional MongoDB validation rules.
Rendering is a projection; it does not rename stored fields or rewrite records,
operations, histories or metadata.

## Identity and relationship behavior

| Raw fields | Exported outcome |
| --- | --- |
| Neither id nor _id | Add no explicit identity field or required flag. |
| id only | Export as _id, retaining its declared type and required flag. |
| _id only | Keep literal _id and its own definition/required flag. |
| Both | Literal _id is identity; raw id is an independent ordinary property. Both definitions and flags survive, regardless of field order. |

The same mapping function is used for output keys and target-identity lookup.
Standalone representable legacy custom identities retain their declared types;
the future optional scalar-ObjectId **editing** subset is not imposed on them.
An array-valued effective _id is rejected as unrepresentable. An ordinary raw id
array with a separate valid literal _id is preserved.

References require objectId/array source types and exactly one emitted collection
matching the exact target entityId. Its effective identity must be implicit or
ObjectId; an ordinary raw id cannot hide an incompatible literal _id. Missing,
ambiguous, case-mismatched or incompatible reference targets fail safely. A custom
identity remains exportable alone but is not falsely described as an ObjectId
reference target.

Reference arrays retain `items:{bsonType:"objectId"}`; scalar references retain
objectId typing and descriptive target text. Neither enforces target existence.
Embeds require object/array types, remain descriptive and do not require an emitted
target collection or synthesize nested validators. Unique canonical embed/entity
binding needs the future R7 snapshot and is not claimed by this collections-only
renderer. Implicit identity describes normal MongoDB default generation, not an
ObjectId-only rule for every client-supplied _id.

## Naming and conditional execution profile

Implemented frozen MongoDB 8.0/FCV 8.0, unsharded, simple/default binary-collation
naming predicates, with mongosh 2.3+ JSON.parse transport:

- Collections: nonempty well-formed Unicode, at most 191 UTF-8 bytes; no NUL or
  dollar anywhere; no exact leading `system.` or contained `.system.`. Other
  periods, spaces, punctuation and supplementary Unicode remain literal names.
- Fields: nonempty well-formed Unicode, no NUL, no literal period and no leading
  dollar. Interior dollar signs, spaces, punctuation and safe special property
  names are allowed. No SQL grammar, ASCII folding, Unicode normalization or
  standalone 63/255-byte field limit is introduced.
- Names are unique by exact case-sensitive string equality. The field dot/dollar
  exclusions are $jsonSchema capability limits, not claims about BSON storage.

Namespace arithmetic is exactly **63 database bytes + 1 separator + 191 collection
bytes = 255**. The operator must choose an empty ordinary user database whose
well-formed name is 1–63 UTF-8 bytes, excludes NUL, slash, backslash, period, space,
double quote, dollar, star, less/greater-than, colon, vertical bar and question
mark, and is not admin/config/local. No connection, database-selection parameter,
USE statement or runtime inspection was added. Sharded and other engine profiles
are not certified. Full BSON/command-size and native enforcement limits remain
separate engine concerns; absence of a field-name cap does not waive them.

Safe internal `DocumentRenderError` codes cover invalid_schema,
invalid_identifier, duplicate_identifier, invalid_reference, invalid_enum and
unrepresentable_literal, with fixed messages and positional paths. Unsupported
exports return no partial script. R5 public HTTP 422 mapping and renderer markers
are not implemented; existing sanitized error behavior is unchanged.

## Actual verification

Executed once against the final application/test source:

```text
node --experimental-test-module-mocks --import tsx --test tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/artifacts/artifact-safety.test.mjs
```

**Exit 0: 357 passed, 0 failed, 0 skipped, 0 cancelled.**

| Suite/check | Actual result |
| --- | --- |
| R4 document renderer | 119 passed. |
| R1 SQL names | 36 passed. |
| R2 SQL relationships | 54 passed. |
| R3 SQL enums/profile | 79 passed. |
| Existing artifact safety | 69 passed. |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `git diff --check` | PASS, exit 0. |

R4 covers all four identity cases in both field orders and required combinations;
special own properties/prototype integrity; raw nested metadata; complete BSON
type/enum/required structures; implicit/custom identities; reference descriptors
and target selection; descriptive embeds; safe injection-looking/Unicode/control
transport; duplicate/unsupported definitions; exact case/normalization behavior;
191/192-byte UTF-8 boundaries; field dot/dollar cases; long names; empty artifacts;
and existing many-to-many synthesis using one **mocked** generateStructured call.

Existing R1/R2/R3 declaration accounting, naming, cycles, composites and enum byte
fixtures pass unchanged. The artifact suite retains S5 tracked reads, guarded
exports, provenance/freshness, B1 races, authorization and mocked usage/rollback
behavior. Its ephemeral test HTTP listener is not the application backend.

No functional test/check failure occurred. The test command ran outside the
sandbox with approval because earlier runs established a sandbox-only tsx Windows
profile lookup failure. Experimental module-mocking and existing LF/CRLF notices
are warnings. No native database or PostgreSQL-dependent suite was run.

## Preservation and remaining gates

All **49 pre-existing modified/untracked files remain byte-for-byte unchanged**
against the retained SHA-256 baseline, including all R1–R3 and S4/S5/S4K work.
Only the previously clean document renderer was modified; the test, fixture and
this report were added. The Git index remains empty. No unrelated file was edited.

No unresolved R4 implementation blocker was found. Native verification still
requires separately authorized isolated MongoDB 8.0 execution: inspect the actual
validator received from the generated mongosh script, test own properties and
prototype integrity at that boundary, type/enum/required enforcement, identity
cases, reference arrays, collection/namespace Unicode boundaries and BSON/command
size limits. Parsing JSON/text cannot establish those results. Embedded shape and
referential-existence enforcement remain absent model capabilities, not renderer
omissions to be invented here.

R5 error transport/renderer fingerprints and coordinated frontend identity labels
remain required before release. R6 cross-version CAS must protect both schema
generators before DB Schema Preview/Apply enablement; R7–R10 remain future work.
No database, mongosh, migration, live provider/service, browser test, commit, push,
deployment or activation occurred. Deployment remains prohibited until every
required view is implemented/verified and explicitly authorized. Stop after R4
for independent review; do not automatically begin R5.
