# DB Schema — final frontend policy acknowledgment

2026-11-16. **Overall: ACCEPTED WITH MODIFICATION. Bilateral contract freeze remains BLOCKED on B-KEY's guarantee wording.** Five policies are accepted as explicit future contracts; B-KEY needs the precise replacement claim in Section 3. READY in a backend document is not frontend acceptance, implemented support or native verification.

Read completely: `DB_SCHEMA_FINAL_POLICY_ACK_REQUEST.md`, `FRONTEND_DB_SCHEMA_BACKEND_REVIEW_ACK.md`, `BACKEND_DB_SCHEMA_AI_EDITING_REVIEW.md`, and the transferred `MAPPR_DB_SCHEMA_RECONCILED_CONTRACT.md`, including its final Sections 11–12. The latter's specific final recommendations govern over its earlier tentative wording. Backend source findings are attributed to those transferred documents; the separate backend repository was not accessed.

This document supersedes the earlier frontend acknowledgment only where explicitly stated. It authorizes no implementation, database operation, release-gate change or deployment.

## 1. Decisions

| Policy | Final frontend decision | Material consequence |
| --- | --- | --- |
| B-NAME | **ACCEPTED** | Accept the pinned quoted-name/native-comparison/filename profile, replacing the earlier ASCII and 48-byte workaround. Require exact conformance fixtures before frontend implementation. |
| B-KEY | **ACCEPTED WITH MODIFICATION** | Accept the exact MySQL declared-index algorithm. It cannot be described as proving PostgreSQL/SQLite key-entry capacity or every legal future value's indexability. Backend must accept the limited claim below or specify an engine-aware stronger predicate. |
| B-ENUM | **ACCEPTED** | Accept byte-exact UTF-8 membership, Unicode-scalar bounds and exact enum-domain set comparison for FKs, preserving raw array order in data/diffs. Native enforcement remains unverified. |
| B-MONGO | **ACCEPTED** | Accept all four conditional id/_id mappings and safe own-property/JSON script transport. Replace the previous both-name and __proto__ bans once the coordinated correction is implemented. |
| B-MONGONAME | **ACCEPTED** | Accept the MongoDB 8.0 unsharded export profile and its distinct collection/field predicates. Storage support is not equivalent to $jsonSchema validation support. |
| B-API | **ACCEPTED** | Accept the exact additive export-422 envelope, fixed messages, safe fallback behavior and renderer-only fingerprint changes. Current consumer handling needs scoped changes; compatibility is not already implemented. |

The accepted common architecture remains unchanged: `relational_schema`/`document_schema`, `selectedTarget:null`, one artifact per proposal, shared Preview/Apply/Reject, complete mode-specific deltas/records, unchanged `MapprSystem` at R+1, immutable proposal/base/generation identity, S5 tracked reads, revision high-water protection and ascending mixed artifact history. Existing relational join IDs remain opaque artifact keys; S4H canonical Database editing stays separate. No canonical schema field or new endpoint is proposed.

## 2. B-NAME — ACCEPTED

**Exact accepted rule:** Section 12.A's PostgreSQL 17 standard NAMEDATALEN=64/UTF8/C/empty user schema; MySQL 8.4 Linux case-sensitive filesystem, `lower_case_table_names=0`, InnoDB DYNAMIC/16-KiB/utf8mb4_0900_bin and its stated strict/enforcement/file-per-table settings; SQLite 3.37+ standard UTF8/BINARY with FK enforcement. Preserve UTF-8 connection/import encoding. These are consumer target prerequisites, not observed configuration or new Preview fields. MySQL lctn=1/2, Windows/default macOS equivalence and custom engine/filesystem limits are not certified by this profile. Running the frontend on Windows does not establish the export target's MySQL profile.

SQL table/column names are nonempty well-formed BMP Unicode, excluding NUL/surrogates, at most 63 UTF-8 bytes; the final scalar cannot be U+0009..U+000D/U+0020. Retain the ASCII-folded `sqlite_` table-prefix exclusion. Quote and escape every occurrence, including reference targets and generated names. Reserved words, delimiters, periods and other permitted punctuation remain literal names; do not split a period-containing identifier into qualifiers. SQL limits do not apply to opaque entity keys.

Accept the pinned mysql-8.4.0 `my_unicase_default`/`my_unicase_pages_default` **per-scalar tolower** predicate, null-page identity mapping, one-pass integer-sequence comparison, plus independent ASCII equivalence, in the stated table/per-table-column scopes. This is the specified Mappr collision policy, not a claim all native collations agree. Exact raw names still resolve references. No JavaScript `toLowerCase`/`toLocaleLowerCase`, NFC/NFKC, accent folding, multi-character case expansion, `Intl.Collator` or general_ci sort-weight substitution is acceptable.

Accept the native filename-cost predicate with its pinned nonzero lookup entries, device-name suffixing, encoded basename plus `.ibd` ≤255 bytes and compatible full-path prerequisite. The frontend cannot inspect a future operator's data directory; it must not claim that this prerequisite has been verified. A Unicode spelling can satisfy the SQL byte limit yet fail encoded file capacity. Do not shorten names or use a broad Unicode range in place of the actual lookup data.

Accept deterministic generated symbols from exact JSON tuples, SHA-256/24 hex characters, stable code-unit allocation order, reserved-name collision registry and bounded generated-only base-36 suffixes. Include FK supporting-index symbols and PostgreSQL PK backing-index namespace collisions; MySQL PK remains native `PRIMARY`. No new editable index/constraint-name field is implied. Exhaustion fails the whole export, with no partial declarations or truncation.

**Earlier assumption changed:** the former ASCII grammar and table≤48/column≤63 proposal are superseded by actual quoting, encoded-name checks and bounded symbol allocation. Exact raw identities are never replaced by a folded or display-normalized string. `SchemaExplorer` already resolves reference objects by exact names, but its dotted display strings must not become tuple identities or parsing input. Broader names need clear literal presentation, not a new layout.

**Frontend work / evidence:** add a schema-scoped well-formed-Unicode/UTF-8-byte predicate and pinned comparison/reference-data implementation only after matching conformance fixtures are supplied. Preserve raw DTOs and authoritative ordering. Require lookup source/version/checksum provenance, É/é and K/Kelvin collisions; e/é, ß/ss and composed/decomposed distinctions; surrogate/BMP boundaries; filename lookup holes/device cases; deterministic/forced digest collisions; index/table namespace collisions; exact reference spelling and punctuation-containing tuples. This evidence gate is not an assertion native imports already passed. No further naming-policy clarification is requested if Section 12.A is implemented exactly.

## 3. B-KEY — ACCEPTED WITH MODIFICATION

### Accepted MySQL predicate

Accept the stated MySQL 8.4 InnoDB DYNAMIC/16-KiB declared-capacity calculation: supported PK/support-index parts are uuid144, string1020, enum1020, integer4, bigint8, decimal(12,2)6, boolean1, datetime(0)5, date3 bytes; text/json are not full modeled key parts. Check at most 16 declared parts and 3072 declared bytes, retaining equality. An enum's short observed labels do not reduce its declared varchar capacity. Keep at most 64 distinct secondary indexes, excluding the PK, and emit/reuse a full single-column FK index unless the modeled PK begins with that column. Do not add the PK a second time to the declared secondary-key arithmetic. Do not invent prefix/expression indexes or grouped FKs. These limits match the selected MySQL profile, not every MySQL page/row configuration. [MySQL 8.4 InnoDB limits](https://dev.mysql.com/doc/refman/8.4/en/innodb-limits.html).

Preserve composite source PKs, nonnullable key flags, exact sole-PK scalar targets and type/domain compatibility. Derive ordered PK members/support coverage from the actual artifact column order; comparisons must never sort the authoritative artifact before deriving them. No exact-one-PK-part rule or key-value truncation is acceptable. Minimum one PK is still an editing rule, not a requirement to fabricate one during legacy export.

### Cross-dialect assessment

| Concern | What the proposed algorithm does / does not establish |
| --- | --- |
| Declared width | Counts MySQL declared type capacities, not sample data, compression or native PostgreSQL tuple sizes. The per-type MySQL storage charges must not be reused as PostgreSQL physical sizes. |
| MySQL CREATE/index limits | Addresses the selected engine's declared parts/bytes/secondary-count checks. It does not eliminate separate InnoDB physical row/record limits. |
| PostgreSQL B-tree | Has a separate index-entry bound, approximately one third of a page; for a standard 8-KiB/version-4 B-tree the familiar maximum is about 2704 bytes including tuple considerations. Actual values, varlena representation, alignment and compression matter. 3072 MySQL declared bytes is not this predicate. |
| PostgreSQL part count | A shared 16-part product ceiling is conservative relative to PostgreSQL's usual 32-column index limit; it is not evidence of byte fit. |
| SQLite | Does not acquire a 3072-byte InnoDB key rule. Standard column/record/length/page limits and overflow behavior remain distinct; custom runtime/build limits are outside certification. |
| Runtime values | Empty-table DDL success does not prove every later legal value combination fits its index. Static rendering cannot guarantee arbitrary inserts, existing-data indexing, compression outcomes, row limits or filesystem/resource conditions. |

PostgreSQL documents the one-third-page condition and its source defines a page/layout-dependent `BTMaxItemSize`, not a portable bare sum-of-column-bytes constant. Do **not** replace 3072 with 2704 and claim the problem solved: the latter includes tuple/layout effects, not just payload. [PostgreSQL 17 B-tree limits](https://www.postgresql.org/docs/17/btree.html), [PostgreSQL 17 B-tree source](https://raw.githubusercontent.com/postgres/postgres/REL_17_STABLE/src/include/access/nbtree.h), [PostgreSQL index-column limits](https://www.postgresql.org/docs/17/limits.html). SQLite separately documents index-column and record/length limits. [SQLite limits](https://sqlite.org/limits.html).

**Counterexample requiring acknowledgment:** three varchar(255)/utf8mb4 parts plus bigint+integer produce the policy's accepted MySQL sum 3072. Three 255-scalar strings can nevertheless contribute 3060 UTF-8 payload bytes before PostgreSQL tuple overhead. Suitably incompressible values can exceed the standard PostgreSQL B-tree entry budget even though shorter/compressible values, and an empty CREATE, may work. This is a static counterexample to the implied guarantee, not a database test result or a claim every such row fails. Even 3060 without the numeric columns is not universally safe for that PostgreSQL entry profile.

The reconciled document already qualifies the algorithm as MySQL-specific and excludes general row/record guarantees. That is useful, but the final acknowledgment must explicitly cover **PostgreSQL indexed-value/entry limits**, rather than let a cross-dialect “key-safe” label imply they were checked. No implemented backend validator was inspected, so this is a policy-claim correction, not a confirmed backend runtime bug.

### Exact requested replacement claim — recommended smallest change

> B-KEY validates the selected MySQL profile's declared index capacity and the shared model's key/reference rules. It does not certify PostgreSQL B-tree tuple capacity, SQLite record capacity, or indexability of every value allowed by the declared types. Faithful schema rendering preserves all modeled constraints; successful preflight is not a guarantee that an empty CREATE, import of arbitrary data or all future inserts succeed on every engine. Native engine/value limits still apply. No prefix indexing, value truncation, hidden constraint removal or type conversion is introduced.

The existing arithmetic can remain under that explicitly limited claim. Do not label a potential value-dependent PostgreSQL failure as an observed `key_limit_exceeded` or a universally unexportable schema. Known deterministic unsupported declarations still fail through the existing proposed vocabulary.

If the product instead requires every schema-valid key value to fit PostgreSQL too, backend must first specify an **engine-aware** conservative PG17/BLCKSZ/index-version/physical-datum bound, including tuple overhead and types, and provide corresponding evidence. That stronger policy would change eligibility; it cannot be inferred from the MySQL table or smuggled in as a fixed 2704 payload cap. **Backend acceptance of the limited claim, or a reconciled stronger predicate, is the remaining freeze blocker.**

**Frontend/test implications:** retain engine-specific labeling and complete composite-key data; do not present a universal key-capacity badge or silently alter schemas. Require exact 3072/3073, 16/17, supporting-index/64-count cases, plus separate future native PostgreSQL small versus large/incompressible/compressible composite-value tests, MySQL DDL/record cases and SQLite limits. No native execution has been performed here.

## 4. B-ENUM — ACCEPTED

**Exact accepted rule:** a nonempty domain of distinct complete strings; well-formed Unicode/no NUL, SQL labels 0–255 Unicode scalar values. Empty-string labels are valid, empty domains are not. Non-enum requires null. Retain exact label spelling, scalar content and array order. Do not trim, case/accent-fold, normalize or count UTF-16 code units as scalars. SQL-name BMP limits do not apply to enum values; Mongo enum values do not inherit SQL varchar length.

Accept the specified byte CHECK operands: PostgreSQL `pg_catalog.convert_to(column,'UTF8')` versus `pg_catalog.decode(H,'hex')`; MySQL `CAST(column AS BINARY)` versus hex binary literal; SQLite UTF8 `CAST(column AS BLOB)` versus hex BLOB literal. Stored columns remain text/varchar. Keep named checks, nullable NULL semantics and separate nonnull enforcement. Preserve LF/CR/tab, quotes, backslashes and supplementary values through correct serialization.

Accept the selected C / utf8mb4_0900_bin / BINARY enum-key comparison profiles and matching MySQL charset/collation across FKs. Exact enum-domain **set equality of UTF-8 label bytes** determines FK compatibility; array order still matters in recorded data/diffs. CHECK membership is separate from key size, native uniqueness/FK comparison and pre-CHECK SQL coercion. This does not validate raw application input or prove native stored-byte/enforcement behavior.

**Earlier assumption changed:** supersedes the blanket unsafe-literal/ASCII workaround and closes equality/length policy. Frontend validators can check complete original values with strict scalar/byte handling and exact set membership, using read-only projections for set checks without reordering payload arrays. Full before/after/receipt checks retain enum order and all metadata. No general collation dependency or new schema field is needed.

**Clarification:** none on the specified membership rule; B-KEY's native-capacity caveat remains independent. Required conformance/native fixtures include 255/256 scalars with supplementary characters, malformed surrogates/NUL, empty labels/domains, duplicate versus A/a and accent distinctions, trailing spaces, differing domain array order, escaping/control characters, NULL and native stored-byte/PK/FK enforcement. Acceptance is policy agreement, not a claim those tests passed.

## 5. B-MONGO — ACCEPTED

Accept this array-order-independent effective-name rule:

| Raw fields | Effective output / identity | Required-list handling |
| --- | --- | --- |
| Neither `id` nor `_id` | Insert no field or validator identity. Mongo's usual default identity generation is not an enforced ObjectId-only schema guarantee. | Preserve the actual required fields; add no `_id` requirement. |
| `id` only | Raw `id` exports as `_id`; it is the effective explicit identity. | Map its own required flag to effective `_id`, without forcing it true. |
| `_id` only | Literal `_id` stays the effective identity. | Preserve its own required flag. |
| Both | Literal `_id` is identity; raw `id` remains an ordinary literal field with its own normal type/rules. Preserve both. | Preserve/map each field independently; no overwrite, merge, dropped flag or array-order winner. |

Accept optional explicit scalar ObjectId effective identity for initial editing, or no explicit identity, with no conversion/required injection. An ordinary `id` in the both-name case may use any otherwise supported field type. A target with ordinary string `id` and ObjectId `_id` is not a custom-identity target; the converse must not fall back to raw `id` to hide incompatible effective `_id`. Reference-target compatibility uses this same conditional interpretation and one emitted collection; embed/reference descriptive limits remain as specified. Editing-only ObjectId restrictions must not be retroactively applied to otherwise representable legacy exports.

**Earlier assumption changed:** explicitly replaces the former both-name collision rejection and universal __proto__ ban. Current `SchemaExplorer` aliases every raw `id` to `_id` in both desktop/mobile renderers. That is incompatible with the new both-name meaning and must change later: id-only `id (exports as _id)`; with both `_id (identity)` and `id (ordinary field)`. Any accompanying raw-name metadata, required-list review, target identity evaluation and full diff reader must use the same pure mapping, not separate heuristics. Keep operations, membership identities and receipt snapshots keyed by **raw names**; do not store exported aliases as new data.

Safe property preservation is required in frontend comparison/display projections and both backend boundaries. Use Maps, null-prototype dictionaries or safe own-property definition, and `Object.hasOwn` rather than calling a schema object's possibly shadowed methods. Avoid setter-based assignment/copy into ordinary `{}`. Literal `__proto__`, `constructor`, `prototype` and `hasOwnProperty` must not alter prototypes, disappear or become executable source. Validate duplicates before building a property dictionary. React text rendering is appropriate; no HTML/eval interpretation is needed.

Accept ordinary JSON text transported into the generated script through `JSON.parse(<properly escaped JS string literal>)`, without revivers/Extended JSON/eval, including the outer U+2028/U+2029 treatment. A backend-only own-property fix is insufficient if the generated script reintroduces object-literal prototype semantics.

**Backend clarification:** none on these rules; they are conditional on coordinated serializer/validator/display implementation, not existing support. Require all four cases in both field orders and all required-flag combinations; raw/decoded data and metadata equality; duplicate rejection; effective target cases; special own-property names/prototype integrity; outer-string injection/Unicode cases; and later authorized executed-mongosh-validator inspection. Generation schema and engine/export controls stay unchanged; labels and safe script bytes change intentionally. No script/database was executed here.

## 6. B-MONGONAME — ACCEPTED

Accept MongoDB8/FCV8, unsharded ordinary collections/simple collation, mongosh2.3+, an operator-selected empty ordinary user database, no new collection options or target database field. The selected database is well-formed Unicode, 1–63 UTF-8 bytes and excludes the exact Section12.D character list and admin/config/local. This is a conditional consumer prerequisite; neither the saved artifact nor current frontend export controls contain an actual database name/connection that could establish it. The script must not silently select/change a database or advertise compatibility with an unverified/sharded target.

Collections: exact case-sensitive unique names, nonempty well-formed Unicode ≤191 UTF-8 bytes; no NUL or dollar, no leading `system.` or contained `.system.` as specified. Other periods/spaces/punctuation/Unicode remain allowed. The 191 budget reserves 63 database bytes plus one separator within the stated unsharded 255-byte namespace profile. It is not a field-name cap and does not remove native BSON/command limits. [MongoDB8 naming/namespace limits](https://www.mongodb.com/docs/v8.0/reference/limits/).

Fields: exact nonempty well-formed Unicode/no NUL/no period/no leading dollar; interior dollar such as `cost$usd` is permitted. No SQL grammar, lowercasing/normalization, 63-byte cap or invented standalone 255-byte field cap. Literal safe own-property names are allowed under B-MONGO.

**Native distinction:** BSON storage can support dot/dollar-prefixed names while `$jsonSchema` cannot validate those keys faithfully. Keep the exporter-specific exclusion, with explicit failure rather than dropping a property, treating a literal dot as nesting or silently adding another validator language. [MongoDB8 dot/dollar validator restrictions](https://www.mongodb.com/docs/v8.0/core/dot-dollar-considerations/).

**Earlier assumption changed / frontend work:** this replaces conservative ASCII/prototype bans and keeps Mongo rules independent of SQL. Use UTF-8 byte budgets only for collection/database profile calculations; preserve raw fields and collection names in selection/diffs/references. Profile documentation must make target-database prerequisites clear without inventing a new generation/connection control. No further predicate clarification is requested; future fixtures must prove database/collection boundary arithmetic, native exclusions, literal period-containing collections, field dot/dollar-prefix rejection, interior-dollar/Unicode acceptance and full validator transport. Native/BSON-size execution remains pending evidence, not an agreement blocker by itself.

## 7. B-API — ACCEPTED; current consumer changes required

Accept the exact Section12.E HTTP422 body:

```json
{
  "error":"artifact_not_exportable",
  "message":"The saved schema cannot be exported faithfully.",
  "reason":"invalid_reference",
  "details":{
    "artifactType":"relational_schema",
    "dialect":"postgres",
    "issues":[{"code":"invalid_reference","path":["tables",0,"columns",1,"references","column"]}]
  }
}
```

For document, dialect is null; relational dialect is postgres/mysql/sqlite. Accept the ten stable reasons: `invalid_schema`, `invalid_identifier`, `duplicate_identifier`, `invalid_reference`, `unsupported_composite_reference`, `unsupported_key_type`, `key_limit_exceeded`, `invalid_enum`, `unrepresentable_literal`, `constraint_name_exhausted`. `reason` equals the first deterministic issue; accept the specified preflight phase/input traversal order. Paths contain only declared-key segments/nonnegative positions and no raw/private identifier values. Unexpected bugs remain sanitized 500; do not recast an unsettled policy as invalid user data.

**Existing implementation findings:**

- `api.ts:requestText` already checks non-2xx before success text/headers, so errors cannot normally become SQL/script files. It parses arbitrary error JSON into `ApiError` and currently uses server `message` directly; the body type does not declare this new reason contract. Malformed/non-JSON bodies get a generic envelope, not the required stable 422 text.
- `use-generated-artifact.ts` surfaces `Error.message`. Thus fixed/sanitized export messaging needs a scoped typed error/adapter, not blind interpolation or a change to the shared changes-route envelope.
- `ArtifactEntry.execute` routes failed downloads through generic `artifactStatus`; a renderer422 currently becomes `unavailable`, though the old record remains. That is not proof its tracked provenance became invalid. Renderer failure and currentness need separate handling. `checkedArtifactDownload`/epoch/authority checks and current-only inspection separation must remain intact.
- Existing successful SQL/script handling checks content type, supplied revision/generation/render headers, error documents and before/after tracked equality. No export Blob/content cache or old-renderer fingerprint lease is needed or introduced.

Required future behavior:

| Result | Consumer outcome |
| --- | --- |
| Valid known renderer422 | Always show `The saved schema cannot be exported faithfully.` Optional local fixed reason label only; no raw server diagnostics. Validate details/kind/dialect/path before any positional highlighting. |
| Unknown reason or missing/malformed/non-JSON422 | Same fixed message, without trusting details or inventing a known reason. No SyntaxError/driver text exposed. |
| Recognized existing 401/403/404, 409 stale and S5/query/dialect errors | Preserve their actual established status/error handling and privacy/currentness restrictions. Do not reinterpret them as renderer422 or erase genuine access/scope loss. |
| Unrecognized HTTP/network/unexpected failures | `Export failed. Please try again.` No synthetic validation reason or successful retry implied. |
| Non-2xx of any kind | No Blob/object URL, file, clipboard success, successful export cache entry or renderer-fingerprint promotion; keep `downloaded:false`/error state. No AI/repair/regeneration fallback. |
| Success | Still require existing content/header/scope/currentness checks; malformed 2xx content is not a successful download. |

Preserve readable current/inspection records and original proposals. A renderer422 alone must not permanently obsolete a generation-bound proposal or falsify saved freshness. Retain prior authority only while it is independently valid; never restore stale/retired/auth-denied data to current on an error. Keep per-attempt render failure separate from artifact provenance and from a successful export. Optional positional highlighting may be omitted initially; do not attach a response path to a newer/differently scoped artifact without matching evidence.

Accept renderer-only markers `relational-schema-render:v2` / `document-schema-render:v2` in existing render-fingerprint inputs. Keep generation UUID/version, generatorVersion, dependency policy, input/payload fingerprints and freshness unchanged for serialization-only corrections. A new render fingerprint is not a new generation and must not force AI regeneration, canonical revision allocation or invalidation of an otherwise matching proposal. Refetch exports normally; do not cache a 422 as permanent schema ineligibility across corrected renderer versions.

**Earlier assumption changed:** additive wire vocabulary, safe message selection and render/currentness separation are new required consumer work. No new Retry-After, requestId, retry, contractVersion or export endpoint is added. No further envelope clarification is requested if the exact Section12.E contract is retained. Require each code plus unknown/contradictory/invalid paths, malformed/null/array/non-JSON422 bodies, malicious messages, network/500 and legacy S5 cases, failed-export delivery suppression, preserved proposals/current records and renderer-marker-only changes.

## 8. Freeze status, implementation gates and exact next step

**Bilateral freeze remains BLOCKED only on the material B-KEY claim correction identified here.** Backend must acknowledge the explicit MySQL-only/static guarantee with PostgreSQL/SQLite indexed-value limits left to native runtime verification, or return a specified stronger engine-aware predicate for another frontend decision. Do not silently mark B-KEY accepted unchanged. The other five policies are accepted under their exact profiles, without claiming tests have run.

Matching B-NAME conformance fixtures and the complete six-policy transport/render fixtures must arrive before frontend implementation. Native imports/enforcement remain separate future evidence. Their absence does not make an otherwise explicit accepted predicate undefined, but they are not waived. Include:

1. Pinned comparison/filename lookup vectors and source provenance, UTF8/BMP edges, deterministic symbols and forced collisions.
2. Exact MySQL arithmetic/part/index boundaries and generated join cases; independent PostgreSQL entry-size/value/compression cases and SQLite capacities, with the agreed limited claim reflected in expected results.
3. SQL enum bytes/scalars/NULL/order/domain-set and native PK/FK/CHECK cases across the three profiles.
4. Both-order Mongo mapping/required flags, effective target identities, own-property/script transport and executed-validator inspection later under authorization.
5. Mongo namespace/name/validator restrictions and whole BSON/command bounds under the pinned target profile.
6. Exact export-error/fallback/S5 priority/no-download cases and renderer-fingerprint-only behavior.

No implementation stage starts from this acknowledgment. Preserve accepted raw nested metadata/history/lifecycle rules. B1-style cross-version revision/head CAS for **both schema generators remains mandatory before DB Schema Preview/Apply enablement**. No frontend advisory lock replaces that backend requirement. Native PostgreSQL transaction/JSONB/race/rollback/replay and mixed-history checks, real-browser verification under the existing project sequence, all-view completion and explicit release authorization remain separate gates.

Recommended next step: backend documentation acknowledgment of the B-KEY replacement claim, then bilateral freeze if no material predicate is changed. Renderer, CAS, editing validation, Preview/Apply and history implementation still require their own later stage instructions.

## 9. Inspection and preservation

Frontend branch `main`; existing S4H/S4I/S4J, S5 and S4K dirty work, transferred documents and fixtures were preserved. Files inspected:

- `AGENTS.md`, `CLAUDE.md`; the four complete documents listed at the start.
- `src/components/SchemaExplorer.tsx`, `RelationalSchemaView.tsx`, `DocumentSchemaView.tsx`; existing schema mode/export behavior from the approved source.
- `src/lib/api.ts`, `artifact-output.ts`, `artifact-safety.ts`, `use-generated-artifact.ts`, `generated-artifact-cache.ts` for transport, messages, delivery and state behavior.
- `src/lib/api-contract-change.ts`, `api-contract-change-contract.ts`, relevant shared `overview-change.ts` validation/authority hooks for preservation requirements. S4K was not reimplemented or retested.
- Read-only vendor documentation/source for independent index-capacity scrutiny and Mongo validator limits, cited above. Backend code was not assumed accessible or inspected.

**Only file added: `FRONTEND_DB_SCHEMA_FINAL_POLICY_ACK.md`.** No application/test/backend/migration code or flags/configuration was modified. No database, AI provider, application service, manual browser test, build or test suite was run. No commit, push, activation or deployment occurred. Deployment remains prohibited until all required universal editing and verification are complete and explicitly authorized. Stop for review.
