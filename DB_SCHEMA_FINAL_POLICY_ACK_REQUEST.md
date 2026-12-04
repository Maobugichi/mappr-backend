# DB Schema final policy acknowledgment request — archived and answered

2026-11-16. **Answered; no acknowledgment request is outstanding.**
`FRONTEND_DB_SCHEMA_FINAL_POLICY_ACK.md` accepts five policies and accepts B-KEY
with its Section 3 limited-guarantee modification. Backend accepts that exact
replacement claim in the authoritative contract Section 12.B. Final status:
**FROZEN FOR IMPLEMENTATION CONTRACT**, policy/interface only; no code/native-test
completion or implementation/activation authorization follows.

The original question/status table below is historical evidence, not a new or
pending request. Current decisions supersede its earlier READY/pending labels.
Authoritative details: `MAPPR_DB_SCHEMA_RECONCILED_CONTRACT.md` §§11–12; evidence
and final bilateral status: `DB_SCHEMA_RECONCILIATION_DECISION_AUDIT.md` §9.

Accepted architecture/identities/lifecycle/raw metadata/mixed history remain
unchanged. No additional architecture review is requested. No code/tests,
database operations, migrations, feature flags or deployment were performed.

## Archived original recommendations/questions — answered, not to be reissued

| ID / status | Final policy | Difference from the last frontend ACK | Specific acceptance question |
| --- | --- | --- | --- |
| **B-NAME — READY** | Quoted, exact SQL names under PostgreSQL 17 UTF8/C; MySQL 8.4 Linux case-sensitive filesystem/lctn=0/InnoDB DYNAMIC/16-KiB/utf8mb4; SQLite 3.37+ UTF8/BINARY/FK ON. Valid nonempty BMP names ≤63 UTF-8 bytes, no NUL/trailing U+0009..000D/U+0020; no sqlite_ table prefix. Collision key is pinned MySQL 8.4.0 per-scalar **tolower** plus ASCII equivalence, not JS casing/accent folding. Bound native encoded table basenames as well. Deterministic generated symbols never truncate user names. | Replaces ASCII-only/48-byte table workaround; expands representable quoting/Unicode while retaining actual native restrictions. Linux/lctn=0 is the recommended initial MySQL profile; native verification is pending. Windows/lctn=1/2 are outside it. | Accept the exact §12.A profile, predicates, pinned comparison and generated symbols, including broader quoted names and explicit noncertification of other platforms? |
| **B-KEY — READY** | PK/declared supporting indexes ≤16 parts and ≤3072 worst-case bytes. Type charges: uuid144; string/enum1020; integer4; bigint8; decimal6; boolean1; datetime5; date3. text/json need absent prefix/expression capability and are rejected. Full single-column FK index unless PK begins with that column; ≤64 distinct secondary indexes. Composite source PKs retained; scalar FK targets must be sole-PK/type-compatible. | Supplies missing complete allowlist/byte algorithm. Does not add compound FKs, uniqueness inference, hidden prefix indexes or new model fields. | Accept §12.B's exact capacity algorithm and distinction between declared secondary index limits and native PK/optimizer extension storage? |
| **B-ENUM — READY; frontend acceptance pending** | Nonempty distinct exact domains; SQL label length 0–255 Unicode scalars, valid Unicode/no NUL, non-enum null. Byte-exact UTF-8 CHECKs preserve case/accent/trailing spaces and original array order. PK/FK collation and declared full varchar key width remain separate checks. | Replaces blanket quoting-workaround bans; decides equality/length precisely. No trim/case/accent/Unicode normalization or label sorting. | Accept exact byte membership and §12.C expressions/profile, including distinct `A/a`, composed/decomposed accents and trailing spaces, with separately tested PK/FK behavior? |
| **B-MONGO — READY; frontend acceptance pending** | With both fields, `_id` is effective identity and raw `id` ordinary; id-only aliases to _id; _id-only stays literal; neither inserts a field. Optional effective identity is scalar objectId initially. Preserve raw names/types/required flags; ordinary id uses normal types. Own-property construction and JSON.parse transport preserve __proto__ through the actual mongosh script. | Replaces both-name rejection and prototype-bug workaround. Does not widen custom effective identity types or modify stored names/flags. | Accept all four mapping cases, ObjectId subset, safe transport and coordinated labels/validators described below? |
| **B-MONGONAME — READY** | MongoDB8.0/FCV8.0, unsharded/simple collation, mongosh2.3+, ordinary selected user database with ≤63 UTF-8-byte name; collection≤191 bytes reserves namespace capacity. Exact case-sensitive names, native collection exclusions. Fields are nonempty valid Unicode/no NUL/no period/no leading dollar; interior dollar allowed. No SQL grammar/field cap. | Replaces conservative ASCII/proto ban with explicit native/script-validator capability boundaries. Dot/dollar-prefix **storage support is not $jsonSchema support**. | Accept §12.D's full database/collection/field predicate, unsharded budget and precise validator-specific dot/dollar exclusions? |
| **B-API — READY; frontend acceptance pending** | Existing proposed 422 artifact_not_exportable envelope, ten stable reasons, deterministic safe positional issues. Non-2xx never downloads/caches/promotes success. Fixed messages and safe unknown/non-JSON fallback; no automatic AI/regeneration. Existing S5/auth/stale behavior remains. | New additive export-error vocabulary and consumer handling; shared changes-route errors unchanged. Renderer fingerprint changes do not invalidate stored artifact provenance or require AI regeneration. | Accept §12.E's exact envelope/reasons, fallback rules and no-download/cache/AI behavior, with existing successful header/content checks preserved? |

## Precise high-impact details

SQL name validity uses UTF-8 bytes, not JavaScript length. MySQL excludes
supplementary identifier characters; Unicode enum **values** are different.
Reserved SQL words are escaped, not banned. The pinned collision map makes É/é
and K/Kelvin-sign collide but keeps e/é and ß/ss distinct, without normalization.
MySQL's encoded table-file basename plus `.ibd` must fit 255 bytes; its standard
path buffer also needs a compatible short target directory. These are explicit
profile limitations, not arbitrary ASCII restrictions. Quoted punctuation is
supported where those real capacities permit it. Opaque entityId keys have no
SQL naming rules.

Key checks use declared maximum widths, not sample values. For example, three
varchar parts plus bigint+integer use exactly 3072 bytes; replacing integer with
datetime uses 3073 and fails. Sixteen integer parts fit; seventeen fail. Composite
source joins remain supported. A scalar reference to one component of a composite
target still lacks a faithfully representable grouped-FK model.

Final B-KEY clarification: this arithmetic validates the selected MySQL InnoDB
declared-index profile and shared key/reference rules, not PostgreSQL B-tree
tuple capacity, SQLite record capacity or indexability of all possible values.
The exact frontend replacement claim is accepted verbatim in authoritative
Section 12.B. No arithmetic/composite support/type/constraint change is implied.

For each SQL label's UTF-8 bytes H, proposed CHECK is an IN comparison of:

| Dialect | Column operand | Label operand |
| --- | --- | --- |
| PostgreSQL UTF8 | pg_catalog.convert_to(quotedColumn,'UTF8') | pg_catalog.decode('H','hex') |
| MySQL utf8mb4 | CAST(quotedColumn AS BINARY) | X'H' |
| SQLite UTF8 | CAST(quotedColumn AS BLOB) | X'H' |

Columns remain text/varchar, not binary storage. Empty-string labels are valid;
empty domains are not. SQL labels may contain apostrophes, backslashes, newlines
or supplementary Unicode when valid and within bounds. MySQL enum key/target
columns use matching utf8mb4_0900_bin; PostgreSQL C and SQLite BINARY are the
selected comparison profiles. CHECK byte membership alone does not prove native
uniqueness/FK behavior or validate application input before SQL coercion.

Frontend Mongo display/validation must share the conditional mapping: raw `id`
gets “exports as _id” only without explicit `_id`. With both, label `_id` as
identity and `id` as ordinary. Apply the same mapping to output collision and
required-list checks, target identity eligibility, Preview/receipt readers and
full diff review. Operations/deltas retain **raw field names**; do not rename
keys, remove either field, force required or insert an identity field. Omitted
identity relies on Mongo's normal default generation, not newly enforced
ObjectId-only storage. Relationships remain descriptive except declared BSON
types/reference-array items; no live reference/embedded-shape enforcement exists.

The new 422 response shape remains:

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

For document errors dialect is null. Allowed codes: invalid_schema,
invalid_identifier, duplicate_identifier, invalid_reference,
unsupported_composite_reference, unsupported_key_type, key_limit_exceeded,
invalid_enum, unrepresentable_literal, constraint_name_exhausted. reason equals
the first deterministic issue; details never include private raw values.
Unexpected renderer bugs remain sanitized HTTP 500, not fabricated validation errors.

On 422 use the fixed message above even for unknown codes/malformed/non-JSON
bodies. Recognized codes may add local fixed labels. Other unknown/network
failures use “Export failed. Please try again.” Existing recognized S5/auth/stale
handlers retain priority. Check status before Blob/download/clipboard-success/
cache or fingerprint promotion; retain readable inspection state and proposals,
with no repair/regeneration/AI fallback. Success still needs normal content/header
checks. No new Retry-After or changes-envelope fields are introduced.

## Limitations and required evidence

No unspecified native-policy predicate remains intentionally open in these six
policies. **All six are bilaterally accepted, B-KEY with its limited-claim
modification; native verification remains pending.** The supported profiles exclude custom
engine limits, MySQL lctn=1/2 platforms and sharded Mongo namespaces. Complete
native row/BSON/command limits still apply; key/name predicates do not certify
arbitrary enormous schemas. Missing composite-FK/index-expression/unique models
and custom effective Mongo identity editing remain explicit deferred capabilities.
Mongo dot/dollar-prefix fields remain readable but cannot be faithfully approved
for this $jsonSchema export. No dropped constraint/property may be called success.

Future offline evidence: quoted/Unicode/name and encoded-file boundaries, pinned
comparator vectors, forced digest collisions, exact key arithmetic, generated
join fixtures, cycles/self-links and declaration counts, enum/metadata preservation,
all four Mongo mappings with both field orders/flags, JSON-string transport of
__proto__, exact errors/fallbacks and renderer-fingerprint-only changes.

Separately authorized isolated native evidence: PostgreSQL/MySQL/SQLite imports
and PK/FK/CHECK introspection/enforcement; key limits and byte-exact stored enum
values under approved profiles; Mongo8/mongosh executed-script validator/BSON
transport and real validation, 191-byte namespace boundaries and dot/dollar cases.
Separate PostgreSQL small/large, incompressible/compressible composite indexed-value
tests and SQLite record/index capacities must not be inferred from MySQL's byte
sum. Isolated PostgreSQL transaction/race/rollback/replay and mixed-history tests are
also required later. Source inspection/mocks do not substitute for these tests.

The frontend has answered the six IDs; backend acceptance of the B-KEY modification
closes the remaining policy disagreement. Do not request another six-policy ACK.
Implementation needs its own stage instruction; this answered record creates no
new frontend work authorization and does not replace the required fixtures/tests.

SQL/Mongo/error/CAS/validation/Preview/Apply/history remain separate stages.
**Cross-version CAS for BOTH schema generators must precede enabling DB Schema
Preview/Apply.** All existing release gates remain. No implementation begins from
this document; stop for review.
