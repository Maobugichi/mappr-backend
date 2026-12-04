# DB Schema reconciliation decision audit

2026-11-16. **FROZEN FOR IMPLEMENTATION CONTRACT.** Current bilateral decision is
in Section 9 and the authoritative contract Sections 11–12. Backend accepts the
frontend's exact B-KEY Section 3 replacement claim; the five other policies remain
accepted unchanged. No acknowledgment request remains outstanding.

Sections 1–4 and 8 retain historical audit/pre-response snapshots, including
their then-current BLOCKED/READY/pending labels. They do not override Section 9
or claim an interrupted unsaved freeze was recovered. Sections 5–6 retain future
verification/stage requirements. This policy/interface freeze proves neither
implementation nor native tests and authorizes no application/database activity.

## 1. Interruption recovery: what the evidence establishes

All four documents were read completely: the frontend handoff, backend review,
frontend acknowledgment and saved reconciled-direction proposal. Current source,
schemas, generation/rendering and S4K/S5 components were inspected. Branch is
`main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`; the index was empty.
Applicable workspace/ancestor instruction paths were inspected; no applicable
AGENTS.md was found. Frontend source was not inspected or assumed accessible.

Available session evidence establishes this sequence:

1. The backend review and frontend acknowledgment agreed architecture and several
   identity/metadata rules. Exact SQL limits, key/enum details and final Mongo
   identity policy still needed reconciliation; the acknowledgment says so.
2. The original final-reconciliation investigation was interrupted by the user's
   exporter-first direction before a completed freeze was saved. A subsequent
   `Test-Path MAPPR_DB_SCHEMA_RECONCILED_CONTRACT.md` returned false before creation
   of the saved exporter-first proposal. No recoverable unsaved frozen draft is
   established by that evidence.
3. The saved proposal explicitly said BLOCKED. Later read-only continuation
   output does not establish application implementation or frontend acceptance
   of its new proposals. File existence is not proof of completed reconciliation.
4. This corrective audit makes the recommendations, outstanding decisions and
   stage boundaries explicit. It does not reconstruct an imaginary final draft.

Existing S4I/S4J/S4K modifications and untracked files remain work to preserve,
not changes attributable to this audit. No historical test result is rerun or
represented as verification of the proposed exporters.

## 2. Original versus revised direction — historical audit snapshot

| Contract area | Classification | Result of corrective audit |
| --- | --- | --- |
| Separate schema artifacts, identifiers, null target, one mode per proposal | Previously agreed and still valid | `relational_schema` / `document_schema`; `selectedTarget:null`; do not overload canonical `database`. |
| Opaque relational keys, canonical-only additions, canonical-bound document keys | Previously agreed and still valid | Existing join keys remain immutable/unique. String equality alone never establishes canonical association. No new synthetic-key facility. |
| Shared lifecycle, unchanged canonical data, R→R+1 artifact publication | Previously agreed and still valid | Reuse Preview/Apply/Reject, authorization, quotas, durable replay, revision locking and release gates. Schema implementation remains future work. |
| Whole-container operations, complete nested deltas, raw extension preservation | Previously agreed and still valid | Preserve extras by acknowledged identity; relationship retargeting replaces its tuple; regeneration remains replacement. |
| Mixed immutable API/schema/canonical history | Previously agreed and still valid | Record events, ascending revision, interval `(from,to]`; no invented net artifact snapshot across regeneration. |
| ASCII SQL grammar and 48-byte table workaround | Superseded by exporter-first direction | Correct escaping and bounded generated names first. Broader eligibility still needs a real native profile and collision predicate. The old numbers were not a final bilateral freeze. |
| Multitable-cycle rejection to accommodate omission | Superseded by exporter-first direction | Keep every supported FK declaration. Same-column self-FK exclusion is a genuine MySQL restriction, not the old cycle workaround. |
| Backslash/control bans solely to hide SQL quoting defects | Superseded by exporter-first direction | Encode faithfully; real exclusions such as PostgreSQL text NUL remain. Literal encoding does not itself settle equality semantics. |
| `__proto__` ban solely to hide object assignment | Superseded by exporter-first direction | Safe own-property construction; retain genuine Mongo naming limits. This does not decide identity aliasing. |
| Composite source PKs and sole-PK scalar targets | Previously agreed and still valid, with profile details unresolved | Preserve representable keys; do not invent grouped FKs or alternate uniqueness. Exact key capacity remains B-KEY. |
| Minimum PK/nonnullable PK editing rule | Previously agreed and still valid | Editing eligibility, not a blanket exporter or legacy-read requirement. |
| SQL hash-based symbol allocator, byte-exact enum CHECKs, renderer markers | New proposals requiring acknowledgment | Specify exact algorithms, output effects and tests; not already implemented or approved. |
| Conditional Mongo `id`/`_id` mapping | New proposal requiring explicit frontend acknowledgment | The actual acknowledgment rejects both fields together. Exporter-first priority did not select the proposed conditional mapping. |
| Optional scalar ObjectId effective identity | Pending final product confirmation | Keep the initial editing subset; do not silently widen it to custom identities or force required flags. Legacy representable custom identities remain readable/exportable. |
| Typed export HTTP 422 body/reasons | New proposal requiring frontend acknowledgment | Existing generic failures do not establish the proposed vocabulary or consumer behavior. |
| Unicode collision profile, key budget, Mongo namespace profile | Still unresolved | Named blockers below; no claim that broad quoted-name acceptance is already safe. |

## 3. Original corrective-audit decision register — historical snapshot

Status vocabulary: **source-supported** describes current code/model or a cited
native rule; **proposed** is a recommended decision; **BLOCKED** identifies an
exact unfinished policy; **verification pending** never means tests passed.
Recommendations below are final backend recommendations for review, not a freeze.

| Issue | Final recommended policy | Evidence | Backend status | Frontend acknowledgment required? | Implementation dependency |
| --- | --- | --- | --- | --- | --- |
| Architecture/identities | Preserve all Section 1 boundaries and agreed opaque/canonical key rules. | Handoff §§10–11; acknowledgment §§2–7; `src/schema/relationalSchema.ts`, `src/schema/documentSchema.ts`; `src/services/changes/engine.ts`. | Architecture agreed; schema editing unimplemented. | No reopening; new fixtures still needed. | R7–R10 reuse S4K. |
| N1 quoting and limits | Escape dialect delimiters; exact spelling; recommend a 63-UTF-8-byte shared ceiling with explicit MySQL/SQLite exclusions. No user-name truncation. | `src/services/relationalRender.ts:58`; contract §12.A and vendor links. | Proposed profile, source-supported missing escaping. | Yes: broader eligibility replaces ASCII/48 workaround. | R1; B-NAME before broad eligibility. |
| N2 case/native exclusions | Exact target resolution; case-insensitive collision protection in table/column scopes. ASCII folding is defined; non-ASCII comparator/native basename exclusions must be specified against the selected profile. | Current source has no complete name validator; MySQL platform/case rules linked below. | **B-NAME BLOCKED:** exact Unicode equivalence predicate, native basename exclusion set and execution-profile acceptance. JS lowercasing is not proof. | Yes, precise predicate/profile. | R1 comparator tests; no enabling an unspecified broad-name subset. |
| N3 symbols | JSON identity tuples → SHA-256 → 24 lowercase hex digits; `mappr_pk_`/`mappr_fk_`/`mappr_ck_`; sorted allocation, collision suffixes, no truncation. Explicit required MySQL supporting-index names. MySQL PK remains `PRIMARY`. | Current renderer leaves symbols native-generated; contract §12.A exact tuple/suffix algorithm; MySQL CREATE TABLE documentation. | Proposed deterministic correction; no native execution evidence. | Acknowledge changed SQL symbols/output, not new wire keys. | R1; test digest collisions and table/PK-index namespaces. |
| C1 cycles/counting | SCC-aware deferred cyclic FKs for PostgreSQL/MySQL, all SQLite FKs inline; preserve bridges between SCCs. Count every modeled PK member, FK and enum CHECK before success. | `src/services/relationalRender.ts:154` onward currently drops edges through a cyclic-table union; §12.B defines P/K/F/E accounting. | Source-confirmed defect; proposed algorithm. | Direction already authorized for proposal; acknowledge output correction/fixtures. | R2 after naming; T-SQL native introspection later. |
| C2 self-reference | Preserve `parent_id → id` in the same table. Reject a column referencing itself under the shared MySQL profile. | MySQL FK documentation distinguishes these cases; current renderer ignores self dependencies. | Source-supported native qualification; executable tests pending. | Confirm this genuine profile exclusion, not a cycle ban. | R2 fixtures for both cases and self-link in a multitable SCC. |
| C3 PK/FK semantics | Composite source PK allowed; every editing PK member nonnullable; scalar target is a uniquely resolved sole PK; exact logical types. Recommend equal byte sets for enum FK domains. | `src/schema/relationalSchema.ts`; PK rendering; frontend acknowledgment §4. | Main rules agreed; enum-domain equality newly precise. | Yes for exact enum predicate; no new composite-FK capability. | R7, enum/key profile closed first. |
| K1 key types/capacity | Candidate types: uuid/string/integer/bigint/decimal/boolean/datetime/date/enum. Reject text/json keys without a model capability for MySQL prefixes. Define exact parts and worst-case bytes before approving composites. | TYPE_MAP and InnoDB limits; four utf8mb4 varchar(255) parts can require 4080 bytes, exceeding 3072. | **B-KEY BLOCKED:** full max-parts/storage-byte predicate for the selected profile. No hidden prefix indexes or blanket composite approval. | Yes, complete predicate/table. | R7; T-SQL key-boundary tests. |
| Model gap | Do not infer composite FKs, alternate unique keys, referential actions or user index expressions from raw extensions. | Scalar `{table,column}` model; no grouped source/target or unique declarations. | Source-supported capability boundary, already acknowledged. | No, unless separately expanding the schema. | Deferred model/wire phase, outside exporter fixes. |
| U1 enum values | Nonempty distinct-string domains, non-enum null, no normalization/reordering. SQL labels 0–255 Unicode scalars, well-formed, no NUL; preserve representable quotes/backslashes/control/Unicode. | Schema/TYPE_MAP; PostgreSQL text restriction; §12.C. | Proposed exact bound/encoding predicate; existing shape alone is permissive. | Yes for final literal/length details. | R3 and R7; no blanket defect-workaround bans. |
| U2 comparison | Compare complete UTF-8 bytes in CHECKs using the exact §12.C expressions. MySQL enum columns explicitly utf8mb4/utf8mb4_0900_bin; distinguish case, accents and trailing spaces. | Native byte functions/collations linked below; current CHECK inherits column collation. | **B-ENUM:** backend recommendation complete, product acceptance pending; T-SQL still required. | Yes; new membership/collation semantics, not merely escaping. | R3; verify key/FK compatibility separately. |
| M1 property construction | Safe own-property dictionaries; reject duplicate raw keys; preserve `__proto__`, `constructor`, `prototype` and flags when native rules permit. | `src/services/documentRender.ts:54–60` uses ordinary-object indexed assignment. | Source-confirmed JavaScript loss mechanism; correction proposed. | Corrective direction preserved; broader native eligibility is separate. | R4 property-safety slice can be authorized independently of alias semantics. |
| M2 identity mapping | Recommend explicit `_id` wins as identity and raw `id` stays ordinary when both exist; otherwise retain legacy id-only alias. Raw diff/operation identities unchanged; optional scalar ObjectId effective identity, flags unchanged. | Renderer aliases unconditionally; acknowledgment §4/§5 rejects both-name case; contract §6. | **B-MONGO BLOCKED for agreement:** conditional mapping not accepted. Custom effective identities remain deferred for editing. | **Explicit yes.** Frontend labels, mapped collisions and validation must agree. | R4 alias slice only after decision; T-MONGO validator tests. |
| M3 native names | Do not import SQL bounds. Choose Mongo version, UTF-8 namespace budget and complete eligible collection/field predicate before broadening acceptance. Reject actual native-invalid names precisely. | Mongo limits; schema uses unrestricted strings; safe JS construction says nothing about native eligibility. | **B-MONGONAME BLOCKED:** exact version/namespace/field policy. Current model has no database-name context to prove arbitrary full namespaces. | Yes; native profile/namespace assumption must be explicit. | R4/R7; separate collection/field/namespace boundary fixtures. |
| X1 export errors | Exact proposed 422 body and ten stable codes in §12.E; sanitized positional paths; deterministic first issue; unexpected exceptions still 500. Preserve auth/S5/query precedence. | `src/middleware/artifactReads.ts`, `src/routes/relationalSchema.ts`, `src/routes/documentSchema.ts`; handoff reports non-2xx rejection only. | **B-API:** proposed wire change, not implemented or consumer-verified. | **Yes.** Test known/unknown reason handling; no download/cache success or AI fallback. | R5 offline route/consumer fixtures. |
| X2 legacy behavior | Saved reads/inspection/generation success unchanged. Correct representable serialization; precise failure for truly invalid exports. Do not impose editing-only PK/ObjectId/canonical-binding rules on legacy export. | Existing separate artifact readers/render paths and acknowledged broader read eligibility. | Required compatibility boundary; correction can change previously invalid/lossy SQL. | Acknowledge new export failure/output semantics. | R1–R5 regression fixtures, no repair promises. |
| X3 renderer identity | Use proposed per-kind `relational-schema-render:v2` / `document-schema-render:v2` markers in renderFingerprint. Do not change generation UUID/input/payload fingerprints, generatorVersion or freshness for serialization-only fixes. | `src/middleware/artifactReads.ts:96–97` uses renderer `s5a-1`; `src/services/artifacts/registry.ts` separately versions generators. | Existing separation source-supported; new marker values proposed. | Acknowledge changed render fingerprints/cache expectations; no extra wire field. | R5; preservation and header fixtures. |
| Schema regeneration CAS | Extend API B1 captured revision plus cross-slot authoritative head identity checks to both schema generation routes under the map lock. Same-slot/input-only checks are insufficient. | `src/services/artifacts/provenance.ts:93,160–173` makes these extra checks API-specific. | Accepted requirement, not implemented for schemas. | Already acknowledged; no reopening. | **R6 complete before schema artifact Preview/Apply enablement**, regardless of exporter-first order. |
| History and atomicity | Reuse durable immutable events/receipts; add optional relationalSchemaEvents/documentSchemaEvents with adjacent delta/wider ordered recorded events and mixed canonical/API history. | `src/services/changes/apiContractCommit.ts`, `src/services/apiContractHistory.ts`, `src/routes/diff.ts`; frontend acknowledgment §7. | S4K mechanism exists; schema adaptation still future. Real SQL concurrency not proved here. | Architecture accepted; exact fixtures required later. | R8–R10; separately authorized T-PG. |

### Vendor evidence qualifications

The linked native documentation/source was consulted read-only. These references
support native facts and proposed mechanisms; they are **not** execution evidence:

- [PostgreSQL 17 identifier rules](https://www.postgresql.org/docs/17/sql-syntax-lexical.html)
  support delimiter doubling and the standard 63-byte limit. SQLite's shorter
  shared limit would be a Mappr policy, not a claimed SQLite native limit.
- [MySQL identifier grammar](https://dev.mysql.com/doc/refman/8.4/en/identifiers.html),
  [case behavior](https://dev.mysql.com/doc/refman/8.4/en/identifier-case-sensitivity.html)
  and [name-checking source](https://raw.githubusercontent.com/mysql/mysql-server/8.4/sql/table.cc)
  qualify a universal Unicode/collision claim. Exact profile exclusions still
  need a completed implementable predicate; quoting alone is insufficient.
- [MySQL CREATE TABLE](https://dev.mysql.com/doc/refman/8.4/en/create-table.html)
  identifies PRIMARY as the native PK name;
  [FK documentation](https://dev.mysql.com/doc/refman/8.4/en/create-table-foreign-keys.html)
  distinguishes valid same-table links from forbidden same-column self-links.
  [InnoDB limits](https://dev.mysql.com/doc/refman/8.4/en/innodb-limits.html)
  make a scalar-type list insufficient to approve every composite key.
- [SQLite foreign keys](https://sqlite.org/foreignkeys.html) support inline forward
  references but do not imply that this exporter enables enforcement.
- [PostgreSQL byte functions](https://www.postgresql.org/docs/17/functions-binarystring.html),
  [MySQL binary casts](https://dev.mysql.com/doc/refman/8.4/en/cast-functions.html),
  [MySQL binary/no-pad collation distinctions](https://dev.mysql.com/doc/refman/8.4/en/charset-binary-collations.html)
  and [SQLite casts](https://sqlite.org/lang_expr.html) support the recommended
  comparison expressions, not a claim that current exports use them. SQLite
  text-to-blob bytes depend on database encoding; the proposed profile is UTF-8.
- [Mongo limits](https://www.mongodb.com/docs/manual/reference/limits/) describe
  genuine naming/namespace constraints. They do not select Mappr's id-alias rule
  or certify the current generated validator.

## 4. Original blockers and freeze procedure — superseded by Sections 8–9

There are six policy gates, not a request to reopen the accepted architecture:

1. **B-NAME:** approve an execution profile and finish its exact non-ASCII
   identifier collision comparator/native table-basename exclusion predicate.
   The recommended 63-byte bound and delimiter escaping alone do not close it.
2. **B-KEY:** publish the complete maximum-parts and worst-case key-byte calculation
   for all listed logical types/combinations under that profile. Composite
   source keys remain supported; insufficient capacity is not a renderer bug.
3. **B-ENUM:** obtain explicit acceptance of byte-exact membership, scalar-count
   bounds and MySQL local charset/collation treatment. The backend recommendation
   is fully specified in §12.C; acceptance is the missing policy step.
4. **B-MONGO:** explicitly approve or replace the conditional id/_id mapping and
   final optional ObjectId effective-identity subset. The last frontend
   acknowledgment cannot be cited as accepting both raw names together.
5. **B-MONGONAME:** select the exact Mongo compatibility version, database-name/
   namespace budget assumption and expanded native collection/field predicate.
   Fixing `__proto__` construction does not answer these native-policy questions.
6. **B-API:** acknowledge the exact §12.E export envelope, reason vocabulary and
   consumer fallback requirements. Consumer fixture execution is subsequent
   verification, not evidence available from the frontend handoff alone.

Recommended freeze procedure: respond to these six IDs in one coordinated
frontend/backend decision record; finish the exact predicates for B-NAME,
B-KEY and B-MONGONAME without hidden defaults; record any accepted deviations in
the authoritative contract; then mark FROZEN only when no product/native-profile
predicate is left undecided. Policy agreement need not wait for future native
tests, but the contract must list those tests as unfulfilled implementation
acceptance criteria. Do not call proposed semantics agreed merely to start work.

## 5. Verification boundaries and future acceptance evidence

**This audit performed:** complete document reading, source/schema/SQL-path
inspection, public vendor documentation/source review, Git/instruction checks,
and final document/preservation checks. No renderer/test/build execution occurred;
no claims of native SQL/Mongo success follow. Earlier S4K mocked results are
historical evidence for that feature, not proof of future schema exporters.

| Verification ID | Exact later evidence required | What source or mocks cannot establish |
| --- | --- | --- |
| T-OFFLINE | Delimiter/length/collision vectors; forced digest collision; SCC declaration counts; generated joins/composite source PK fixtures; scalar-to-composite rejection; enum byte/Unicode boundaries; all id mappings and flags; safe own properties; raw nested extras; generated-empty bases; exact 422 and fingerprint transport fixtures. | Native acceptance, enforcement or engine collation semantics. No new tests created/run here. |
| T-SQL | Separately authorized isolated PostgreSQL/MySQL/SQLite profiles; import complete scripts, introspect every PK member/FK/CHECK, exercise invalid rows, self/distinct-column links, cycles, SCC bridges, maximum keys/names and quoted names. Round-trip quote/backslash/control/Unicode enum labels; prove A/a, accent/normalization variants and trailing-space distinctions. SQLite enforcement ON/UTF-8; MySQL approved charset/modes. | Generated text counts alone cannot prove actual declarations/import/enforcement; PostgreSQL-only testing cannot certify MySQL/SQLite. |
| T-MONGO | Separately authorized isolated supported Mongo version; create validators from safe parsed output; inspect exact own properties/required mappings, implicit/explicit identity behavior, scalar/reference-array types, enum membership, namespace boundaries and document acceptance/rejection. | JSON.stringify output or JavaScript mock behavior cannot prove Mongo's validator acceptance. Descriptive references/embeds do not enforce foreign-key existence or full embedded shapes. |
| T-PG | Separately authorized isolated PostgreSQL transactions: schema generation cross-slot CAS for both modes, same-slot races, revision advance during generation, one mode invalidating another pending proposal by revision, rollback of artifact/history/generation/receipt writes, terminal races and original receipt replay, mixed history ordering. | API-only B1 tests or mocked transaction calls do not prove schema writer containment, real locks/atomicity or absence of deadlocks. |

No strict future validator may approve a successful export that drops a declared
relationship/constraint. Readable but edit-ineligible artifacts remain inspectable;
valid generated-empty artifacts remain valid bases. README dependency behavior
stays registry-based: no invented schema-output dependency or automatic README
regeneration follows from changing serializers.

## 6. Corrected implementation ordering and authorization boundary

The contract's R1–R10 stages are independently reviewable:

1. R1 SQL escaping/names; R2 complete SQL constraints/cycles; R3 accepted enum
   encoding/comparison. Keep their changes/tests separate.
2. R4 safe Mongo properties/script transport, with accepted conditional alias
   semantics a separately reviewed slice; R5 accepted export errors and renderer fingerprints.
3. R6 cross-version revision/head CAS for **both** schema generators. This may
   proceed independently of exporter work under separate instruction and must
   finish **before artifact-edit Preview/Apply enablement**.
4. R7 pure validation/candidate/diff logic; R8 artifact-bound Preview; R9 atomic
   Apply/Reject and receipts; R10 immutable mixed history and integration fixtures.
   Preview readiness depends on CAS and validation; no parallel lifecycle.

**Can implementation start now?** Not under this documentation task. Policy is
now frozen, but a later explicit stage instruction is still required. Recommend
R1 SQL escaping/pinned names/bounded allocation with focused offline conformance
fixtures first. Preserve the accepted predicates; do not start the whole editing
lifecycle. CAS remains mandatory before enablement even if exporter fixes ship first.

Native execution/database activity needs its own isolated-target authorization;
no step here grants it. Deployment remains prohibited until all required Mappr
views are complete/verified and the user explicitly authorizes release.

## 7. Files and preservation

Only these documentation files are changed by this corrective audit:

- `MAPPR_DB_SCHEMA_RECONCILED_CONTRACT.md`: clarify interruption/agreement status,
  narrow real native qualifications, specify recommendation algorithms/error
  shape, identify blockers and correct stage ordering.
- `DB_SCHEMA_RECONCILIATION_DECISION_AUDIT.md`: this decision/evidence register.

Application code/tests/migrations, the three historical contract documents,
configuration and all pre-existing uncommitted implementation files are preserved.
No database, provider, browser, feature gate, service, commit, push or deployment
operation was performed. Stop for review; no exporter implementation follows.

## 8. Pre-response policy-closure snapshot — historical, superseded by Section 9

The user subsequently requested closure of the six named decisions without
another architecture audit. The contract and frontend acknowledgment were read
completely. Actual TYPE_MAP/export paths were rechecked; public engine
documentation and version-tagged native source were consulted without executing
renderers, tests, databases, scripts or services. Historical frontend agreement
is unchanged; no new frontend approval has been received.

| Decision | Current exact recommendation / evidence | Backend policy status | Remaining acceptance/verification |
| --- | --- | --- | --- |
| B-NAME | Contract §12.A now selects PostgreSQL 17 UTF8/C, MySQL 8.4 Linux/lctn=0/InnoDB DYNAMIC/16-KiB/utf8mb4 and SQLite 3.37+ UTF8/BINARY/FK ON. Names are nonempty valid BMP, ≤63 UTF-8 bytes, no NUL/trailing pinned ASCII whitespace; SQLite prefix exclusion and exact quoted spelling. Case collision uses the pinned mysql-8.4.0 my_unicase_default **tolower** map plus ASCII equivalence, not general_ci sort weights or JS casing. Table-file encoding/255-byte component and target-path prerequisites are explicit. MySQL identifier/mapping docs and source supply implementable data/algorithm. | READY FOR ACKNOWLEDGMENT; old missing-comparator/profile blocker closed as a recommendation. | Accept broader names/profile and generated symbols. Differential tests for Unicode cases, device/punctuation filenames and native imports remain pending; lctn=1/2 platforms are not certified. |
| B-KEY | Contract §12.B defines exact type charges: uuid144, string/enum1020, integer4, bigint8, decimal6, boolean1, datetime5, date3; text/json unsupported as modeled full index parts. PK/declared indexes ≤16 parts/3072 bytes, distinct required FK secondary indexes≤64. Leading PK source avoids redundant index. Source PK is not double-counted in the SQL declared-secondary limit. InnoDB/MySQL storage docs, Create_field::key_length and add_pk_parts_to_sk distinguish DDL limits from optimizer extensions. | READY FOR ACKNOWLEDGMENT; old missing key algorithm closed. | Accept complete capacity rule. Test 3072/3073, 16/17, FK supporting indexes, composite joins and physical records natively. These rules are not an assertion about all native row/column/command limits. |
| B-ENUM | Existing §12.C recommendation retained: exact UTF-8 byte CHECK operands, nonempty distinct domains, SQL labels 0–255 Unicode scalars/no NUL, no normalization; index collation/profile and FK byte-set compatibility are specified separately. | READY FOR ACKNOWLEDGMENT; **frontend acceptance pending**. | Approve membership/length/collation semantics, then test quote/backslash/control/Unicode, case/accent/trailing spaces and CHECK versus PK/FK behavior. |
| B-MONGO | §12.D recommends lossless conditional mapping with optional ObjectId effective identity and unchanged raw names/flags. Adds source-backed correction at the generated-script boundary: own-property construction alone is insufficient when JSON is embedded as an object literal; JSON.parse of serialized JSON preserves __proto__ as data. ECMAScript distinguishes JSON parsing from object-literal prototype setters. | READY FOR ACKNOWLEDGMENT; **frontend acceptance pending**, not inferred from the last ACK. | Approve four mapping cases/labels and receipt validators; native/script tests must inspect the actual received validator, not just serialized text. |
| B-MONGONAME | §12.D selects MongoDB8.0/FCV8.0, unsharded, simple collation, mongosh2.3+, database budget63 bytes and collections≤191 bytes. Collection/raw/effective field predicates are complete and case-sensitive. Reject literal dots or leading dollars in fields because $jsonSchema cannot validate them; interior dollars are permitted. No SQL field cap or false claim that native storage forbids these keys. | READY FOR ACKNOWLEDGMENT; old namespace/name-policy blocker closed. | Accept expanded names and validator-specific limits. Native namespace, own-property/BSON transport and actual validation evidence pending. |
| B-API | Existing §12.E 422 artifact_not_exportable body and ten reason codes retained; exact fixed-message/fallback/no-download/cache/no-AI behavior added. Current S5/auth/query error precedence and renderer-only fingerprint changes retained. | READY FOR ACKNOWLEDGMENT; **frontend acceptance pending**. | Frontend must accept new vocabulary and test every code plus unknown/non-JSON/network errors. No frontend source access/consumer result claimed. |

Current acknowledgment vehicle: `DB_SCHEMA_FINAL_POLICY_ACK_REQUEST.md`. The six
recommendations are complete enough to answer; none is marked technically BLOCKED
for an unspecified name/key/namespace predicate. Source-backed limitations are
explicit: unsupported execution profiles, composite-FK model gaps, real key/file/
namespace capacities, validator-incompatible Mongo field names and deferred
custom effective identities. They are not permission to omit constraints.

Freeze procedure now requires a response against the six exact policies, recording
any modification before changing the authoritative status. No additional generic
audit is requested. Future native tests remain T-SQL/T-MONGO/T-PG, plus offline
fixtures; mocks and source inspection cannot close them. Concrete contradictory
test evidence must reopen only the affected predicate. No application stage starts
automatically after acknowledgment.

R1–R5 exporter/error changes remain reviewable independently. R6 must protect both
schema generators across revisions and slots before enabling artifact-bound
Preview/Apply. R7–R10 validation/lifecycle/mixed history and all release gates remain
as previously accepted. No broader editing scope, migration or regeneration is
introduced by this policy closure.

Files touched in this follow-up: the authoritative contract, this audit addendum,
and the new frontend acknowledgment request. All application/test/migration and
historical acknowledgment files remain preserved. No native execution result is
claimed and no implementation is authorized by these documents.

## 9. Final bilateral closure — current authority

`FRONTEND_DB_SCHEMA_FINAL_POLICY_ACK.md` was read completely alongside the three
reconciliation documents. It accepts five policies and supplies an exact limited
B-KEY guarantee in Section 3. Backend **ACCEPTS that modification verbatim**, as
incorporated in the authoritative contract Section 12.B. No arithmetic, composite
key support, stored logical type, operation, wire body or accepted profile changes.

| Policy | Final bilateral status | Closure evidence |
| --- | --- | --- |
| B-NAME | ACCEPTED | Final frontend ACK §2; authoritative §12.A unchanged. |
| B-KEY | ACCEPTED WITH MODIFICATION — backend accepts replacement claim | Final frontend ACK §3; exact wording in authoritative §12.B. |
| B-ENUM | ACCEPTED | Final frontend ACK §4; authoritative §12.C unchanged. |
| B-MONGO | ACCEPTED | Final frontend ACK §5; authoritative §12.D mapping/transport unchanged. |
| B-MONGONAME | ACCEPTED | Final frontend ACK §6; authoritative §12.D predicates unchanged. |
| B-API | ACCEPTED | Final frontend ACK §7; authoritative §12.E envelope/reasons unchanged; scoped consumer work remains. |

**FROZEN FOR IMPLEMENTATION CONTRACT.** There is no unresolved material policy
decision and no new six-policy acknowledgment request. The previous request is
archived; the actual frontend ACK is preserved unchanged. The five accepted
policies were not reopened or redefined.

B-KEY is the selected MySQL InnoDB **declared-index** capacity check plus shared
key/reference rules. It does not certify PostgreSQL B-tree tuple/indexed-value
capacity, SQLite record capacity, arbitrary imports or every possible future
insert. Preserve modeled constraints and composite source keys. No universal
PostgreSQL byte limit, prefix indexing, key truncation, hidden constraint omission
or stored-type conversion is introduced. Potential value-dependent PostgreSQL
failure is not an observed key_limit_exceeded result or universal schema rejection.

Required evidence is unchanged and explicit: offline pinned naming/filename
conformance and full transport/render fixtures before frontend implementation;
MySQL exact key/part/secondary-index boundaries; **independent** PostgreSQL
small/large/incompressible/compressible composite indexed-value tests and SQLite
record/index tests; native SQL constraint/enum enforcement and Mongo executed
validator/BSON/name cases. T-PG still requires isolated real transactions for
cross-slot/cross-mode CAS, rollback, JSONB preservation, terminal races, immutable
replay and mixed history. Source inspection/mocks are not native verification.

R1–R10 remain independently authorized stages. First recommended stage is R1 SQL
identifier escaping/pinned comparison and bounded symbol allocation with focused
offline fixtures. No code is implemented here. Both schema generators' R6
cross-version revision/head CAS must complete before DB Schema Preview/Apply can
be enabled. All-view implementation/verification and explicit deployment approval
remain required; no release flag, deployment or service activation is authorized.

Closure edits are documentation only: authoritative contract header and affected
Sections 3/5–12; this audit's current-status/historical labels, stage boundary and
Section 9; original request's archive/status labels and guarantee clarification.
The existing source/test diff is preserved. No tests, database, migration, provider,
browser or application service ran, and no commit/push/deployment occurred.
