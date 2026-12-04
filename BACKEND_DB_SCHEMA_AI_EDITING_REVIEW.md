# DB Schema universal AI editing — backend contract review

2026-11-15. **Verdict: ACCEPTED WITH MODIFICATION, pending frontend acknowledgment
of identity and exporter policies below. Design review only; not implemented.**

The frontend handoff is now present and was read completely, including Section
11. This replaces the earlier missing-document assessment. Frontend source was
not assumed accessible: its UI/cache findings are attributed to that handoff,
not independently verified here.

Branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`; index empty.
Git status/diffs and applicable instruction locations were inspected. No
applicable ancestor/repository AGENTS.md was found. Existing S4I/S4J/S4K changes
were preserved. **Only this report was updated.** No tests/builds, database
operations, migrations, provider/service requests or browser checks were run.

## 1. Confirmed backend architecture and schema

S4H `activeView:"database"` edits `MapprSystem.dataModel`, not generated schemas.
`src/schema/mapprSystem.ts` contains entities with `{id,name,fields:[{name,type}]}`
and relations with `{from,to,type,label?}`. S4H's domain policy/projection is in
`src/services/changes/database.ts`; physical PK/FK/nullable/schema properties are
explicitly outside it. Its entity removal cleanup must not be reused as an
implicit generated-schema cascade.

The generated shapes match the frontend declarations:

```ts
type LogicalType = 'uuid'|'string'|'text'|'integer'|'bigint'|'decimal'
  |'boolean'|'datetime'|'date'|'json'|'enum';
type RelationalColumn = {
  name:string; type:LogicalType; nullable:boolean; primaryKey:boolean;
  references:{table:string;column:string}|null; enumValues:string[]|null;
};
type RelationalTable = {
  entityId:string; tableName:string; columns:RelationalColumn[];
};
type DocumentLogicalType = 'objectId'|'string'|'integer'|'bigint'|'decimal'
  |'boolean'|'datetime'|'date'|'object'|'array'|'enum';
type DocumentField = {
  name:string; type:DocumentLogicalType; required:boolean;
  enumValues:string[]|null;
  relation:{kind:'embed'|'reference';targetEntityId:string}|null;
};
type DocumentCollection = {
  entityId:string; collectionName:string; fields:DocumentField[];
};
```

Evidence: `src/schema/relationalSchema.ts`, `src/schema/documentSchema.ts`.
Nullable properties require explicit keys/nulls. The existing Zod objects do
not enforce nonblank names, uniqueness, PK consistency, enum/type consistency,
FK target validity or export-safe identifiers; generation parsing strips unknown
properties. Comments and prompts are not enforced constraints.

| Confirmed storage | Key/payload |
| --- | --- |
| `public.relational_schemas` | UUID row id, map_id, integer version, `tables` JSONB, created_at/updated_at; unique `(map_id,version)`. |
| `public.document_schemas` | Same envelope, `collections` JSONB; unique `(map_id,version)`. |
| `public.artifact_generations` | Immutable publication snapshots, kind/storage_key/origin, source revision, input/payload hashes, policy/generator, parent UUID and published_at. Both kinds already supported. |
| `public.map_change_proposals` / `public.map_versions` | Shared proposal JSONB, immutable receipts, base/applied revision references, proposal link and `change_metadata` JSONB. |

Evidence: `src/db/baseline/001_existing_schema.sql:107`,
`src/db/migrations/014_change_proposals.sql`,
`src/db/migrations/015_artifact_provenance.sql`. These are source definitions;
no live schema or existing record population was inspected.

## 2. Actual generation, tracked reads and export behavior

`src/routes/relationalSchema.ts` and `src/routes/documentSchema.ts` expose the
existing structured GET/POST routes. Generation captures canonical state,
reserves existing allowance, calls the shared AI infrastructure, then publishes
under the parent-map lock with usage and provenance in one transaction. Successful
POST remains HTTP 201 with the legacy record envelope. It overwrites that
version's payload; explicit regeneration is a replacement, not a lossless merge
of unknown metadata. Previous generation snapshots remain recoverable evidence.

`src/services/relationalSchema.ts` grounds AI tables to canonical entity IDs and
nulls references to removed table names, but does not validate referenced columns.
It then synthesizes many-to-many join tables. `entityId:joinName` at line 128 is
**not a canonical entity ID**. Join names use generated table names and `_link`
collision suffixes; self-joins use from_/to_ column prefixes. An explicitly
modeled junction can suppress synthesis. Composite keys produce multiple scalar
references, not a declared composite-FK object.

`src/services/documentSchema.ts` grounds collections, nulls relations to entities
without surviving collections, then adds bidirectional array references for
many-to-many relations. It recognizes explicit junction collections and handles
self-relations/name collisions. It creates no synthetic collection. Neither
generator enforces exactly one container per entity: duplicate AI entity IDs
survive grounding, while internal Maps select one for synthesis. Partial and
empty output also survive. **These permissive generation helpers are unsuitable
as editing validators: they silently filter/null/synthesize content.**

`src/app.ts` mounts `src/middleware/artifactReads.ts` before old GET/export
handlers. Actual tracked reads use `resolveArtifact` across version slots, not
the old route comments' current-version-only lookup. Explicit current GET uses
`?freshness=tracked`; missing is 404, stale is 409, and owner-only inspection uses
`?freshness=tracked&includeStale=true`. Generic freshness does not certify semantic
schema validity. Existing read/inspection behavior must remain broader than
strict editing eligibility.

SQL export: `/maps/:id/relational-schema/sql?dialect=postgres|mysql|sqlite`.
MongoDB export: `/maps/:id/document-schema/script`. Both render text inside a
READ ONLY / REPEATABLE READ S5 snapshot; nothing executes the output. All known
export URLs are guarded, including legacy URLs. The server emits current
revision, generation when present, and render fingerprint headers. They identify
the rendered snapshot, not a lease or a client-selected expected generation.
No If-Match/expected-head export precondition currently exists. Preserve optional
header handling in old clients and verification when headers are supplied; no
new mandatory request header is proposed.

## 3. Explicit Section 11 decisions

### A / Question 1 — storage and atomic publication: ACCEPTED WITH MODIFICATION

Accept the two existing stores, one R→R+1 Apply, unchanged `maps.data`, complete
history and durable receipt. S4K proves an application pattern for this in
`src/services/changes/engine.ts` (`applyApiContract`),
`src/services/changes/apiContractCommit.ts` and
`src/services/artifacts/provenance.ts` (`publishApiContractReview`). It is still
API-specific code, not an existing schema-edit capability.

Extend the shared engine with fixed mode-specific validators/projections and
publication participants. Do not reuse the API SQL/table/payload key blindly or
create a second lifecycle. New commit ordering remains map → proposal → selected
artifact rows, then counter/timestamp, unchanged canonical history, selected
artifact, new generation/attachment, inventory, saved receipt and applied state,
all in one transaction. Quota locks, when needed for Preview, are last. No
transaction/connection is retained during AI.

### B / Question 2 — identifiers and scope: ACCEPTED

| Boundary | Relational | Document |
| --- | --- | --- |
| activeView / artifactType | `relational_schema` | `document_schema` |
| selectedTarget | `null` | `null` |
| Operation collection | `relationalSchema.tables` | `documentSchema.collections` |
| Optional diff key / affectedSections | `relationalSchema` / `["relationalSchema"]` | `documentSchema` / `["documentSchema"]` |
| Apply record field | `relationalSchema` | `documentSchema` |
| Optional history events | `relationalSchemaEvents` | `documentSchemaEvents` |

One selected artifact per proposal. No SQL dialect, selected-container target,
mode conversion, counterpart edit or canonical change is implied. S4H's
`database` retains its existing meaning. `resolvePreviewHandler` in
`src/services/changes/overview.ts` currently has no schema descriptor; the current
availability gate/handler must not be mistaken for support for these identifiers.

### C / Question 3 — container identity: ACCEPTED WITH MODIFICATION

**Reject the assertion that every relational entityId is a unique canonical
binding.** Actual synthesized joins contradict it. Uniqueness is also not
enforced for either generated mode. A join ID can even collide with a different
canonical entity ID because synthesis reserves table names, not every canonical
ID. No existing records were queried to count such cases.

Smallest compatible proposed identity policy:

- Use exact, nonblank, unique `entityId` as the immutable **artifact container
  key**, never array position, display name, or frontend selection fallback.
- Document IDs must resolve uniquely to captured canonical entities.
- Relational IDs of existing captured tables may be canonical or unbound,
  including existing synthesized joins. Retain an unbound ID as an opaque
  read-only artifact key; do not pretend it identifies a canonical entity.
  Eligibility still requires verified fresh provenance and full domain validity.
  Surface unbound associations in review warnings.
- A new container may only bind an existing, uniquely identified canonical
  entity not already represented by that ID. Do not invent new IDs. New
  standalone/synthetic join creation is deferred; existing joins can be edited
  or explicitly removed. Regeneration remains an explicit alternative. Creating
  a canonical junction entity belongs to a separate S4H request.
- Duplicate/blank/ambiguous container IDs block editing with
  `invalid_base_artifact`; retain existing reads. Unique names are separately
  checked. A container name changes in place while entityId stays unchanged,
  including when the old join ID happens to equal its original name.

This preserves the proposed wire key without a migration. It requires frontend
acknowledgment that relational entityId is not always a canonical association.
**REQUIRES FURTHER DECISION** if new unbound/join containers or multiple containers
for one canonical entity must be created by AI: the proposed model has no safe
new stable identity for them. Do not silently add a composite key or UUID field.

### D / Question 4 — operations and diffs: ACCEPTED WITH MODIFICATION

Accept full-container `upsert_item` and `remove_item`, nested complete deltas,
server summaries, truthful changedFields and semantic no-op rejection. Proposed
ordering is stable surviving containers/fields, with new items appended in
operation/list order. Reorder-only operations are unsupported; authoritative
before/after ordering must be retained, never silently sorted for display.

Container rename preserves entityId. Field/column rename is explicit remove/add
in the complete list, with no inferred pairing. Deleting/renaming a referenced
target requires explicit updates/removals of every affected reference. Reject
the complete candidate if references dangle; no S4H-style hidden cascade.

Preserve unknown JSONB metadata at container and field/column identities. For
reference/relation objects, preserve extras when the referenced identity tuple
is unchanged: relational `(table,column)`, document `(kind,targetEntityId)`.
Retargeting replaces that relationship; old extras remain visible in before,
new declared relationship data appears in after. Removing/readding an item does
not infer extension transfer. Never let AI edit or inject unknown keys.

**Modification:** arbitrary record-root extension preservation cannot be promised.
The stores have fixed SQL columns, not a top-level JSON extension bag, and
`serializeArtifact` deliberately projects known fields. Preserve full raw source
records privately and all nested payload extras; server metadata changes only
as declared (new row/generation/version, preserved createdAt, new timestamps).
Any additional business SQL column would need explicit handling, not blind copy.

**REJECTED, with alternative:** lossless unknown-metadata carryover through
explicit AI regeneration is not existing behavior. Preserve old generation
snapshots and preserve extras through editing; regeneration remains replacement.
Do not change legacy generation semantics as a side effect of adding editing.

### E / Question 5 — domain/export rules: ACCEPTED WITH MODIFICATION

The exact proposed initial editing policy is in Section 4. Existing Zod validation
alone is insufficient. Export restrictions apply to editing bases and candidates,
without retroactively changing legacy reads/exports. A valid JSON payload or S5
fresh label is not evidence of safe, faithful SQL/MongoDB output.

### F / Question 6 — provenance, dependencies and races: ACCEPTED WITH MODIFICATION

Reuse S5 UUIDs, raw snapshots, `artifactIdentityToken`, `resolveArtifact`,
`lockArtifactRows`, registry fingerprints and verification. B3 capture and B4
publication/revalidation are currently hardcoded to API and need scoped extension.
Require non-null generation identity and verified freshness for editing only;
old sourceRevision/version may be fresh. Copy unchanged canonical-input identity,
create new `review_edit` lineage and verify a new exact payload hash at R+1.

**Mandatory new protection:** extend B1 revision/head CAS to both schema kinds
before enabling their Apply. Currently `captureArtifactSource` supplies headToken
only for API, and `publishArtifact` checks canonical revision/current head only
for API. Schemas have input fingerprint + same-slot CAS, which is insufficient.
An old schema generation at R can publish into slot R after an edit at R+1,
because dataModel is unchanged, and become the newest fresh tracked head.
See `src/services/artifacts/provenance.ts:84` and `:164`.

Use the same parent lock and exact generation/content identity across all slots,
not highest version, UUID ordering or input equality alone. Preserve existing
generation conflict codes and success envelopes. Generation UUID order is never
a commit authority. Proposed cross-mode outcomes:

- Any Apply/canonical write advancing R invalidates other pending proposals and
  captured generations at R, even when their selected payload was unchanged.
- Two different-mode regenerations at the same unchanged R may both publish,
  serialized by the map lock, if each own captured head/input still matches.
- Same-kind regeneration/review races have one authoritative winner; the loser
  conflicts. An unchanged counterpart can remain fresh at older sourceRevision.

`src/services/artifacts/registry.ts` fingerprints both schemas from dataModel;
API and README from full canonical data; ADR/env/deployment from techStack and
architecture. Schema artifact payloads are not fingerprint inputs to other kinds.
Do not invalidate the counterpart/API/README wholesale or regenerate anything.

`src/middleware/artifactReads.ts` and `src/services/readmeRender.ts` assemble
README with current optional-artifact availability flags, not copied SQL/schema
payloads. Its render fingerprint also records supporting generations/statuses.
Thus frontend assembled-README cache invalidation is compatible and should also
cover schema edits, but it does not mean the stored README became stale. Export
text is bound to the server's RR snapshot through actual metadata/headers, not
a lease between the frontend's reads. Keep its existing revalidation checks.

### G / Question 7 — history: ACCEPTED WITH MODIFICATION

Accept optional `relationalSchemaEvents` / `documentSchemaEvents`, the proposed
four-field event shape, complete immutable deltas, adjacent/wider behavior and
ascending `(from,to]`. Persist corresponding singular private metadata events
alongside recorded diff and publication generation/parent/version/source bindings,
as S4K already does for `apiContractEvent`.

`src/routes/diff.ts` currently queries only API event-bearing intermediate rows;
`src/services/apiContractHistory.ts` validates only API events. Extend both query
and typed validators for all three kinds without losing API/legacy results.
Historical validation must use each event row's canonical snapshot, captured
before/after and recorded bindings, never today's entities or latest artifact.
Adjacent comparisons include the selected schema diff plus its event array.
Wider comparisons include per-kind ordered events, no fabricated net artifact
delta. Preserve canonical endpoint diff; hasChanges is canonical changes OR any
event. Omit empty optional arrays/keys. `/versions` stays unchanged.

**Modification:** chronological order across separate arrays requires consumers
to merge by revision; JSON key order is not chronology. One-artifact proposals
must not create several artifact edit events at one revision. Mixed canonical,
API, relational and document intervals need explicit tests and the frontend
strict-history parser changes identified in its handoff. No reverse artifact
diff is proposed. Corruption fails closed with sanitized errors.

### H / Question 8 — errors, replay, quotas, gates and migrations: ACCEPTED WITH MODIFICATION

Reuse exact shared success/status/request and recovery semantics in Sections 5–6.
Existing 014/015 JSONB storage and artifact-kind enums support this design from
static inspection; no new migration is indicated for the recommended identity
policy. Real SQL, role/RLS, constraints and concurrency still need separately
authorized isolated verification. No live schema state was checked here.

Existing artifact error messages in `src/services/changes/errors.ts` say “API
contract.” Scope-neutral or safely scoped static messages are needed for schema
use; preserve codes/status/retry fields. Do not leak provider/internal evidence
or add unregistered error strings that fall through to generic 500.

## 4. Proposed stricter domain and legacy policies

These are **recommended new editing rules requiring acknowledgment**, not claims
that legacy generation/read/export already enforces them.

| Area | Existing evidence and proposed editing rule |
| --- | --- |
| Whole payload | Complete declared shapes/enums/booleans/null keys. Nonblank unique container IDs; unique generated names and per-container column/field names. Reject ambiguous canonical identities. Empty whole artifacts valid; no canonical coverage requirement or automatic synthesis. An emitted relational table must have columns. |
| SQL identifiers | `quoteIdentifier` (`src/services/relationalRender.ts:58`) wraps quotes/backticks without escaping delimiters. Proposed initial portable subset: ASCII `[A-Za-z_][A-Za-z0-9_]*`, preserve spelling, reject case-folded name collisions for cross-dialect export. No silent lowercasing. Exact dialect length/truncation limits need agreement before implementation; no existing schema bound can be cited. Supporting arbitrary quoted identifiers instead requires a separately reviewed escaping change. |
| PKs | Renderer emits all flagged columns as one composite PK; allows no PK and forces NOT NULL even if nullable=true. Proposed editing: at least one PK per emitted table; composite PK permitted; PK columns must explicitly have nullable=false. Do not normalize flags. Reject key types the supported exporters cannot faithfully support, including MySQL text/json keys without unsupported prefix/index features. No “exactly one PK” rule. |
| FKs | Exact final table/column target must exist uniquely. Require matching logical types (and compatible enum domains); no reliance on unknown unique metadata, which renderer ignores. Current shape expresses only one-column FKs, so initial targets must be a sole PK, not one component of a composite PK. Composite PK tables are otherwise valid. Generator-synthesized scalar references to composite keys may therefore be legacy-readable but edit-ineligible. |
| SQL cycles | Renderer omits FKs between members of its cyclicTables set and emits notes (`relationalRender.ts:162–189`). It also omits edges between different cyclic components because the set is global. Proposed initial edits reject multi-table reference cycles rather than approve a constraint that export drops; self-reference to a valid sole PK is representable. Lossless multi-table cycles require a separate renderer/model decision, not hidden omission. |
| Enums | Renderer emits CHECK/enum only when type=enum and enumValues is nonempty. Proposed editing: enum requires a nonempty array of distinct strings; non-enum requires null. Preserve order and literal values. null/[]/populated are never silently interchanged. SQL enum literals must be safe for the current quote routine (it doubles single quotes but not backslashes/control characters); reject unsafe literals or separately agree a renderer correction. Values must fit the existing varchar(255) enum mapping for SQL. No enum type/default/index additions. |
| Document naming | JSON.stringify safely quotes collection names/validator content, but names still need an explicit MongoDB-compatible policy. Recommend the same conservative ASCII name subset initially, without pretending SQL dialect/length rules are MongoDB rules. Reject the field name `__proto__`: `properties[key]=...` on an ordinary object (`src/services/documentRender.ts:54–59`) can silently omit it. Broader names/namespace limits need agreement, not normalization. |
| Document identity | Renderer maps literal id to _id; retain original JSON name. Reject an id/_id collision after this mapping. No implicit addition, forced required=true or conversion to ObjectId is supported by the stored model. Missing explicit identity is allowed. Custom identity types need an agreed MongoDB-compatible subset before implementation; conservative initial recommendation is objectId when an identity is present, not an assertion that legacy code requires it. |
| Document relations | Proposed: targetEntityId resolves exactly to a canonical entity. embed requires object/array; reference requires objectId/array. Reference targets must have one emitted collection and ObjectId-compatible identity (implicit identity is acceptable). Embed need not have a standalone emitted target collection. Object/array item shapes are not expressible. Self-relations/embed cycles are metadata, not recursive schema expansion. |
| Relation enforcement | `documentRender.ts` describes embeds/references, constrains bsonType, and supplies ObjectId items for reference arrays. It does not enforce target existence in a live DB, referential integrity, embedded shape or embed-array item schemas. Warnings must say so. Do not invent runtime constraints. |
| Unknown extensions | Preserve nested extras by acknowledged identities in raw source/delta/generation/receipt JSONB; no AI writes to extras. unique/default/defaultValue/index/nested-schema metadata remains read-only and is not promised as an exported constraint. Retarget/removal consequences must be visible in complete snapshots. |
| Legacy compatibility | Invalid/ambiguous/unsafe bases fail 409 invalid_base_artifact; candidates fail 422 change_not_valid (or unsupported_scope for unsupported scope). No filtering, nulling, PK repair, cascade, identifier normalization or schema regeneration. Keep old reads/inspection/current freshness/export behavior. No claim is made about the number of existing incompatible records. |

**REQUIRES FURTHER DECISION / explicit acknowledgment:** adopt the conservative
SQL/name/enum/key/cycle policies or authorize the minimal exporter corrections;
settle identifier length bounds and custom MongoDB identity types. This review
does not invent those as already-approved limits. Safe serialization checks do
not guarantee successful DDL under every engine version/collation/configuration.
No exported SQL/script is executed by the editing engine.

## 5. Proposed operations, diffs and endpoint contracts

No new endpoints. Existing strict request bodies remain:

```json
{"instruction":"Change the schema","context":{"activeView":"relational_schema","selectedTarget":null},"expectedBaseRevision":8}
```

POST `/maps/:id/changes/preview` requires Content-Type:application/json and fresh
UUID Idempotency-Key for an intentional new request. Document changes use
activeView=document_schema. POST `/maps/:id/changes/:proposalId/apply` body is
`{"approved":true,"expectedBaseRevision":8}`; Reject body is
`{"rejected":true,"expectedBaseRevision":8}`. No new Apply key/body payload.

```ts
type RelationalOperation =
  | {op:'upsert_item';collection:'relationalSchema.tables';value:RelationalTable}
  | {op:'remove_item';collection:'relationalSchema.tables';key:string};
type DocumentOperation =
  | {op:'upsert_item';collection:'documentSchema.collections';value:DocumentCollection}
  | {op:'remove_item';collection:'documentSchema.collections';key:string};
type Rows<T,K extends string> = {
  added:T[]; removed:T[];
  changed:{before:T;after:T;changedFields:K[]}[];
};
type RelationalDelta = {
  before:{tables:CompleteRelationalTable[]}; after:{tables:CompleteRelationalTable[]};
  tables:{
    added:CompleteRelationalTable[]; removed:CompleteRelationalTable[];
    changed:{before:CompleteRelationalTable;after:CompleteRelationalTable;
      changedFields:('tableName'|'columns')[];
      columns:Rows<CompleteRelationalColumn,'type'|'nullable'|'primaryKey'|'references'|'enumValues'>}[];
  };
};
type DocumentDelta = {
  before:{collections:CompleteDocumentCollection[]}; after:{collections:CompleteDocumentCollection[]};
  collections:{
    added:CompleteDocumentCollection[]; removed:CompleteDocumentCollection[];
    changed:{before:CompleteDocumentCollection;after:CompleteDocumentCollection;
      changedFields:('collectionName'|'fields')[];
      fields:Rows<CompleteDocumentField,'type'|'required'|'enumValues'|'relation'>}[];
  };
};
```

Complete* retains captured raw extras. Operations contain complete declared
values only. Stable identities mean entityId/name cannot appear in changedFields
of an in-place update. The frontend's declared-field ordering is accepted with
those impossible identity changes excluded. Comparisons ignore only container
and field collection order by unique keys. Enum arrays and arbitrary raw arrays
remain exact. Verify disjoint membership, no duplicate touched identities,
complete nested deltas, true changedFields and operation equivalence on server;
reject semantic no-ops and false/AI-authored diffs.

Proposed ready response is the unchanged shared complete v1 envelope: HTTP 201,
mapId/proposalId/status:ready/baseRevision R/context/createdAt/expiresAt,
server summary/nonempty operations, baseArtifact, warnings, full artifactImpacts,
affectedSections and complete canonical SystemDiff sections plus **only** the
selected schema delta. hasChanges=true; impact context is
`{asOfRevision:R+1,semantics:"proposed_revision_snapshot"}`. BaseArtifact is
`{artifactType:<selected kind>,version,generationId,sourceRevision}`. Source and
version can be older than R when verified fresh; generated empty payload is valid.

Proposed HTTP-200 Apply: contractVersion/mapId/proposalId/status:applied,
previousRevision R, revision/version R+1, appliedAt/summary, complete unchanged
`data:MapprSystem`, immutable reviewed diff, baseArtifact, affectedSections,
warnings, **one** selected record field (`relationalSchema` or `documentSchema`),
complete artifactFreshness and
`artifactFreshnessContext:{asOfRevision:R+1,semantics:"transaction_snapshot"}`.
Selected record retains normal mapId/version/tables-or-collections/createdAt/
updatedAt plus tracked sourceRevision/currentRevision/generationId/sourceFingerprint/
generatorVersion/publishedAt, nested freshness, isCurrent, inspectionOnly/readMode.
Commit requires fresh/inputs_unchanged, current/source/version R+1, new UUID,
tracked/current/non-inspection output from the actual S5 verifier. Inventory
uses top-level status/reason, unlike tracked nested freshness.

HTTP-200 Reject remains
`{contractVersion:1,mapId,proposalId,status:"rejected",baseRevision:R,rejectedAt}`.
It changes neither data/revision nor either artifact. No new mode-specific
receipt/recovery lifecycle or restoration feature is proposed.

## 6. Exact errors, access, idempotency and quotas to preserve

`src/app.ts`, `src/routes/changes.ts`, `src/schema/changeProposal.ts` and
`src/middleware/anonSession.ts`, `mapEditAuthorization.ts`, `mutationOrigin.ts`
provide established signed-owner authorization, JSON/body limits, Origin, CORS
and response metadata. Shared-link GETs stay readable; owner inspection remains
separate. Current DB Schema editing is unsupported, with availability gates
possibly rejecting before domain dispatch; this report does not enable it.

Retain `{error,message,requestId,retry,details}`, no raw evidence/provider output.

| HTTP | Codes | retry |
| --- | --- | --- |
| 400 / 401 / 403 / 404 | invalid_request / session_required / origin_not_allowed / not_found | none |
| 409 | artifact_not_ready, invalid_base_artifact | none |
| 409 | artifact_stale, artifact_conflict, revision_conflict | refresh_map |
| 409 | idempotency_key_reused, proposal_mismatch | none |
| 409 | preview_in_progress, proposal_not_ready | same_request |
| 409 | proposal_obsolete | new_preview |
| 410 | proposal_expired, proposal_rejected | new_preview |
| 413 | request_too_large | none |
| 422 | unsupported_scope | none |
| 422 | change_not_valid, no_changes | new_preview |
| 429 | daily_limit_exceeded, attempt_limit_exceeded | none |
| 502 | change_generation_failed | new_preview |
| 503 | capacity_exceeded, temporarily_unavailable | same_request |
| 503 | feature_disabled, revision_not_ready, preview_policy_not_configured | none |
| 504 / 500 | generation_timeout / internal_error | new_preview / same_request |

Only preview_in_progress currently sets Retry-After:2; quota errors do not require
it. Successful replays may set Idempotency-Replayed:true; correctness cannot
depend on that header. Tracked reads/exports and legacy generation retain their
separate error envelopes (`artifact_safety_not_ready`, invalid_dialect, etc.).
Keep generation-publication conflict codes distinct from proposal errors.

Same Preview key and normalized body returns original ready response/captured
base/timestamps without AI or recapture; changed body conflicts. Failure outcome
code/details replay, but HTTP requestId is per request. Pre-admission failures do
not create durable proposals. Preserve original retry identity across mode changes.

Apply replay follows current authorization and original proposal-base matching,
before expiry/current-revision/artifact checks, and returns the original persisted
receipt after later revisions/regeneration. No second publication/history/usage.
Uncertain results retry the original proposal/body. Reject matches original base,
replays original rejection and cannot overturn applied state; Apply cannot
overturn rejection. Both serialize on map/proposal locks.

Keep existing expiry nuance: default 900s from readiness; the generic TTL parser
is configurable but daily admission accepts only the current approved 900s policy.
Expired new Apply returns 410; immutable Preview replay can still say ready with
old expiry. Reject accepts a still-ready row even after its timestamp passes,
but not an already-expired terminal row. No new expiry behavior is inferred.

`src/services/changes/dailyAdmission.ts` uses existing overview_preview accounting
for all views. Ready consumes one shared success unit; failed generation releases
the hold and retains the attempt. Abandonment/expiry/rejection of ready output
does not refund. Apply/Reject/replay consume no additional unit. No payment policy
changes. `availability.ts` and `src/services/localBrowserTesting.ts` retain the
hosted interlock and existing three-view local allowlist.

## 7. Migration and verification implications

Static review of baseline/013/014/015/016 definitions indicates sufficient tables,
kinds, JSONB state and revision/history/generation FKs. Insert R+1 canonical history
before its generation source FK and applied-revision receipt reference. Preserve
unique proposal/history association and rollback every write-stage failure;
never commit partial publication with a conflict marker. An occupied R+1 slot
fails closed as in S4K, preserving unrelated old rows. Raw SQL JSONB projection
must also preserve deeper reference/relation extras and numeric extensions;
copying the API endpoint projection unchanged cannot do that.

No migration is indicated for existing-ID-only support. Approving a new durable
container UUID model would be a separate contract/storage decision, not an
assumption that migrations are necessary now. This review does not verify the
current database schema, privileges/RLS or installed migration state.

Existing S4K/B5 results are historical evidence, not tests rerun here. Separately
authorized isolated PostgreSQL verification must cover actual projection SQL,
JSONB numeric/extension preservation, FKs/role access, atomic receipt/generation
attachment, real row/advisory locks, both schema regeneration race winners,
cross-mode and API/canonical conflicts, Apply/Reject, timeout/deadlock rollback,
commit-acknowledgment recovery and mixed history. No existing database is an
acceptable substitute for that synthetic isolated test target.

## 8. Frontend acknowledgment and requirement reconciliation

| Frontend requirement group | Classification / outcome |
| --- | --- |
| Sections 1–4 UI/navigation/cache facts | Frontend-reported evidence only; preserve UI, both readers, display aliases, dialect choice and lifecycle. No backend source-access claim. |
| Section 5 one artifact / null target / separate S4H scope | ACCEPTED. |
| Section 5 every entityId canonical / no joins issue | REJECTED as a universal assertion; ACCEPTED WITH MODIFICATION using existing opaque relational keys, canonical-only additions and duplicate-base rejection. New synthetic IDs remain deferred. |
| Section 6 endpoints/envelopes/contexts | ACCEPTED as proposed extensions, not current schema support. |
| Section 7 complete nested deltas / comparison | ACCEPTED WITH MODIFICATION: identity changes are remove/add; no changedFields identity mutation; explicit ordering/extension policy above. |
| Section 8 integrity/export/legacy safeguards | ACCEPTED WITH MODIFICATION: acknowledge the stricter export subset and unresolved identifier/custom-ID policies. Existing JSON/S5 validation is not enough. |
| Section 8 preserve all unknown root metadata / generation carryover | ACCEPTED WITH MODIFICATION for nested edit preservation; REJECTED as a guarantee about arbitrary SQL columns or explicit regeneration replacement. Alternatives in D. |
| Section 9 races/provenance/impacts/history/recovery | ACCEPTED WITH MODIFICATION: schema CAS must be added; mixed-event query/readers extended; README cache is not persisted-artifact freshness. |
| Section 10 reuse frontend lifecycle / UI / export | ACCEPTED as future frontend work, with mode-specific evidence and generation-aware authority; no frontend implementation here. |
| Section 12 tests/fixtures including pre-Preview GET and canonical base | ACCEPTED as future implementation acceptance criteria. No DB Schema editing fixtures can honestly be supplied before implementation. Reuse the S4K fixture format and add renderer/mixed-history/mode cases. |

Before implementation, frontend must acknowledge:

1. The existing opaque relational join-ID policy, canonical-only additions, and
   no automatic new synthetic IDs. Decide separately if broader joins/projections
   must be created in the initial slice.
2. The exporter-compatible editing subset, especially single-column FK targets,
   cycles, enum/null/PK flags, identifier bounds/escaping and Mongo custom IDs.
   If those constraints are unacceptable, scope the exact renderer correction
   first rather than approving lossy or unsafe edits.
3. Strict history consumers must explicitly accept both new adjacent delta keys
   and optional event arrays, preserving mixed API/canonical behavior. Record-root
   and explicit regeneration preservation promises need the correction above.

No endpoint/discriminator renames are requested. Cross-mode canonical revision
conflicts and old immutable receipts must use the existing single owner/high-water
gate; retire artifact scopes, refetch tracked heads, and never seed current cache
from an old receipt. Refetch failure after verified commit remains applied success.

## 9. Smallest safe implementation sequence after agreement

1. Reconcile the acknowledgment points and freeze pure operation/delta/legacy
   policies. Do not activate anything as part of agreeing the design.
2. Extend the existing B1 publication guard to both schema kinds with focused
   offline same/cross-slot and cross-mode revision tests, preserving API behavior.
3. Add pure strict relational/document validators, raw-preserving candidate
   construction and nested server diffs; test exporter compatibility without
   executing output. Keep legacy generation grounding separate.
4. Extend the existing S4K descriptor/capture/Preview/atomic Apply/Reject path
   with fixed mode-specific participants, first relational then document. No
   parallel framework, canonical fields or new migrations by default.
5. Add immutable schema events and mixed-history validation/query support; deliver
   complete synthetic frontend fixtures including canonical/pre-Preview tracked
   bases, post-Apply reads, exports, errors, replay, races and rollback coverage.
6. Run focused offline regressions/TypeScript/build, then separately authorize
   isolated SQL/concurrency verification. Frontend integration follows the
   agreed contract and fixture evidence; deployment/activation still require all
   required views and explicit user authorization.

## 10. Inspected evidence and stop

Read `FRONTEND_DB_SCHEMA_AI_EDITING_HANDOFF.md` fully and reviewed the available
S4K B3/B4/B5 reports alongside their actual source. Relevant inspected files:

- Shapes/generation/export: `src/schema/relationalSchema.ts`,
  `src/schema/documentSchema.ts`, `src/services/relationalSchema.ts`,
  `src/services/documentSchema.ts`, `src/services/relationalRender.ts`,
  `src/services/documentRender.ts`, `src/routes/relationalSchema.ts`,
  `src/routes/documentSchema.ts`.
- Shared/canonical/artifact behavior: `src/schema/mapprSystem.ts`,
  `src/services/changes/database.ts`, `src/services/changes/engine.ts`,
  `src/services/changes/overview.ts`, `src/services/changes/artifacts.ts`,
  `src/services/changes/apiContractCommit.ts`, `src/services/artifacts/provenance.ts`,
  `src/services/artifacts/registry.ts`, `src/middleware/artifactReads.ts`,
  `src/services/readmeRender.ts`, `src/services/apiContractHistory.ts`,
  `src/routes/diff.ts`, `src/db/revisionTransaction.ts`.
- Existing access/error/quota/release evidence: `src/app.ts`,
  `src/routes/changes.ts`, `src/schema/changeProposal.ts`, owner/session/Origin
  middleware, `src/services/changes/errors.ts`,
  `src/services/changes/dailyAdmission.ts`, `src/services/dailyAdmission.ts`,
  `src/services/changes/availability.ts`, `src/services/localBrowserTesting.ts`.
- Storage definitions: `src/db/baseline/001_existing_schema.sql` and existing
  migrations 013–016; existing artifact/change/revision test conventions and
  `tests/fixtures/s4k-contract.json` as future fixture-format evidence.

Only `BACKEND_DB_SCHEMA_AI_EDITING_REVIEW.md` changed in this review. Source
findings above are static; no newly passing test or live-data result is claimed.
The missing-handoff blocker is resolved, but contract acknowledgment and scoped
implementation remain outstanding. Stop for review; no implementation began.
