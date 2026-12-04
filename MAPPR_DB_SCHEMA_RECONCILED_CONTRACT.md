# Mappr DB Schema — reconciled implementation contract

2026-11-16. **FROZEN FOR IMPLEMENTATION CONTRACT.** This is a bilateral policy/
interface freeze only. No exporter correction, schema editing implementation,
CAS protection or native test completion is established or authorized by it.

`FRONTEND_DB_SCHEMA_FINAL_POLICY_ACK.md` accepts B-NAME, B-ENUM, B-MONGO,
B-MONGONAME and B-API. Backend formally **ACCEPTS B-KEY's modification** in that
document's Section 3, including its exact replacement claim reproduced in
Section 12.B below. The arithmetic and composite-key support remain unchanged.
All six material policies are now bilaterally accepted; no further six-policy
acknowledgment request is outstanding. Sections 11–12 are the current authority.

Earlier BLOCKED/READY statuses in the historical audit/request record describe
earlier stages, not this final decision. The interrupted investigation did not
produce a recovered freeze; this freeze follows the actual final frontend
response and backend acceptance recorded here. Implementation, offline/native
verification and all existing release gates remain separate future requirements.

The latest user instruction supersedes the earlier conservative-export subset.
Fix a representable schema's serialization instead of prohibiting it merely to
avoid a renderer defect. Keep real model/native-engine limits explicit. Never
weaken validation, omit constraints, truncate user names or silently repair data.

The frontend handoff, backend review and frontend acknowledgment were read in
the session; their accepted architecture remains intact. Earlier documents are
historical evidence. This document records the final accepted exporter-first
policies; it does not reopen the five accepted policies or start implementation.

## 1. Preserved architecture and wire boundaries

- `relational_schema` / `document_schema`, whole-artifact `selectedTarget:null`;
  one artifact per shared Preview/Apply/Reject proposal.
- Existing relational entityId values, including joins, are immutable opaque
  unique artifact keys. String equality with a canonical ID proves no origin or
  association. New containers use unused uniquely resolved canonical keys; no new
  synthetic IDs. Document keys remain uniquely canonical-bound.
- Operation collections `relationalSchema.tables` / `documentSchema.collections`;
  complete container upsert/remove and complete nested server-owned deltas.
- `diff.relationalSchema` / `diff.documentSchema`, matching affectedSections and
  separate Apply record fields. No generated schema enters MapprSystem.
- R→R+1 atomic selected-artifact publication, unchanged canonical JSONB, history,
  verified review_edit provenance and immutable durable receipt in one transaction.
- Shared authorization, quotas, idempotency, expiry/replay and release gates;
  B1-style cross-version revision/head CAS for both schema generators is still
  mandatory future work. The existing API-only checks are not enough.
- Nested raw metadata survives editing by acknowledged identity; explicit
  regeneration remains replacement. Mixed API/schema/canonical history remains
  ascending with recorded events, not net snapshots across regeneration.

Common envelopes/errors/recovery continue to reference
`BACKEND_S4K_B5_FRONTEND_HANDOFF.md` and the accepted parts of
`BACKEND_DB_SCHEMA_AI_EDITING_REVIEW.md`. No new endpoints or lifecycle are proposed.

## 2. Evidence and scope

Branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`; existing working
changes preserved, index empty. Applicable instruction paths were inspected;
no backend AGENTS.md was found. Frontend source is not available here.

Confirmed from source:

| Source | Finding |
| --- | --- |
| `src/schema/relationalSchema.ts` | Complete logical columns, scalar references and multiple primaryKey flags; no constraint-name or composite-FK object. |
| `src/schema/documentSchema.ts` | Raw field names, declared types/required/enum/relation; no separate identity field or nested embedded schema. |
| `src/services/relationalRender.ts` | Delimiter wrapping without identifier escaping; generic string quoting; all PK flags emitted as a composite PK; cyclic FK declarations omitted. |
| `src/services/documentRender.ts` | Unconditional id→_id alias and ordinary-object property assignment can overwrite/drop modeled fields. |
| `src/services/relationalSchema.ts`, `src/services/documentSchema.ts` | Existing grounding/synthesis and generation replacement; not strict editing validators. |
| `src/middleware/artifactReads.ts`, `src/services/artifacts/registry.ts` | Snapshot/export guards, dependency fingerprints and fixed renderer fingerprint marker. |
| `tests/artifacts/artifact-safety.test.mjs` | Existing mocked safety/transport tests, largely empty schema payloads; these do not establish complete SQL/Mongo serialization fidelity. |

Public vendor documentation/source was read for engine-specific behavior. No
renderer, test, database, provider or application service was executed. Proposed
native behavior below is not described as dynamically verified.

## 3. Correction E1 — SQL identifiers and constraint names

**Smallest source scope:** `src/services/relationalRender.ts`; renderer-version
integration in `src/middleware/artifactReads.ts` and, if kept centrally,
`src/services/artifacts/registry.ts`. No generation or schema-shape change.

### Identifier serialization

Replace delimiter wrapping with actual dialect quoting: double embedded `"`
inside PostgreSQL/SQLite double-quoted identifiers; double embedded backticks
inside MySQL backtick-quoted identifiers. Apply the same function to every table,
column, referenced target and generated constraint/index identifier. Never use
identifier escaping as string-literal escaping. Preserve the original spelling.

Do not retain the ASCII-only grammar or 48-byte table ceiling merely to hide
missing escaping or generated-name overflow. The accepted direction is native
quoted-name support within the explicit Section 12.A profile, using
63 UTF-8 bytes for table/column names and its exact native reserved-name/path/
case predicates. Their implementation and conformance tests remain pending.
This is not a claim that every quoted
string is legal in every engine. No SQL bound applies to opaque entityId keys.

PostgreSQL's standard identifier limit and embedded-quote rule are documented in
[its lexical specification](https://www.postgresql.org/docs/17/sql-syntax-lexical.html).
Keep SQLite's native reserved `sqlite_` table prefix exclusion; it is an engine
restriction, not an exporter defect. See
[SQLite CREATE TABLE](https://sqlite.org/lang_createtable.html).

### Generated names

Current Mappr SQL supplies no constraint symbols. MySQL derives table-name plus
`_ibfk_`/`_chk_` and an ordinal under its 64-character limit; PostgreSQL generates
names and can shorten/disambiguate them. See
[MySQL identifier limits](https://dev.mysql.com/doc/refman/8.4/en/identifier-length.html)
and [PostgreSQL constraint-name source](https://raw.githubusercontent.com/postgres/postgres/REL_17_STABLE/src/backend/catalog/pg_constraint.c).

**Concrete insufficiency of bare 48/63 caps:** a 48-byte ASCII table plus a
63-byte enum column implies a PostgreSQL default CHECK-name candidate of
48+1+63+6 = 118 bytes before shortening; the analogous FK candidate is 117.
Independent caps do not prove no generated shortening/collision. This is static
reasoning, not an observed database test. Do not solve it by shrinking otherwise
valid column names to 8/9 characters.

Proposed correction: emit explicit, bounded, deterministic FK/CHECK symbols and
PostgreSQL/SQLite PK symbols independent of raw-name concatenation. MySQL's PK
name is natively `PRIMARY`; do not promise a persisted custom MySQL PK name.
The complete allocation and supporting-index recommendation is in Section 12.A.
`mappr_pk_`, `mappr_fk_`, `mappr_ck_` plus 24 hex digest characters gives 33 ASCII
bytes before any collision suffix. Hash unambiguous JSON identity tuples, not
delimiter-joined strings or UUID sort order.

Allocate symbols in stable tuple order, reserve all generated symbols and table
names, and detect collisions (including PostgreSQL PK backing-index namespace).
Resolve collisions with deterministic generated-only suffixes within the bound;
never truncate or rename user identifiers and never rely solely on hash odds.
If allocation fails, fail the whole export, not a constraint. Existing target
database objects are outside a CREATE-only export's knowledge; do not imply this
is an idempotent migration or a guarantee against an occupied namespace.

**Expected behavior:** supported quoted names round-trip; all declared PK/FK/CHECK
constraints have stable safe names and remain present, even at name boundaries.

**Regression requirements:** delimiter/reserved-word/Unicode/injection-looking
names, boundary/overflow, case collisions, 48/63 constrained names, two tuples
whose naive underscore names collide, deliberate digest collisions, table versus
PK-index name collision, deterministic output and actual reference target spelling.
Use tuple identities rather than `table.column` strings when names contain dots.

**Compatibility:** SQL text and generated database symbols change intentionally;
structured GET/generation/proposal JSON does not. CREATE-only files are not an
upgrade script for previously imported tables. Broader editing names are accepted
by the final frontend ACK; matching conformance fixtures and coordinated frontend
validator implementation are still required. No new request fields are required.

## 4. Correction E2 — preserve every modeled FK, including cycles

**Smallest source scope:** `src/services/relationalRender.ts`, reusing its existing
SCC and ordering logic; no schema/generator change.

The current cyclicTables union omits both true cycle-internal edges and edges
between different cyclic components. These scalar relationships are already
expressible by the model. A blanket editing ban is no longer the chosen solution.

Proposed algorithm:

1. Retain SCC membership, not just one global set. Identify a non-self edge as
   cycle-internal only when both endpoints are in the same component of size >1.
2. Preserve acyclic and valid self FKs inline. A supported self-link uses distinct
   source/target columns, such as parent_id→id. Do not approve id→itself as portable:
   MySQL excludes an FK from a column to that same column. Topologically order the component
   graph deterministically, preserving existing acyclic ordering when possible.
3. PostgreSQL/MySQL: emit table definitions first and then named
   `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY ...` for the deferred cycle-
   internal edges. Every deferred edge must appear exactly once in that phase.
4. SQLite: retain **all** FK declarations inline, including forward references;
   no unsupported ALTER ADD CONSTRAINT is generated. SQLite does not require
   referenced parent definitions to exist at CREATE TABLE time. See
   [SQLite foreign-key documentation, section 5](https://sqlite.org/foreignkeys.html).

The same documentation notes that FK enforcement must be enabled by the consumer;
the renderer must not claim a connection setting it never applies. Do not disable
checks to import a lossy script. Creation of constraints is not a promise that
cyclic row insertion is possible without suitable data/transaction ordering.

**Expected behavior:** two-/three-table cycles, valid self-reference and edges
between cyclic components all remain faithfully declared. Remove “omitted FK”
notes and the omission behavior, not the relationship. Validate complete target
integrity before rendering; dangling/ambiguous targets still fail.

**Regression requirements:** self FK, A↔B, three-table cycle, two SCCs with a
one-way bridge, downstream acyclic child, many FKs per table, no duplicate or
missing declarations, creation/deferred phase order, SQLite inline retention and
acyclic compatibility. Later authorized native tests must inspect actual declared
constraints and reject bad rows with enforcement enabled.

**Compatibility:** SQL bodies now include constraints previously lost. Existing
imports that depended on omitted FKs may reject inconsistent data; that is an
intentional correction, not grounds to suppress constraints. JSON/wire shapes
are unchanged. This supersedes the earlier multitable-cycle editing ban once
the correction is implemented and verified.

## 5. Correction E3 — enum literal and CHECK fidelity

**Smallest source scope:** `src/services/relationalRender.ts`; Mongo enum
serialization remains JSON-based in `src/services/documentRender.ts`.

Do not reject apostrophes, backslashes, Unicode or representable control
characters merely because one quote routine serves three dialects. The earlier
E-string/quoted-text suggestions did not settle equality semantics. The exact
recommended CHECK encodings and byte-comparison rule are now in Section 12.C.
Binary values there are deliberate CHECK operands; stored enum columns remain
text, not BLOB/bytea columns. The comparison rule is a bilaterally accepted product
decision, not existing renderer behavior.

No trim, Unicode normalization, label sorting, replacement decoding or lossy
ASCII substitution. Keep SQL enum bounds tied to the existing varchar(255)
mapping: at most 255 Unicode scalar values per label, not UTF-16 code units or
UTF-8 bytes. Reject malformed Unicode; PostgreSQL text cannot represent NUL, so
NUL remains a genuine cross-SQL exclusion rather than a missing-escape workaround.
Other control characters must be serialized correctly and tested, not blanket-
banned to compensate for quoting. Mongo values do not inherit SQL length limits.

Retain acknowledged domain checks: enum has a nonempty array of distinct exact
string labels; non-enum has enumValues:null. No null↔[] coercion. A missing enum
domain cannot silently become unrestricted varchar. Exact membership under
case/accent/trailing-space collations must be specified and tested; literal
round-trip alone is insufficient. The backend recommendation is byte-exact
membership, with explicit comparison expressions rather than database-wide
collation changes. The final frontend ACK accepts that rule; its implementation/
native verification remain pending. It is not permission to drop the CHECK or
collapse labels.

**Regression requirements:** apostrophe, backslash and combinations, LF/CR/tab,
Unicode BMP/supplementary characters, 255/256-scalar boundaries, NUL/lone surrogate,
duplicate versus distinct labels, case/accent/trailing-space cases, all three
dialects, MySQL parser modes, nonempty CHECK emission and enum order preservation.

**Compatibility:** text changes; structured enum arrays and API shapes do not.
Native round-trip and enforcement evidence must be obtained later on isolated
targets before claiming verified cross-dialect fidelity. No tests ran here.

## 6. Correction E4 — Mongo property safety and id/_id collision semantics

**Smallest source scope:** `src/services/documentRender.ts`; shared export error/
renderer-version boundary as in Section 8. No canonical or generated-record
schema addition is required.

### Safe property construction

Build validator property dictionaries with null prototypes or safe own-property
creation, rather than assignment into `{}`. Apply this to any nested mapping
introduced by the correction. Preserve ordinary names including `__proto__`,
`constructor`, `prototype` and `hasOwnProperty` as literal own properties when
native naming rules permit them. Do not retain a special editing ban merely to
hide JavaScript prototype behavior. Detect duplicate raw names before constructing
the dictionary; never use last-writer-wins. Preserve required flags and list
ordering; JSON.stringify continues to escape collection names and values.

Native field-name/namespace limits remain real validation boundaries, not SQL
limits or JavaScript workarounds. See
[MongoDB naming/namespace limits](https://www.mongodb.com/docs/manual/reference/limits/).
No ASCII-only/SQL-length rule is justified just by the property-construction bug.

### Accepted collision correction — coordinated implementation pending

The model has two different raw field names; the current unconditional alias can
collapse them. Accepted deterministic rule, independent of array order:

| Raw fields present | Exported mapping |
| --- | --- |
| Neither id nor _id | Preserve implicit identity behavior; insert no field. |
| id only | Keep legacy alias id→_id. |
| _id only | Keep literal _id. |
| Both | Literal _id is the identity; raw id remains ordinary literal id. Preserve both definitions and required flags. |

No field is overwritten, deleted, renamed in stored JSON or converted to another
type. Preserve the initial scalar ObjectId policy for the **effective identity**;
when both exist, ordinary id is not a second identity and uses normal declared
field rules. Do not widen custom effective-identity types implicitly.

This deliberately revises the earlier frontend acknowledgment's “both names are
always edit-ineligible” policy, which compensated for the alias collision. The
final frontend ACK Section 5 accepts the replacement. It changes
rendering/validation/display semantics even though JSON shapes do not change.
Frontend must implement its accepted id label/mapping and receipt/diff
validators before integration; its files are named in the handoff and were not
accessed here. Duplicate raw/effective output keys must still fail clearly—never
silently choose an array winner or invent another target name.

**Regression requirements:** all four mapping cases in both field orders,
mixed required flags, scalar ObjectId identity versus ordinary string/integer id,
duplicate raw names, special own-property names, unchanged Object.prototype,
serialized validator retaining every field, implicit identity without insertion,
reference arrays and descriptive embeds. Parse known JSON output for assertions;
do not eval exported scripts in an ordinary unit test.

**Compatibility:** structured reads/generation remain unchanged. Previously
colliding exports gain both constraints/fields rather than last-writer behavior;
frontend alias presentation needs coordination. A typed failure is necessary for
genuinely invalid/unrepresentable data, not a substitute for safe construction.

## 7. PK/FK classification: fix serialization, do not invent a missing model

| Case | Classification and proposed handling |
| --- | --- |
| Multiple primaryKey flags in one source table | Already representable and already emitted as one composite PK. Preserve all columns/order; add regression proof, not an exact-one-PK rule. |
| Existing opaque join, composite source PK, scalar FKs to sole-PK parents | Supported; fix naming/ordering/escaping/cycle serialization as needed. Do not reject merely because it is a join or composite source. |
| Sole-PK self-reference between distinct columns | Representable; retain inline exactly once, including after SCC changes. Direct same-column self-reference is excluded by the MySQL profile, as distinguished in Section 12.B. |
| Nullable=true together with primaryKey=true | Contradictory declared intent: current code forces NOT NULL. Keep explicit PK non-null validation; show a precise error, not hidden JSON repair. Preserve legacy read/generation behavior. |
| Wrong/dangling/ambiguous target or incompatible declared type | Domain-invalid. Correct validation/error handling; do not silently null references or emit known-invalid SQL. |
| A scalar FK aimed at one component of a composite target PK | Model gap, not cycle/quoting defect. No grouped source/target key exists, and no independent unique flag is declared. Keep rejected; never infer a composite FK from nearby scalar references. |
| Alternate unique-key targets, ON DELETE/UPDATE actions, prefix/functional indexes | Missing declared capabilities. Unknown metadata is read-only and does not authorize emitting new constraints. Separate model/wire review required. |
| text/json as MySQL PK without required prefix/expression capability | Native/model limitation, not grounds to silently change logical type. No automatic varchar cast, prefix truncation or synthesized index expression. |
| Other mapped scalar key types | uuid, string, integer, bigint, decimal, boolean, datetime, date, enum: accepted exact MySQL declared-index checks and the limited guarantee are in Section 12.B. Native verification remains pending; the arithmetic does not certify PostgreSQL/SQLite indexed-value capacity. |
| Minimum one PK per emitted table | Retain the acknowledged product rule unless separately changed; SQL rendering capability itself does not require it. Do not describe it as a workaround for an exporter defect. |

No composite-FK schema field is added in this effort. Generation synthesis can
still produce scalar references to composite parents; such a payload remains
readable but cannot be certified faithful by inventing the absent grouping.
Keep exact target/type/enum-domain checks and complete explicit reference edits.

Evidence: both schema definitions, synthesizeJoinTables in
`src/services/relationalSchema.ts`, and current PK/FK rendering. No generator
grounding/synthesis changes are needed for the renderer fixes. Native key limits
are documented by [MySQL InnoDB](https://dev.mysql.com/doc/refman/8.4/en/innodb-limits.html);
an allowlist alone does not prove every large composite key fits every engine.

**Correction/test scope for these key cases:** keep serialization in
`src/services/relationalRender.ts`; use generator fixtures from the existing
services without changing their output. Test a two-column source PK with two
independent FKs to sole-PK parents, a sole-PK self-link, compatible/incompatible
enum targets, contradictory null flags, exact target-name escaping and scalar
references to composite targets. Supported cases retain every declaration;
unsupported cases fail precisely without synthesizing uniqueness. There is no
wire-shape change for a renderer correction. Adding grouped/composite references
would require a separate `src/schema/relationalSchema.ts` and coordinated frontend
model change, so it is explicitly excluded from these stages.

## 8. Shared boundary, errors, provenance and compatibility

Use the corrected renderer for both export and future editing renderability
checks. Validate before producing output; on a real unrepresentable case return
a complete safe error, never a partial script or comments standing in for an FK.
No executing generated SQL, data migration or AI call is part of rendering.

**Accepted boundary change, not existing API support:** guarded legacy exports
return HTTP 422 with the complete body/reason vocabulary in Section 12.E for
domain/renderability failures, while retaining existing S5 stale/auth errors.
Future invalid editing bases retain 409 invalid_base_artifact; malformed candidates
retain 422 change_not_valid in the shared envelope. Map a typed render error in
`src/middleware/artifactReads.ts`; preserve no-store and export guard behavior.
This new export error is an additive wire change accepted in the final frontend ACK.
GET saved/current records and POST generation success envelopes do not change.

Change the appropriate **renderer fingerprint version** when output semantics
change, with fixed per-kind markers for SQL and document rendering. Do not bump
generatorVersion/dependency policy merely to fix serialization: existing stored
schema payloads/provenance are not modified and must not be declared stale or
forced through AI regeneration. Preserve current revision/generation/render
headers and coherent snapshot reads. Extend existing artifact-safety regression
coverage to verify this distinction.

The correction set does not change quotas, edit authorization, stored revisions,
proposal replay, artifact generation CAS, JSONB metadata persistence or API
editing behavior. No repair/backfill/migration or release-gate expansion is needed
just to implement these pure exporter corrections.

## 9. Future test/file scope and compatibility risks

Proposed new dedicated tests/fixtures (not created here):
`tests/artifacts/schema-render-fidelity.test.mjs` and
`tests/fixtures/schema-render-fidelity.json`. Extend existing
`tests/artifacts/artifact-safety.test.mjs` for typed export errors, metadata and
renderer-version effects. Generator-produced fixtures should call existing
generation helpers with mocked AI, including joins and composite parents; do
not alter generation behavior just to make fixtures pass.

For every successful export, account for every declared PK/FK/CHECK and every
mapped document field. Golden text alone is insufficient: inspect complete
declarations/validator structures and later verify native constraints under
separate authorization. Include acyclic legacy examples so justified output
changes are distinguished from accidental regressions. No tests were executed
in this documentation task.

B-KEY verification must keep the MySQL declared-index cases distinct from
PostgreSQL small/large, incompressible/compressible composite indexed values and
SQLite native record/index capacities. Empty-table DDL success proves neither
arbitrary-data import nor all future inserts. A hypothetical value-dependent
PostgreSQL failure is not an observed key_limit_exceeded result or proof that the
schema is universally unexportable. Do not invent a universal PostgreSQL key-byte
limit, reject all composites or alter modeled values/types/constraints to pass.

Compatibility risks that require explicit review:

- SQL consumers may compare exact text or rely on old auto-generated constraint
  names; those are not schema API fields, but operational references can change.
- Correctly emitted FKs/CHECKs reject data old lossy exports accepted. This is
  deliberate fidelity, not a reason to remove the constraint.
- SQLite forward-reference declarations require valid final target keys and
  enabled enforcement for runtime guarantees; PostgreSQL/MySQL ALTER phases must
  all succeed. Do not label the script a cross-engine transactional migration.
- Enum values must round-trip without changing collation/normalization semantics
  invisibly; accepted byte membership and engine profiles still need executable
  conformance/enforcement evidence.
- Conditional id aliasing broadens the prior collision case and affects frontend
  identity labels, target resolution and validation, despite unchanged raw JSON.
- Readable artifacts with genuinely missing model capabilities remain
  edit-ineligible; feedback must distinguish these from corrected renderer bugs.

## 10. Corrected implementation ordering — separate reviewable stages

| Stage | Authorized later scope | Dependency / stop condition |
| --- | --- | --- |
| R1 SQL names | Identifier escaping, pinned identifier comparator, deterministic constraint/supporting-index allocation and pure tests. | Explicit R1 instruction and accepted Section 12.A profile/predicate. No enum, Mongo or editing lifecycle changes. |
| R2 SQL graph | Constraint-preserving SCC/creation phases and complete PK/FK/CHECK declaration accounting. | R1 names; valid self-column distinction and composite-model limits retained. |
| R3 SQL enums | Accepted literal/comparison/charset policy and dedicated regression fixtures. | Frozen Section 12.C; supported profile and separate native verification retained. |
| R4 Mongo | Safe own-property/script transport separately from the accepted semantic alias change. | Independently reviewed slices/tests must conform to frozen Section 12.D and coordinated frontend behavior. |
| R5 Export boundary | Approved 422 mapping, renderer fingerprint versions and transport fixtures. | Accepted error vocabulary and frontend consumer tests; preserves existing S5/auth/query precedence. |
| R6 Schema CAS | B1-style revision and cross-slot head checks for both generation routes. | Independently reviewable; complete before artifact-bound Preview/Apply can be enabled. |
| R7 Editing validation | Strict schemas, raw-preserving candidates, nested diffs and corrected renderability checks. | Closed policy decisions and corrected exporters. May be developed independently of CAS, never enabled around it. |
| R8 Preview | Coherent capture, provider dispatch, immutable proposal/replay and ready recheck for each mode. | R6 and R7 complete; release gates remain unchanged. |
| R9 Apply/Reject | Atomic selected-artifact commit, unchanged canonical snapshot, lineage, receipt replay and terminal races. | R8; reuse shared lifecycle, no separate framework or charges. |
| R10 Mixed history/handoff | Recorded schema events, mixed readers, exact fixtures and frontend handoff. | R9 event publication; independently reviewed history/legacy regression tests before any enablement. |

Each stage has pure/offline acceptance tests. Native engine execution and actual
PostgreSQL transaction/concurrency checks require separate isolated-target
authorization. A mocked test cannot close a native-verification item. Policy
agreement can precede implementation/tests; lack of a test result alone is not a
reason to call a fully agreed policy undecided. No schema Preview/Apply enablement
may precede CAS, receipts/history, required verification and separate approval.

Each implementation stage requires a later instruction. Nothing here deploys,
activates or authorizes application/database writes. All required views and
explicit user deployment authorization remain prerequisites for release.

## 11. Decision closure and freeze status

**FROZEN FOR IMPLEMENTATION CONTRACT.** The final frontend ACK accepts five
policies and accepts B-KEY with the exact Section 3 replacement claim. Backend
accepts that modification here and in Section 12.B. There is no remaining
material policy/interface disagreement or pending acknowledgment request.

| ID | Final bilateral decision | Remaining implementation/verification gate |
| --- | --- | --- |
| B-NAME | ACCEPTED — unchanged Section 12.A profile, naming/collision/filename predicates and bounded symbol allocation. | Implement and supply matching pinned conformance fixtures; native differential/import tests. |
| B-KEY | ACCEPTED WITH MODIFICATION — backend accepts the frontend's limited MySQL declared-index claim verbatim; arithmetic/composite support unchanged. | MySQL boundary/support-index tests; separate PostgreSQL indexed-value/tuple and SQLite record/index tests. |
| B-ENUM | ACCEPTED — unchanged Section 12.C byte membership, scalar lengths and separate index/collation rules. | Implement serializers/validators; native stored-value and PK/FK/CHECK enforcement tests. |
| B-MONGO | ACCEPTED — unchanged conditional mapping, optional ObjectId effective identity, raw flags and safe script transport. | Coordinated serializer/display/validator implementation; actual mongosh validator tests. |
| B-MONGONAME | ACCEPTED — unchanged MongoDB 8.0 unsharded namespace and collection/field predicates. | Implement name/BSON checks; native namespace and validator tests. |
| B-API | ACCEPTED — unchanged Section 12.E 422 envelope/reasons/messages, error isolation and renderer-only markers. | Backend error mapping and scoped frontend adapter/state changes with matching transport fixtures. |

No new material policy contradiction was established by source review. Native
execution has not been performed: profile/comparator correctness, byte-boundary
imports, CHECK/FK enforcement and Mongo script validation remain required tests,
not claimed results. Environments outside the explicit profiles are not certified.
If future evidence contradicts a predicate, stop that stage and amend the exact
rule rather than silently broadening acceptance or omitting a constraint.

This is a policy/interface freeze, not proof of code completion, successful DDL,
native value capacity, database locking or current target configuration. All
R1–R10 work and offline/native verification requirements remain. Matching naming
conformance and complete transport/render fixtures precede frontend implementation.
Separate stage authorization is required; R6 CAS for both schema generators must
precede enabling schema Preview/Apply. No tests/databases/providers/services ran
in this closure. All-view completion/verification and explicit deployment
authorization remain required; this freeze changes no release gate.

Creation record: only this file was created in the exporter-first proposal pass.
The subsequent corrective audit updates this file and creates
`DB_SCHEMA_RECONCILIATION_DECISION_AUDIT.md`. Existing application work remains
preserved. Neither pass implements fixes or runs tests/databases/providers.

## 12. Frozen policy details — implementation and verification pending

The final frontend ACK and backend B-KEY acceptance in Section 11 make these
policies authoritative. Earlier tentative recommendations are superseded only
as recorded; the five accepted policy predicates remain unchanged. The decision
audit retains historical snapshots and the final bilateral closure record.

### A. Names and allocation (N1–N3)

**Accepted profile, not observed database configuration:** PostgreSQL 17,
standard NAMEDATALEN=64, UTF8, C collation and an empty user schema; MySQL 8.4 LTS,
Linux case-sensitive filesystem, lower_case_table_names=0, InnoDB, DYNAMIC,
16-KiB pages, utf8mb4/utf8mb4_0900_bin, sql_mode including STRICT_ALL_TABLES and
NO_ENGINE_SUBSTITUTION, FK and CHECK enforcement
enabled, sql_generate_invisible_primary_key=OFF, innodb_file_per_table=ON and a
filesystem with NAME_MAX=255; SQLite 3.37+ standard
build, UTF-8, BINARY text collation and foreign_keys=ON. MySQL export correction
must emit ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARACTER SET utf8mb4 COLLATE
utf8mb4_0900_bin on each table, rather than assume the engine/charset defaults.
No export sets global database configuration. The caller selects a compatible
empty target; these assumptions are not new Preview context fields.
Import files/client connections use UTF-8 (PostgreSQL client_encoding=UTF8,
MySQL character_set_client/connection=utf8mb4); no implicit Latin-1 transcoding
is certified. Raw quoted-name spelling must survive transport as well as parsing.

MySQL lctn=1 lowercases stored table names; lctn=2 is platform/filesystem dependent
and InnoDB has additional lowercasing behavior. Neither is certified by this
initial exact-spelling profile. Windows/default macOS targets are not implicitly
supported by the Linux result. Do not change their settings in Mappr or silently
lowercase data. A separately verified profile can be added later; native column
names remain case-insensitive even under lctn=0. See
[MySQL case/platform behavior](https://dev.mysql.com/doc/refman/8.4/en/identifier-case-sensitivity.html).

N1 predicate for both table and column names:

- Nonempty string; well-formed Unicode; every scalar in U+0001..U+FFFF excluding
  surrogate code points; UTF-8 length at most 63 bytes.
- Last scalar is not U+0009..U+000D or U+0020 (the pinned MySQL ASCII whitespace
  check). Do not trim. Supplementary characters are valid enum values but cannot
  be SQL identifiers in this common MySQL profile.
- Table name must not begin with sqlite_ under ASCII folding. No keyword ban:
  quote every occurrence and double the dialect delimiter as in Section 3.
- Other BMP punctuation, interior spaces, accents, reserved SQL words, quotes and
  backticks are not rejected to compensate for escaping. Table names are single
  identifiers, not schema-qualified input. References resolve exact stored names.
  Never split a name containing a period into qualifiers.

MySQL's documented filename mapping handles punctuation and Windows device names
such as CON/NUL; do not invent a basename blacklist for the chosen Linux profile.
Also validate the **encoded table basename**, not just its SQL spelling: ASCII
letters/digits/underscore cost one byte, characters assigned a three-byte sequence
by the documented mapping table cost three, all other accepted BMP scalars cost
five (`@hhhh`). Add three for native device-name suffixing when the entire encoded
basename ASCII-case-matches CON/PRN/AUX/NUL/COM1..COM9/LPT1..LPT9. Require encoded
length+4 (the .ibd suffix)≤255; do not shorten it. Thus 63 question marks pass the
SQL byte cap but fail their 315-byte basename, whereas an ordinary quoted question
mark is supported. Column names have no table-file cost. This is a genuine target
filesystem capacity test, not an ASCII editing grammar. Full data-directory +
database + file path must fit MySQL's standard 512-byte buffer; a compatible short
target path is a consumer profile prerequisite, not knowable from a saved schema.
This closes the earlier unspecified 'native basename exclusions' predicate.
For the three-byte membership test use the pinned mysql-8.4.0 my_wc_mb_filename
lookup arrays (uni_0C00_05FF, uni_1E00_1FFF, uni_2160_217F, uni_24B0_24EF,
uni_FF20_FF5F) with a nonzero entry; checking a broad range alone would misclassify
unassigned slots. These are reference data for the future pure implementation,
not a license to replace names or discover behavior through a live database.
See [MySQL identifiers](https://dev.mysql.com/doc/refman/8.4/en/identifiers.html),
[filename encoding](https://dev.mysql.com/doc/refman/8.4/en/identifier-mapping.html)
and [8.4.0 name checks](https://raw.githubusercontent.com/mysql/mysql-server/mysql-8.4.0/sql/table.cc).

N2 is a fully specified **Mappr collision policy**, not a claim that every engine
folds quoted identifiers identically. For each accepted BMP scalar c, define L(c)
using MySQL tag mysql-8.4.0's my_unicase_default / my_unicase_pages_default:
use that page entry's **tolower** value; if the page is null, retain c. Map each
scalar once, compare the resulting integer sequences exactly, and reject equal
sequences among all tables or among columns of one table. Also reject equal
ASCII-folded sequences in those scopes (SQLite's identifier equivalence).
No normalization, accent removal, multicharacter expansion, locale or runtime-JS
Unicode table is involved. Never use the general_ci **sort** weights as this key.
The same policy applies to table names for predictable case-collision rejection,
although Linux MySQL/quoted PostgreSQL can distinguish more names.

This matches the pinned MySQL my_strcasecmp_utf8mb3 lower-map mechanism for
columns. The exact reference data and algorithm are public in
[ctype-utf8.cc](https://raw.githubusercontent.com/mysql/mysql-server/mysql-8.4.0/strings/ctype-utf8.cc);
system_charset_info initialization is in
[mysqld.cc](https://raw.githubusercontent.com/mysql/mysql-server/mysql-8.4.0/sql/mysqld.cc).
Future implementation must pin and test equivalent mapping data with provenance;
no new general-purpose collation dependency or online database lookup is needed.
Expected vectors: É/é and K/Kelvin-sign collide; e/é, ß/ss and precomposed/decomposed
accent spellings remain distinct. Exact raw strings, not folded names, are stored
and used for reference resolution. These are source-derived expectations, not
native test results. Generated ASCII symbols use this same collision registry.

N3 accepted allocation is implementable independently of broader eligibility:

1. PK identity tuple: `["pk",tableName,orderedPkColumnNames]`; FK:
   `["fk",tableName,columnName,targetTable,targetColumn]`; enum CHECK:
   `["ck_enum",tableName,columnName,orderedEnumValues]`. Encode exact tuples with
   JSON.stringify, hash their UTF-8 text with SHA-256; never concatenate dotted
   or underscore-separated names. Sort tuple JSON strings deterministically
   (code-unit ordering, no locale collation) before allocating names.
2. Base names are mappr_pk_/mappr_fk_/mappr_ck_ + first 24 lowercase hex digest
   characters (33 ASCII bytes). PostgreSQL and SQLite get explicit PK symbols;
   MySQL emits PRIMARY KEY and expects native name PRIMARY. Do not assert a
   custom MySQL PK name survives. See [MySQL CREATE TABLE](https://dev.mysql.com/doc/refman/8.4/en/create-table.html).
3. Reserve table names and allocated symbols. First try the base; on collision
   append `_` plus increasing lowercase base-36 integers starting at 1. Never
   shorten the base or a user name. Stop/fail if the candidate would exceed 63
   bytes. Native-equivalent table-name comparison depends on N2; the ASCII symbol
   registry itself uses ASCII folding. Same tuple yields the same allocation
   for the same export set, regardless of container traversal order.
4. MySQL PRIMARY is scoped per table. For required child FK indexes not covered
   by a leading PK column, explicitly allocate mappr_ix_ symbols by
   `["ix_fk",tableName,columnName]` and emit supporting INDEX declarations, so
   long column names cannot cause unsafe implicit index-name suffixes. This is
   implementation support for an existing FK, not a new editable index model.
   PostgreSQL PK backing-index name collisions are included in the registry.
5. Hash collisions are tested by injection and resolved; do not rely on odds.
   Exhaustion yields constraint_name_exhausted before returning any text.
   SQLite internal autoindex names are engine-owned and are not promised to
   share Mappr's 33-byte symbol length. Occupied external namespaces are not
   handled by a CREATE-only export.

### B. Constraint semantics (C1–C3)

The SCC correction in Section 4 is recommended, not implemented. Valid self-FK
means distinct columns within the same table (parent_id→id). A direct id→id FK
is not accepted by the shared MySQL profile. Native support for the former and
exclusion of the latter are described in
[MySQL FK rules](https://dev.mysql.com/doc/refman/8.4/en/create-table-foreign-keys.html).

Before export, let P = tables with at least one PK flag, K = total flagged key
columns, F = total non-null scalar references, E = enum columns with valid
domains. Successful output must declare P PKs containing exactly K modeled key
members, F FKs and E CHECKs, each mapped to its exact source/target/domain.
PostgreSQL/MySQL inline+ALTER totals count together. SQLite keeps F inline.
Supporting indexes do not count as additional modeled constraints. Native
introspection later verifies equivalent definitions, not exact SQL spelling.

Keep agreed editing invariants: minimum one PK per emitted table, nonnullable PK
members, composite source PKs allowed, scalar references to a unique sole-PK
target, exact logical type match, and no invented alternate uniqueness. For enum
FKs, require equal sets of exact label bytes; original array order still
remains meaningful for diffs but is not FK compatibility. This equality predicate
is accepted by final frontend ACK Section 4.

**B-KEY final backend decision: ACCEPT the frontend modification.** The exact
replacement claim from `FRONTEND_DB_SCHEMA_FINAL_POLICY_ACK.md` Section 3 is:

> B-KEY validates the selected MySQL profile's declared index capacity and the shared model's key/reference rules. It does not certify PostgreSQL B-tree tuple capacity, SQLite record capacity, or indexability of every value allowed by the declared types. Faithful schema rendering preserves all modeled constraints; successful preflight is not a guarantee that an empty CREATE, import of arbitrary data or all future inserts succeed on every engine. Native engine/value limits still apply. No prefix indexing, value truncation, hidden constraint removal or type conversion is introduced.

This clarification is compatible with the existing MySQL-only calculation and
does not change its arithmetic, types, ordering, composite support or eligibility
predicate. It adds no universal PostgreSQL byte cap. PostgreSQL indexed-value/
tuple/layout/compression and SQLite runtime record/index capacities are separate
native concerns. Do not show a universal key-capacity guarantee or classify a
hypothetical future value failure as observed key_limit_exceeded/unexportability.
Known deterministic unsupported declarations still fail the agreed vocabulary.

The following accepted calculation is specific to the Section 12.A MySQL profile.
Use **declared maximum encoded bytes**, never current row values, enum label
maximums, compressed bytes or collation sort-weight sizes:

| Logical type | Actual MySQL rendering | Key-byte charge per declared part |
| --- | --- | ---: |
| uuid | char(36), utf8mb4 | 144 |
| string | varchar(255), utf8mb4 | 1020 |
| enum | varchar(255), utf8mb4 plus CHECK, not native ENUM | 1020 |
| integer | int, signed | 4 |
| bigint | bigint, signed | 8 |
| decimal | decimal(12,2) | 6 |
| boolean | boolean / tinyint(1) | 1 |
| datetime | datetime(0), new-format temporal storage | 5 |
| date | date | 3 |
| text / json | text / json | Unsupported as full modeled PK/FK-index parts; no prefix/expression representation. |

Decimal charge is 4 bytes for the first nine integer digits +1 for the tenth
integer digit +1 for two fractional digits. String charges are 4×declared scalar
capacity; uuid is not assumed ASCII because its current rendering is char(36),
not a checked/binary UUID. VARCHAR length prefixes, null markers and record/page
overhead are **not** part of the server's declared key-length limit. They are
not permission to ignore native row/record limits elsewhere.

Algorithm, in canonical artifact column order:

1. P is the ordered list of primaryKey columns. Editing requires 1≤|P|≤16,
   every member nullable=false, every member a supported type, and
   sum(charge(P))≤3072. Equality at 3072 is allowed. Composite keys are not
   restricted to one part and are not truncated. Legacy export without a modeled
   PK is not rejected solely by the editing minimum; it must not invent one.
2. For each non-null scalar reference, resolve the exact table/column and sole-PK
   target; check logical type and enum-domain compatibility separately. If its
   source column is P[0], the PK already supports that scalar FK. Otherwise emit
   one explicitly named full-column secondary index for that source column.
   Reuse an identical declared supporting index; do not create a prefix or
   composite FK. Each required index has one declared part and charge(source)≤3072.
3. Check every declared secondary index with the same ≤16 parts / ≤3072 bytes
   algorithm; in today's model those are the one-part supporting indexes above.
   Count distinct required secondary indexes and reject more than 64 per table
   with key_limit_exceeded. PK is not counted as a secondary index. A text/json
   reference fails unsupported_key_type or invalid_reference as appropriate,
   rather than generating an unusable index.
4. InnoDB physically carries PK data in secondary records. Do **not** add the PK
   a second time to this SQL declared-key test: optimizer index extensions stop
   adding usable PK parts at their limits; that is not a DDL requirement that
   sum(secondary+PK)≤3072 or their combined parts≤16. Physical record/row capacity
   is a distinct native acceptance concern. No fixed prefix or hidden truncation
   is introduced to pass either check.

Representative arithmetic: three string parts use 3060 bytes; adding bigint and
integer yields exactly 3072, while adding bigint and datetime yields 3073 and
fails. Four string parts use 4080 and fail. Sixteen integer parts fit (64 bytes);
seventeen fail the part count. Two uuid parts pass the MySQL declared-byte test
at 288 bytes for a composite source PK;
their independent FKs to sole-PK parents remain representable.

Source basis: current TYPE_MAP in `src/services/relationalRender.ts`,
[InnoDB key limits](https://dev.mysql.com/doc/refman/8.4/en/innodb-limits.html),
[MySQL storage sizes](https://dev.mysql.com/doc/refman/8.4/en/storage-requirements.html),
[Create_field::key_length](https://raw.githubusercontent.com/mysql/mysql-server/mysql-8.4.0/sql/create_field.cc)
and [index-extension stopping rules](https://raw.githubusercontent.com/mysql/mysql-server/mysql-8.4.0/sql/table.cc).
These static rules close the policy algorithm; boundary/import/physical-record
tests remain future work. Smaller pages, different row formats/charsets/custom
build limits are not covered. This key predicate is not a universal proof of
every engine's row-size, total-column or command-size capacity.

Composite foreign keys, alternate unique constraints, referential actions and
custom index expressions remain absent from the declared model. No renderer
change may infer grouped FKs from separate references or silently add uniqueness.

### C. Enum fidelity (U1–U3)

Accepted B-ENUM policy: enum membership is equality of complete UTF-8 byte
sequences, not inherited database collation. The final frontend ACK Section 4
accepts this rule; implementation and executable verification remain pending.

Domain predicate: nonempty array of distinct exact strings; each label is
well-formed Unicode, contains no NUL and has 0–255 Unicode scalar values for SQL.
Empty-string labels are allowed; the array itself is not empty. No trim, case
fold, accent fold, NFC/NFKC, label reordering or UTF-16-length substitution.
Non-enum requires enumValues:null. Newlines/tabs/backslashes/apostrophes and
supplementary characters in **values** are preserved, not banned to hide quoting.
Do not import MySQL identifier BMP limits into enum values. Mongo values do not
inherit the SQL varchar(255) restriction.

Recommended exact CHECK operands, for label bytes represented as lowercase hex H:

| Exporter | Column byte expression | Each literal byte operand |
| --- | --- | --- |
| PostgreSQL UTF8 | `pg_catalog.convert_to(quoted_column,'UTF8')` | `pg_catalog.decode('H','hex')` |
| MySQL utf8mb4 | `CAST(quoted_column AS BINARY)` | `X'H'` |
| SQLite UTF-8 | `CAST(quoted_column AS BLOB)` | `X'H'` |

Emit `CHECK (column_byte_expression IN (operand1,...))`, with a named constraint.
The column remains varchar(255)/text. Hex represents checked UTF-8 bytes, not a
numeric literal. MySQL enum columns explicitly use CHARACTER SET utf8mb4 and
COLLATE utf8mb4_0900_bin so enum keys/targets also avoid inherited case/pad rules;
this is a local definition, not a database-wide setting or stored JSON mutation.
SQLite must use the declared UTF-8 profile; a UTF-16 target is not silently
certified by this expression. Nullable-column NULL retains normal SQL CHECK
UNKNOWN behavior; nullable=false is enforced separately.

CHECK membership is separate from uniqueness/FK comparison. For enum key columns,
the recommended PostgreSQL C / MySQL utf8mb4_0900_bin / SQLite BINARY profile
retains case/accent/trailing-space distinctions; the MySQL column charset and
collation must match on both sides of an FK. No promise is made about arbitrary
inherited ICU/nondeterministic/PAD SPACE collations. Enum FK domains compare as
sets of exact label bytes, not array order; arrays themselves retain order in
stored payloads/diffs. Index charge remains varchar(255)'s full 1020-byte MySQL
capacity even when the enum has one short label. SQL data coercion and strict-mode
length errors precede CHECK evaluation; this is not raw-input validation before
engine coercion. Native tests must inspect stored bytes and PK/FK behavior as
well as CHECK acceptance. Policy acceptance does not establish native test success.

This predicts distinct labels A/a, e/é, é/e+combining-accent and x/x-space with
no changes to the saved strings. Literal fidelity, CHECK equality and PK/FK key
capacity are separate tests. Recommended mechanisms are vendor-documented:
[PostgreSQL binary functions](https://www.postgresql.org/docs/17/functions-binarystring.html),
[MySQL byte casts](https://dev.mysql.com/doc/refman/8.4/en/cast-functions.html),
[MySQL no-pad binary collation](https://dev.mysql.com/doc/refman/8.4/en/charset-binary-collations.html),
[SQLite casts/encoding](https://sqlite.org/lang_expr.html).
No expression here has been executed in this audit.

### D. MongoDB (M1–M3)

**B-MONGONAME accepted profile:** MongoDB 8.0 / FCV 8.0, standard unsharded
collections, simple/default binary collation, mongosh 2.3+ supporting JSON.parse;
no time-series/capped/encrypted/sharded collection options are introduced. The
operator selects an empty ordinary user database before running the exported
create-only script. The script does not connect to or choose a database for them.
Selected database name is well-formed Unicode, 1–63 UTF-8 bytes, and contains none
of NUL, slash, backslash, period, U+0020, double quote, dollar, star, less-than,
greater-than, colon, vertical bar or question mark. admin/config/local are outside
this user-schema export profile. These are explicit consumer assumptions, not
new request fields or evidence about a current Mongo installation.
The database-name character set is the portable Windows/Linux intersection;
it is a selected-target assumption, not a claim that Linux alone forbids every
listed character. It does not narrow the collection/field grammar to ASCII.

Collection predicate: well-formed Unicode, nonempty, UTF-8 length≤191 bytes; no
NUL or dollar anywhere; neither starts with `system.` nor contains `.system.`
(exact case-sensitive strings). Other periods, spaces, numeric starts and Unicode
are not banned; createCollection receives a quoted string, not dot notation.
Names are unique by exact string equality, without SQL/case/normalization rules.
The 191-byte bound is 255−63−1, reserving the entire permitted database-name
budget and namespace separator without a new context parameter. It is a Mappr
unsharded-profile budget, not a Mongo field-name limit. Sharded namespaces have a
different limit and are not certified by this profile. See
[MongoDB 8.0 naming/namespace limits](https://www.mongodb.com/docs/v8.0/reference/limits/).

Field predicate for this **$jsonSchema exporter**: nonempty, well-formed Unicode,
no NUL, no period anywhere, and no leading dollar. Compare raw names exactly;
duplicate raw or effective output keys fail. An interior dollar such as `cost$usd`
is not dollar-prefixed and is allowed. Spaces, punctuation, supplementary Unicode
and safe literal names such as `__proto__` are allowed. No SQL grammar/63-byte cap
or invented standalone 255-byte field limit applies. Native BSON document/command
size limits still apply to the complete serialized validator; long names/large
enum domains are not exempt from them.

The dot/dollar-prefix exclusion is a documented **validator capability limit**,
not a storage claim or escape workaround: MongoDB supports storing such keys but
does not support validating them with $jsonSchema. Do not quietly omit their
properties, interpret a literal dot as a nested schema, or add an unrelated
$expr validator. Existing readable artifacts keep their names; faithful export
and initial editing fail invalid_identifier for that field. See
[MongoDB 8.0 dot/dollar restrictions](https://www.mongodb.com/docs/v8.0/core/dot-dollar-considerations/).

**B-MONGO accepted mapping:** explicit _id is effective identity and raw id
is ordinary when both exist; id alone retains the legacy _id alias; _id alone
stays literal; neither inserts any field. Final frontend ACK Section 5 accepts
this rule, superseding the earlier both-name rejection. All raw field identities,
types, enum values, relation
metadata and required flags remain unchanged in saved payloads and deltas.

Initial editing permits no explicit identity or one effective scalar objectId
identity; required may be true or false. Ordinary id in the both-name case may
use any supported nonidentity field type. No conversion, required=true injection
or missing-field synthesis occurs. Custom effective identity types are deferred
for editing, not labeled globally invalid MongoDB or banned from representable
legacy exports. A reference requires one emitted target collection with compatible
implicit/effective ObjectId identity; an embed needs a unique canonical entity
but need not have an emitted collection. Reference arrays describe objectId items;
neither references nor embeds enforce live target existence/complete nested shapes.

Safe own-property construction is required **at both serialization boundaries**:
backend dictionaries and the generated mongosh script. Current renderer embeds
JSON as a JavaScript object literal. Even after fixing `{}` assignment, a literal
`"__proto__": {...}` can set a prototype when that script is evaluated. Recommend
safe JSON transport: build with own properties, serialize validator to JSON text,
then emit `validator: JSON.parse(<JSON-string-literal-of-that-text>)`. Use ordinary
JSON, not Extended JSON/revivers/eval; escape U+2028/U+2029 in the outer JS string
for portable source text. This preserves literal own properties without allowing
schema data to become executable source. No script is evaluated in this task.
The distinction is specified by
[ECMAScript object initializer](https://tc39.es/ecma262/multipage/ecmascript-language-expressions.html#sec-object-initializer)
and [JSON.parse](https://tc39.es/ecma262/multipage/structured-data.html#sec-json.parse).

Frontend must use the same pure mapping across schema labels, receipts/diffs,
identity eligibility, collision checks and required-list review: label raw id
as `id (exports as _id)` only in the id-only case; with both present show `_id
(identity)` and `id (ordinary field)`. Never relabel an ordinary id as identity,
rename raw operation keys or discard either definition. Validate raw extensions
before deriving the display; inspect literal own properties safely. Keep required
flags exactly as declared, including optional identity; Mongo-generated identity
is not a backend-inserted schema field. Frontend source/behavior remains unverified
here; the handoff, not actual code access, establishes integration work.
When _id is omitted from properties, the current exporter does not constrain all
client-supplied identity values to ObjectId or set additionalProperties:false.
Implicit ObjectId describes normal default generation, not enforced identity
typing for every possible insert. No stronger runtime guarantee is introduced.

These rules are bilaterally closed naming/mapping policies; native
createCollection, BSON transport, Unicode/name-boundary and actual validation
tests remain pending. A test must inspect the executed script's received validator,
not only parse its serialized JSON and assume the script preserves it.

### E. Export error and version contract (X1–X2)

The bilaterally accepted, not yet implemented HTTP-422 body is:

```json
{
  "error": "artifact_not_exportable",
  "message": "The saved schema cannot be exported faithfully.",
  "reason": "invalid_reference",
  "details": {
    "artifactType": "relational_schema",
    "dialect": "postgres",
    "issues": [
      {"code":"invalid_reference","path":["tables",0,"columns",1,"references","column"]}
    ]
  }
}
```

artifactType is relational_schema/document_schema; dialect is postgres/mysql/
sqlite for relational and null for document. issues is nonempty; paths contain
only fixed declared field names and nonnegative array positions, no raw values,
prompts, SQL driver text or source snapshots. Issue code and top-level reason use:

`invalid_schema`, `invalid_identifier`, `duplicate_identifier`,
`invalid_reference`, `unsupported_composite_reference`, `unsupported_key_type`,
`key_limit_exceeded`, `invalid_enum`, `unrepresentable_literal`,
`constraint_name_exhausted`.

reason equals the first issue code. Deterministic preflight phase order is shape,
names, keys, references, enums, allocation/serialization, traversing original
container/field order within each phase. Syntax/type/missing-key failures use
invalid_schema; native name/length failures invalid_identifier; collisions
duplicate_identifier; target/type/domain failures invalid_reference; scalar-to-
composite target failures unsupported_composite_reference. Known native key
capacity violations use key_limit_exceeded; unsafe scalar encoding uses
unrepresentable_literal; missing/empty/duplicate column enum domains use
invalid_enum; unequal otherwise-valid FK enum domains use invalid_reference.
Unexpected renderer exceptions remain sanitized 500 internal_error,
not 422. An unsettled profile must not be enabled and mislabeled as a bad artifact.

This is **B-API: additive wire vocabulary accepted by final frontend ACK Section 7**. It is
not the changes-route envelope: no invented retry/requestId/contractVersion.
Retain JSON content type, no-store and Cookie variation. Emit no partial text,
download success or invented Retry-After. Existing invalid-query/dialect, missing,
access, stale and safety errors retain their checks/statuses before rendering.

Do not impose editing-only minimum-PK/ObjectId/canonical-binding policies on
legacy exports. Saved/current/inspection GETs and POST generation envelopes are
unchanged. A legacy export that previously emitted invalid/lossy output may now
fail precisely, but cycles, quoting or __proto__ must be fixed rather than banned.
No successful regeneration or repair is implied by 422.

The frontend handoff establishes non-2xx/JSON export failure rejection, not support
for the proposed reason/details shape. Recommended exact consumer behavior:

1. Check HTTP success before creating a Blob/object URL, download, clipboard
   success, cache entry or render-fingerprint promotion. Non-2xx can never become
   downloadable SQL/mongosh text, even if the body resembles a script.
2. For JSON 422 with error=artifact_not_exportable and a recognized reason, show
   the stable fixed message above and, optionally, a locally controlled reason
   label. Validate details before positional highlighting. Never display raw
   driver/provider diagnostics or blindly interpolate arbitrary response text.
3. Unknown reason, malformed/missing details or invalid JSON use the same fixed
   message for HTTP 422; other unrecognized/network failures use
   `Export failed. Please try again.` Existing recognized auth/stale/S5 handlers
   keep their own behavior. Do not reinterpret a 500 as a known validation reason.
4. Retain the readable/inspection record and any prior reviewed proposal. Do not
   promote it to current/exportable status, apply repairs, regenerate through AI
   or consume a quota unit as an error fallback. Keep error state separate from
   successful artifact/cache state. No new Retry-After requirement is invented.

Require fixtures for every code, unknown code, malformed details, non-JSON errors,
unexpected success content-type, network failure and current/stale safeguards.
Success still requires the established content/header checks; non-2xx handling
does not weaken those. Frontend policy acceptance is complete; consumer
compatibility remains dependent on its scoped implementation and fixtures.

The final frontend ACK reports requestText's existing non-2xx rejection but also
direct server-message use and generic failed-download status handling. Those
source findings are frontend-attributed; no frontend source is accessed here.
Implement the accepted scoped adapter/state changes: a renderer422 alone cannot
invalidate saved provenance or permanently obsolete a generation-bound proposal.
Retain authority only while independently valid; genuine access/scope loss or
staleness still applies. Do not attach positional issues to a newer/different
artifact without matching evidence. Optional highlighting can be deferred.

Recommended renderer markers: `relational-schema-render:v2` and
`document-schema-render:v2` in the existing renderFingerprint input. Increment the
affected marker for later semantic output revisions; leave unaffected renderers
on their existing marker. Keep generatorVersion, dependency policy, payload/input
hashes, generation UUID and freshness unchanged for a serialization-only release.
No regeneration, migration or metadata rewrite follows from this marker change.
No new public JSON field/header is needed; the existing render fingerprint changes.
