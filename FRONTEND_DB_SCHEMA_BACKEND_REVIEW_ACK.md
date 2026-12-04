# DB Schema backend review — frontend acknowledgment

2026-11-15. **Overall verdict: ACCEPTED WITH MODIFICATION. One targeted reconciliation pass is needed before contract freeze.** The architecture, existing opaque relational keys, shared lifecycle, S5 protections and mixed history design are compatible with the frontend. Numeric identifier bounds, exact exporter allowlists/literal rules and the initial MongoDB identity subset still need backend acknowledgment. None of these recommendations is represented as already agreed or implemented.

This is documentation only. Both `FRONTEND_DB_SCHEMA_AI_EDITING_HANDOFF.md` and `BACKEND_DB_SCHEMA_AI_EDITING_REVIEW.md` were read completely. Backend findings below are attributed to the transferred review, particularly Sections 2–4; backend source and live records were not accessed. The backend review supersedes the original handoff's conditional canonical-only assumption about existing relational IDs and its overbroad metadata-preservation wording.

## 1. Accepted architecture

**ACCEPTED** for future integration, without enabling schema editing:

| Boundary | Relational | Document |
| --- | --- | --- |
| Existing workspace navigation | `database-schema` | `database-schema` |
| Backend context / artifact type | `relational_schema` | `document_schema` |
| Selected target | `null` | `null` |
| Operation collection | `relationalSchema.tables` | `documentSchema.collections` |
| Optional diff / affected section | `relationalSchema` / `['relationalSchema']` | `documentSchema` / `['documentSchema']` |
| Separate Apply record field | `relationalSchema` | `documentSchema` |
| Optional historical events | `relationalSchemaEvents` | `documentSchemaEvents` |

One whole selected artifact per proposal; table/collection selection is presentation state. SQL export dialect is not write context. Reuse existing Preview → explicit Apply/Reject endpoints, contract-v1 envelopes, original UUID/body/proposal identity, immutable generation/content bindings and original expiry. Accept R→R+1 publication with complete authoritative **unchanged** `MapprSystem`, a new selected artifact publication, both artifact snapshot contexts and full inventory metadata. Keep receipt replay, uncertain-outcome recovery, authorization/quota handling and the canonical owner's high-water protection.

S4H `activeView:'database'` continues to edit canonical `dataModel`. Schema editing does not alter canonical entities/relations, execute SQL, migrate a database, convert modes or regenerate a counterpart. Current frontend contexts/validators do not yet implement the two schema scopes; compatibility means a safe additive integration path, not present support.

## 2. Explicit decisions on the eight acknowledgment items

| Item | Decision | Initial-scope outcome |
| --- | --- | --- |
| 1. Existing opaque join IDs; deferred synthetic additions | **ACCEPTED** | Existing unique relational keys may be opaque/unbound. Keep them immutable; edit/remove existing joins. New containers require unused uniquely resolved canonical entity IDs. No new synthetic IDs. |
| 2. SQL grammar and maximum lengths | **ACCEPTED WITH MODIFICATION** | Accept the ASCII subset and scoped case-fold collision rejection. Recommend table names ≤48 ASCII bytes and column names ≤63 ASCII bytes, plus derived-name checks and SQLite reserved-prefix exclusion. Bounds remain pending backend agreement. |
| 3. PK/FK/cycle/enum restrictions | **ACCEPTED WITH MODIFICATION** | Accept conservative restrictions, including valid composite PKs and sole-PK FK targets. Freeze an exact key-type allowlist, enum literal grammar/length metric and self-reference rendering evidence before implementation. |
| 4. MongoDB naming, id/_id and custom identity types | **ACCEPTED WITH MODIFICATION** | Accept the naming/alias/relationship safeguards. Recommend optional implicit identity or a scalar explicit `objectId` identity initially; defer custom identity types pending backend agreement. |
| 5. Conservative validation versus renderer corrections | **ACCEPTED** | Choose a clearly disclosed conservative editing subset initially. No lossy approval or renderer expansion is authorized by this acknowledgment. Broader support requires a separate narrow backend review. |
| 6. Generator outputs failing eligibility | **ACCEPTED WITH MODIFICATION** | Accept that fresh generated output can be readable but edit-ineligible. Require specific feedback and representative fixtures; do not claim all generated schemas satisfy editing rules or infer prevalence without data. |
| 7. Nested metadata and regeneration replacement | **ACCEPTED** | Preserve nested extras through editing by the agreed identities. Do not promise arbitrary SQL-column round trips or lossless explicit regeneration. |
| 8. Mixed history and parser compatibility | **ACCEPTED** | Accept all three event arrays plus canonical diffs, chronological merging and ascending semantics. Explicit additive parser/caller/reader changes remain necessary. |

New unbound/synthetic creation, composite-FK modeling, unsupported custom MongoDB identities and lossy cycle approval are **BLOCKED for this initial scope**, rather than silently enabled. This does not block the acknowledged conservative architecture.

## 3. Relational identity policy and UI compatibility

Exact, nonblank, unique, case-sensitive `entityId` is an **artifact container key**. Existing relational keys need not resolve to canonical entities. The backend review confirms generated joins can use synthetic keys and can even collide with an unrelated canonical entity's spelling. Therefore canonical membership alone must not be treated as proof of origin/association. Preserve existing keys verbatim, never rename one when its table name changes, and never remap an existing join to a canonical entity.

New relational tables can use an existing uniquely identified canonical entity only when that artifact key is not already occupied. A canonical-ID spelling already occupied by an opaque table is not a free key; no automatic reassignment is allowed. Document collection keys must resolve uniquely to canonical entities. Duplicate/blank/ambiguous artifact identities block editing with `invalid_base_artifact`, while existing reads and selection remain available.

`SchemaExplorer` already retains selection by unique `(entityId,name)`, then unique entityId, then unique name, then first entry. Thus an existing join remains selectable after a table-name update using its stable artifact key. Its fallback/name/index behavior must remain **display-only**, never become validator/write identity. Relational FK navigation resolves exact table/column names; renames require explicit reference edits. Field identity stays exact name; remove/add expresses field renaming without inferred pairing or metadata transfer.

Complete diff review must display the literal container key and full definitions, including existing opaque keys, and surface backend association warnings. The present “Entity” label beside every schema key must not be used as evidence of canonical identity; future relational review should use neutral “Schema key” wording or show a canonical association only when supported by server evidence. This is a text/meaning correction for future integration, not a layout redesign. No UI change was made here.

## 4. Export-safe policy decisions

### SQL names and proposed numeric bounds

Accept `[A-Za-z_][A-Za-z0-9_]*`, exact spelling preservation and rejection of ASCII case-fold collisions among table names and among columns **within the same table**. The same column name across different tables is valid. References still resolve to exact saved names; do not lowercase them or compare opaque entity keys using SQL name rules. Keep quoting existing identifiers.

**Recommendation awaiting backend acknowledgment:** use a maximum of **48 ASCII characters/bytes for table names** and **63 for column names**. PostgreSQL's standard build limits identifiers to 63 bytes; MySQL permits 64 characters for table/column names, but its automatically derived FK/CHECK constraint names can exceed that limit when a table name is already near it. The shorter table cap deliberately reserves 16 characters of MySQL headroom. These are proposed product limits, not existing Mappr limits or a standalone proof that every derived name fits. [PostgreSQL identifier rules](https://www.postgresql.org/docs/current/sql-syntax-lexical.html#SQL-SYNTAX-IDENTIFIERS), [MySQL identifier limits and generated constraint names](https://dev.mysql.com/doc/refman/8.4/en/identifier-length.html).

SQLite's published limits do not establish a smaller named-identifier cap for this recommendation. Rejecting reserved `sqlite_` table-name prefixes must be part of the portable subset even though the regex alone permits them; apply this conservatively case-insensitively. These recommendations cover standard supported builds, not arbitrarily reduced/custom engine limits. [SQLite limits](https://sqlite.org/limits.html), [SQLite CREATE TABLE reserved names](https://www.sqlite.org/lang_createtable.html).

Backend must confirm actual exporter/server-derived constraint naming and validate resulting names for length/collision before accepting the proposed bounds. If 48 bytes is insufficient for its actual derivation, lower the bound or propose a separately reviewed naming correction; never truncate accepted names silently. Boundary fixtures must include the longest allowed names with FK/CHECK constraints. No arbitrary bound is imposed on opaque entity IDs, and SQL limits are not automatically MongoDB limits.

### Keys, references and cycles

Accept at least one PK per emitted relational table as a **new editing eligibility rule**, not as an existing read/generation guarantee. Composite PKs are allowed; every flagged key column must explicitly have `nullable:false`. Reject inconsistent input instead of relying on the renderer to force NOT NULL. Reject unsupported exporter key types, including the review's MySQL text/json examples. Backend must publish the complete accepted key-type list rather than leave “including” as the only implementable definition; no prefix-index feature is requested.

Each FK is a scalar `{table,column}`. Accept only a unique exact target whose **entire PK consists of that single target column**, with compatible declared types/enum domains. Unknown `unique` metadata does not make a non-PK or composite-key component a supported target. A referencing join table may itself have a composite PK; that does not prevent its separate FK columns from targeting valid sole-PK tables. A target with a composite PK cannot be approximated by independent scalar references. Supporting that requires a model/renderer contract change, not a frontend relaxation.

Accept rejection of multi-table FK cycles because the transferred review reports constraint omission and a global cyclic-table set. Accept a valid sole-PK self-reference only with a renderer fixture proving that FK is retained; do not classify all self-relations as multi-table cycles. Do not remove constraints in Preview or describe an omitted FK as applied. A future cycle correction must preserve constraints across all supported dialects and receive separate backend review; no assumed universal ALTER TABLE solution is requested.

### Enums and literal safety

Accept `type:'enum'` requiring a nonempty array of distinct strings, and non-enum columns/fields requiring `enumValues:null`. Preserve exact labels/order; never convert null/empty arrays, trim values, collapse duplicates or sort enum values. This tightens editing, not legacy reads.

For SQL, backend must freeze the literal safety predicate and the length metric for its reported varchar(255) mapping. Recommended minimum restriction: reject backslashes/control characters and invalid string encodings that current quoting cannot represent faithfully; retain ordinary single quotes only when the existing doubling routine is verified in all exported dialects. Do not invent an enum/default schema or claim arbitrary literals are safe. Add exact fixtures for single quotes, backslashes, newlines/NUL, Unicode length boundaries and duplicate/order cases. Until acknowledged, these literal details are not a settled shared validator contract.

### MongoDB

Accept the proposed conservative ASCII collection/field grammar and rejection of the exact field name `__proto__` given the reviewed ordinary-object construction bug. Do not assume SQL length or case-fold rules apply to MongoDB fields. Reject collisions **after** the renderer's literal `id`→`_id` mapping, while preserving raw JSON names. A single `id` and a single literal `_id` are alternative identities, not interchangeable write keys. Names differing only in case are not silently normalized.

Accept no implicit field insertion, forced required=true, or conversion to ObjectId. **Recommend for backend acknowledgment:** allow no explicit identity, or exactly one scalar identity field (`id` or `_id`) of declared type `objectId`, with the actual required flag unchanged. Defer string/integer/other custom identity types for this slice; this is a product/export restriction, not a claim that MongoDB itself only supports ObjectId identities. Existing custom-ID schemas remain readable but edit-ineligible under this recommendation. Do not promise conversions or fixes through regeneration.

Accept reference fields of `objectId` or array, targeting one emitted collection with compatible implicit/explicit ObjectId identity. Generated reference arrays are representable as ObjectId items according to the backend review. Accept embed fields of object/array with a unique canonical target even without a separately emitted target collection. Self-embed and embed cycles remain descriptive metadata; no recursive field schema is invented. Review must state that export does not enforce live target existence/referential integrity or express embedded/item shapes absent from this model.

### Metadata

Accept nested raw JSON preservation at stable container/field identities. Preserve extras inside a relational `(table,column)` reference or document `(kind,targetEntityId)` relation only while that tuple is unchanged. Retargeting is replacement: old extras remain in before, new declared relationship appears in after. Removed/readded items do not receive guessed extension transfer. AI may not inject/edit unknown keys; complete deltas and receipts must expose removals and preserve unrelated extras/array order.

Accept correction of the original handoff: arbitrary record-root SQL columns are not an extension bag and cannot be promised through serializers that project a fixed record. Keep actual exposed metadata truthful and retain raw private evidence as described by the backend. Explicit regeneration remains replacement and may strip unknown nested metadata under existing generation parsing. Preserve historical generation evidence; do not imply a restoration UI, lossless regeneration or export support for read-only unique/default/index/nested metadata.

## 5. Representative generated-schema eligibility

These are conditional classifications from the transferred backend source review plus frontend shape inspection. No saved population, new schema fixtures or executing renderer results were supplied/queried here. “Eligible” always also requires fresh verified generation evidence, unambiguous identity and all other adopted rules. One failing table/collection makes the **whole selected artifact** edit-ineligible initially.

| Representative case | Classification | Reason / capability consequence |
| --- | --- | --- |
| Existing many-to-many join with unique opaque key, valid nonnullable composite PK and scalar FKs to sole-PK parents | **Eligible for editing under the proposed policy** | Composite source PK is supported; opaque ID is retained. Edit/remove is allowed; new synthetic joins are deferred. |
| Unexamined generator-produced join | **Unclear without backend evidence** | Generation does not guarantee all flags, types, IDs, names and targets meet strict policy. The join's mere existence/S5 freshness is insufficient. |
| Composite PK table with no unsupported inbound target references | **Eligible for editing under the proposed policy** | Composite keys are permitted; all key columns must satisfy flags/type policy. |
| Scalar references to components of a composite target PK, including joins synthesized for such parents | **Readable but edit-ineligible** | Current shape cannot encode/validate a faithful composite FK. This is a concrete generator capability risk reported by backend review. |
| Sole-PK self-reference with compatible types | **Eligible for editing under the proposed policy**, subject to explicit renderer evidence | Backend review says representable; fixture must prove retention. A sole-column reference to a composite self-PK is ineligible. |
| Multi-table cycle, or a larger artifact containing any such cycle | **Readable but edit-ineligible** | Current exporter may omit intended constraints. Even unrelated requested edits cannot silently waive the invalid base. |
| Existing unique unbound relational key | **Eligible for editing under the proposed policy** | Missing canonical association alone is allowed for a captured relational table; all other rules apply and association must not be asserted. |
| Blank/duplicate artifact key, ambiguous canonical document binding, duplicate/case-colliding SQL names | **Readable but edit-ineligible** | Display fallbacks cannot create write identity. Missing canonical document bindings are also ineligible. |
| Existing relational opaque key whose spelling matches an unrelated canonical ID | **Eligible as an opaque captured key**, if otherwise unambiguous | Never infer canonical origin merely from string equality. It still occupies that key and prevents an addition reusing it. |
| Single document `id` or `_id` of scalar objectId type, or omitted explicit identity | **Eligible under the recommended ObjectId subset** | Preserve raw name/required flag; omitted identity is allowed. Final custom-ID policy still requires acknowledgment. |
| Document containing both `id` and `_id`, or field `__proto__` | **Readable but edit-ineligible** | Rendered name collision or prototype-based omission. No silent renaming/deletion. |
| String/integer/other explicit identity | **Readable but edit-ineligible under the recommended initial subset** | Custom types are deferred, not globally invalid MongoDB. Current generator frequency is unknown. |
| Generated objectId relation / many-to-many reference array with unique canonical binding and one compatible target collection | **Eligible for editing under the proposed policy** | Actual declared array/reference shape is supported; no live FK guarantee. |
| Reference to an absent/duplicate target collection or incompatible custom target identity | **Readable but edit-ineligible** | Do not redirect to the wrong collection or rewrite target identity. |
| Embed to a canonical entity without an emitted target collection; self/embed cycles | **Eligible for editing under the proposed policy** | Metadata only; no recursive shape enforcement claimed. Ambiguous/missing canonical target remains ineligible. |
| Fresh generated `{tables:[]}` / `{collections:[]}` | **Eligible for editing under the proposed policy** | No coverage requirement or automatic synthesis. An emitted empty relational table is ineligible; empty document field policy follows the agreed model. |
| Emitted relational table with no PK, nullable PK, unsafe enum/name or exporter-unsupported key type | **Readable but edit-ineligible** | Existing permissive generation can admit these; actual prevalence requires representative backend fixtures/data evidence. |

**Recommended initial choice:** conservative validation with precise safe feedback identifying the affected table/field and reason through existing error message/details. Keep reading, inspection and existing export workflows intact; do not downgrade ordinary S5 status just because editing is unsupported. Explain that verified freshness and editing eligibility are separate. Do not claim that Regenerate will fix the issue: current generators can reproduce it. Any corrective AI proposal from an invalid base, automatic PK repair, FK removal or canonical rewrite would be a separate unagreed capability.

Existing synthetic joins, scalar-to-composite references and generated bidirectional references make this a real scope/product risk, not merely a theoretical malformed-input case. Review fixtures must demonstrate both accepted and rejected generator outputs before describing universal editing as working for all schema shapes. No population percentages are asserted.

## 6. Concurrency, provenance, exports and recovery — ACCEPTED

Backend B1-style **cross-version canonical revision plus artifact-head/content CAS is mandatory for both generators** before schema editing is enabled. The review reports only same-slot/input-fingerprint protection today. A generation captured at R must not supersede a committed R+1 edit by later publishing into an older slot. Frontend locks cannot fix that race.

Accept the review's cross-mode outcomes: Apply/canonical R advancement obsoletes R-based captures; different-mode regeneration may both publish at unchanged R when each own head remains valid; same-kind races have one authoritative winner. Do not choose head by UUID sort, maximum slot or input hash alone.

Frontend integration will capture a verified current tracked artifact and preserve its exact binding/payload separately from canonical state. Older sourceRevision/version is valid when verified fresh; no relabeling to R. Recheck provenance/head before new approval, coordinate generation/pending/uncertain actions across both readers, and retain original request/proposal identities across mode changes. Keep Generate available for missing/unsafe completed reads, following S4K F3's correction.

Validate Apply before advancing the shared owner through the high-water gate; preserve exact unchanged canonical values, both context objects and complete inventory metadata. Refetch canonical and relevant tracked heads after success/conflict. Never install proposal/inspection/receipt data as the current artifact. An old replay can confirm its original transaction but cannot overwrite a newer generation or canonical revision. Confirmed commit plus refetch failure remains applied success with refresh required; uncertain commit retries the same proposal/body.

Keep current-only SQL/MongoDB exports and before/after tracked-read, scope/epoch and supplied-header checks. Export header identity is an RR snapshot, not an If-Match lease or a newly required request header. Accept backend evidence that schema payloads are not persisted freshness inputs of the other artifacts; do not invalidate counterpart/API/README wholesale. Assembled README cache coordination still needs refresh because optional availability/render support can change; that is distinct from stored README freshness and automatic regeneration.

## 7. Mixed history — ACCEPTED; additive frontend work required

Accept `apiContractEvents`, `relationalSchemaEvents`, `documentSchemaEvents` plus canonical diffs. Each recorded event retains `{revision,proposalId,baseArtifact,diff}` and complete immutable snapshots. Accept ascending `(from,to]`, adjacent matching artifact diffs, wider per-kind event lists without a fabricated net diff, omitted empty optional fields, and no reverse artifact synthesis. Merge event presentation by numeric revision, not JSON property/array concatenation order. A one-artifact proposal yields only one artifact edit event at its revision; duplicate/conflicting events must fail validation.

Smallest safe changes after backend support, **not implemented now**:

1. Extend artifact-boundary `DiffResult`/`HistoricalSystemDiff` types and the existing history adapter to the two schema deltas/event arrays. Extract all recognized artifact delta keys before validating the remaining canonical shape; today's API-only strict parser would reject new adjacent keys.
2. Validate each optional array's kind/binding, exact range, ascending revision/proposal uniqueness, complete domain delta and adjacent matching key. Preserve legacy canonical/API results and all supplied event payloads; do not validate historical bindings against today's canonical entities or reconstruct from today's schema.
3. Keep existing ascending request normalization. Forward both new arrays through Architecture's existing shared history caller. No new history endpoint or parallel history controller is needed.
4. Extend `DiffView` with a read-only tagged projection of the three event arrays, sorted by revision without mutating returned arrays, rendering the existing API reader or a complete schema reader for each event. Avoid duplicate adjacent delta/event rendering. Include all artifact domains in change detection so schema-only intervals never appear blank or say “No differences.” Retain current canonical sections/layout.
5. Test mixed ordering, canonical plus artifact changes, adjacent/wider, legacy/omitted arrays, corruption/duplicates and historical generations separated by regeneration. Public before/after event content remains recorded evidence, not current-export authority.

## 8. Remaining backend decisions and contract freeze

One targeted reconciliation pass should explicitly settle:

1. Accept/revise **48-byte table / 63-byte column** recommendations, actual derived constraint-name handling and collision scopes; include `sqlite_` exclusion. These numbers have not been agreed by the backend.
2. Supply the exact PK/FK type allowlist and enum compatibility/literal/length predicates consistent with all three existing exporters. Prove sole-PK self-reference retention and valid composite source-PK joins in fixtures. No renderer normalization or omitted FK is acceptable.
3. Accept/revise optional implicit identity plus explicit scalar ObjectId-only identity initially, preserving required flags; custom identities deferred. Freeze Mongo name/namespace bounds based on actual supported export context without importing SQL length rules.
4. Confirm opaque-key warnings do not assert canonical association from membership alone, including synthetic/canonical spelling collisions. Confirm all ineligible-base feedback preserves reads and does not promise automatic repair/regeneration success.
5. Confirm representative generator outputs and mixed-history/CAS tests accompany implementation evidence. The selected conservative limitation is acceptable; whether future wider support is a product priority remains a separate decision.

Architecture, identity policy, nested metadata policy, common lifecycle/error/quota semantics and mixed event design are acknowledged. **The complete validation contract is not ready to freeze until the three pure-policy details above are explicit.** No extra backend architecture audit or broad renderer refactor is requested. Broader quoted identifiers, custom identity types, composite FKs and lossless cycles can remain deferred without blocking the conservative slice once its exact rules are reconciled.

## 9. Frontend and fixture implications after reconciliation

Reuse the existing shared controller hooks, canonical owner, composer/action buttons, immutable attempt evidence and S5 hooks, with scoped relational/document validators and one selected artifact per proposal. Keep mode-local attempts/reviews across tab changes and coordinate the two mounted generation readers. Full review must show opaque keys, before/after definitions, nested field diffs, relationship changes, warnings, contexts and expiry. Semantic comparison may ignore only keyed container/field ordering, while preserving enum order, raw extras, literal values and authoritative ordering. No weakening of S4K or S4H validation is needed.

Required backend fixture additions, using the established S4K synthetic HTTP format:

- Coherent canonical and **pre-Preview tracked** bases for both modes, complete nested Preview/Apply/Reject, full inventory/contexts, postcommit reads, generated-empty and old-source-fresh cases.
- Existing opaque joins, canonical-spelling collision, rename with stable opaque key, explicit removal, disallowed new synthetic additions, duplicate keys, canonical-only additions and document binding failures.
- Composite source PK/sole-PK parent success; scalar-to-composite target failure; self-reference success; multi-table cycles (including multiple cyclic components) failing without hidden constraint loss; no-PK/nullable-PK/type failures.
- Identifier boundaries/overflow, case collisions, SQLite prefix and longest MySQL generated constraint names; enum null/empty/type/duplicate/order/quote/backslash/control/length cases with all three output dialects.
- `id`, `_id`, alias collision, missing explicit identity, optional ObjectId identity, rejected custom types, `__proto__`, reference arrays, absent/ambiguous/incompatible reference targets, embed without emitted collection and metadata-only self/embed cycles.
- Deep metadata preservation, relationship retarget replacement, remove/add semantics, raw numbers/arrays, fixed root serialization and explicit regeneration replacement expectations.
- Same/cross-slot and cross-mode generation races, original replay/expiry/Reject, lost commit, R+1 unchanged canonical values, newer canonical/generation protection, postcommit read failure, current-only exports and original actual quota/error/header behavior.
- Adjacent schema-only and mixed wider API/relational/document/canonical history, event chronology independent of JSON order, omitted optional arrays, legacy results and corrupt/conflicting history rejection.

These are acceptance requirements for future work, not tests run or backend implementation claims. Native PostgreSQL transaction/JSONB/concurrency verification and real browser verification remain separately required before activation under the existing project gates.

## 10. Inspection and preservation record

Frontend branch: `main`; existing tracked and untracked work remains intact. Sources inspected in this reconciliation:

- `AGENTS.md`, `CLAUDE.md`; both complete handoff/review documents named above.
- `src/components/DatabaseSchemaView.tsx`, `RelationalSchemaView.tsx`, `DocumentSchemaView.tsx`, `SchemaExplorer.tsx`, relevant `MapWorkSpace.tsx` integration.
- `src/lib/api.ts`, `change-protocol.ts`, `overview-change.ts`, `api-contract-change.ts`, `api-contract-change-contract.ts`.
- `src/lib/artifact-safety.ts`, `artifact-output.ts`, `use-generated-artifact.ts`, `generated-artifact-cache.ts`, `tracked-artifact-cache.ts`, `artifact-workspace.tsx`.
- `src/lib/api-contract-history.ts`, `src/components/DiffView.tsx`, Architecture's history caller.

Read-only vendor documentation was consulted solely for identifier-limit/reserved-name reasoning and cited above. No application service, AI provider, backend repository or database was contacted. No application/test/backend/migration code, flags or configuration was changed, and no builds/tests/browser checks were run. No commit, push, activation or deployment occurred.

**Only file added: `FRONTEND_DB_SCHEMA_BACKEND_REVIEW_ACK.md`.** The original handoff/backend review are preserved as historical proposals/evidence; this acknowledgment records the corrections. Stop for backend reconciliation and user review; do not begin implementation. Deployment remains prohibited until universal editing is complete, verified and explicitly authorized.
