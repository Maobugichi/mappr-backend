# DB Schema AI editing — frontend investigation and proposed backend handoff

2026-11-15. **Investigation only. No DB Schema AI editing has been implemented or enabled.** Branch `main` contains existing uncommitted S4H/S4I/S4J, S5 and S4K F1–F3 work; it was preserved. This document is the only file created by this task. No backend repository, database or live service was accessed. Backend Codex must acknowledge or reconcile the proposed contract before implementation.

Sections 1–4 describe confirmed frontend code. Sections 5–10 propose additions, not existing backend behavior. Section 11 lists decisions that remain open. S4K is an implemented architectural reference, not evidence that schema editing is supported by the backend.

## 1. Confirmed frontend architecture and evidence

| Inspected source | Responsibility / finding |
| --- | --- |
| `AGENTS.md`, `CLAUDE.md` | Applicable project instructions. |
| `src/components/MapWorkSpace.tsx`, `WorkspaceTabs.tsx` | Navigation ID `database-schema`, label DB Schema. One canonical owner plus the seven completed editing scopes. DB Schema currently mounts only `DatabaseSchemaView`, without a change controller/composer. |
| `DatabaseSchemaView.tsx` | Relational/document selection and actual mode availability. Both readers stay mounted while this tab is mounted. |
| `RelationalSchemaView.tsx`, `DocumentSchemaView.tsx` | Saved reads, explicit generation/regeneration, status/errors, exports and shared toolbar controls. |
| `SchemaExplorer.tsx`, `SchemaView.module.css` | Horizontal table/collection navigator, full-width definition, desktop grid, compact mobile fields, metadata and incoming/outgoing relationships. |
| `SchemaEngineSelect.tsx` | SQL export dialect picker with verified logos, logo/caret trigger and portaled, keyboard-accessible full-name menu; document mode has a MongoDB badge. |
| `src/lib/api.ts` | Exact canonical/artifact types, credentialed API transport, tracked readers, generation and export routes. |
| `use-schema-artifact.ts`, `use-generated-artifact.ts` | Schema wrapper around existing generated-artifact lifecycle; no independent schema revision authority. |
| `artifact-safety.ts`, `artifact-output.ts`, `tracked-artifact-cache.ts`, `generated-artifact-cache.ts`, `artifact-workspace.tsx` | Provenance validation, current/inspection separation, download verification, revision/session/cache authority and in-memory view state. |
| `overview-change.ts`, `change-protocol.ts`, `api-contract-change.ts`, `api-contract-change-contract.ts` | Existing shared editing lifecycle and S4K immutable artifact-base hooks/strict validators. No schema editing discriminator or adapter exists. |
| `OverviewChangeComposer.tsx` and `.module.css`, `ApiContractChangeComposer.tsx`, `ApiContractChangeDiff.tsx` | Reusable form, explicit decisions/recovery, notices and complete artifact review pattern. |
| `ActionButton.tsx` and `.module.css`, `ArtifactActions.tsx` and `.module.css`, `src/app/globals.css` | Shared action buttons, spinner-only pending contraction, responsive controls and motion tokens. |
| `database-change.ts`, `database-change-contract.ts`, `DatabaseChangeComposer.tsx` | S4H edits canonical entities/fields/relations, not generated schema artifacts. |
| `api-contract-history.ts`, `api.ts`, `ArchitectureCanvas.tsx`, `IterationBar.tsx`, `DiffView.tsx` | Current canonical/API history path and ascending API event handling. |

Related evidence inspected: `FRONTEND_S4H_DATABASE_EDITING.md`, `FRONTEND_S5B_ARTIFACT_SAFETY_IMPLEMENTATION.md`, S4K F1/F2/F3 reports, `mappr-shared-actions-view-cache.md`; `artifact-safety.test.mjs`, `generated-artifact-cache.test.mjs`, `database-change.test.mjs`, `api-contract-change.test.mjs`, `api-contract-workspace.test.mjs`, and the transferred S4K fixture pattern. These are existing evidence; no tests were run for this documentation-only task. No dedicated DB Schema editing contract/fixture bundle was found.

## 2. Confirmed identifiers, ownership and exact data shapes

| Boundary | Relational | Document |
| --- | --- | --- |
| Workspace navigation | `database-schema` (shared tab) | `database-schema` (shared tab) |
| Local presentation mode | `relational` | `document` |
| S5 artifact kind / cache key prefix | `relational_schema` | `document_schema` |
| Structured route | `/maps/:id/relational-schema` | `/maps/:id/document-schema` |
| Payload | `tables` | `collections` |
| Export | SQL, chosen dialect | MongoDB/mongosh JavaScript |

They are separate generated records with independent payloads, versions, tracked generation identities, current/inspection entries and generation requests. There is no shared frontend schema payload and no schema field inside `MapprSystem`.

The following reproduces the actual `api.ts` declarations:

```ts
type LogicalType = 'uuid' | 'string' | 'text' | 'integer' | 'bigint'
  | 'decimal' | 'boolean' | 'datetime' | 'date' | 'json' | 'enum';
type RelationalDialect = 'postgres' | 'mysql' | 'sqlite';
type ColumnReference = { table: string; column: string };
type RelationalColumn = {
  name: string;
  type: LogicalType;
  nullable: boolean;
  primaryKey: boolean;
  references: ColumnReference | null;
  enumValues: string[] | null;
};
type RelationalTable = {
  entityId: string;
  tableName: string;
  columns: RelationalColumn[];
};
type RelationalSchemaRecord = {
  mapId: string; version: number; tables: RelationalTable[];
  createdAt: string; updatedAt: string;
};

type DocumentLogicalType = 'objectId' | 'string' | 'integer' | 'bigint'
  | 'decimal' | 'boolean' | 'datetime' | 'date' | 'object' | 'array' | 'enum';
type RelationKind = 'embed' | 'reference';
type FieldRelation = { kind: RelationKind; targetEntityId: string };
type DocumentField = {
  name: string;
  type: DocumentLogicalType;
  required: boolean;
  enumValues: string[] | null;
  relation: FieldRelation | null;
};
type DocumentCollection = {
  entityId: string;
  collectionName: string;
  fields: DocumentField[];
};
type DocumentSchemaRecord = {
  mapId: string; version: number; collections: DocumentCollection[];
  createdAt: string; updatedAt: string;
};
```

Actual tracked GETs additionally carry S5 `mapId`, `currentRevision`, `sourceRevision`, nested `freshness:{status,reason}`, `isCurrent`, `inspectionOnly`, `readMode:'tracked'`, and potentially `generationId`, `sourceFingerprint`, `generatorVersion`, `publishedAt`. Generic S5 declares the latter metadata optional/nullable for legacy compatibility; strict editing eligibility would need the stronger verified non-null evidence used by S4K. Do not silently strengthen existing read eligibility while adding editing.

Canonical `MapprSystem.dataModel` is only:

```ts
{
  entities: { id: string; name: string; fields: { name: string; type: string }[] }[];
  relations: {
    from: string; to: string;
    type: 'one-to-one' | 'one-to-many' | 'many-to-many'; label?: string;
  }[];
}
```

Generated `entityId` is an association to canonical data, not a dedicated generated table/collection UUID. Columns/fields have no IDs. Relational references name a generated table and column; document relations carry a canonical target entity ID and embed/reference kind, not a SQL foreign key or canonical cardinality. No SQL engine is persisted in `RelationalSchemaRecord`.

Frontend storage is an in-memory workspace cache, keyed separately by artifact kind/current versus inspection, with map/revision/source/session scope. Backend record/table/key/head storage cannot be confirmed from this repository. GET/POST adapters and saved-record types establish the frontend boundary only; comments mentioning backend schema/render files are not a backend inspection.

## 3. Confirmed generation, S5 and export behavior

| Action | Existing frontend request/behavior |
| --- | --- |
| Current structured read | GET known route with `?freshness=tracked`, credentials included, `cache:'no-store'`. A 404 returns `null`; stale/unavailable errors remain errors. No legacy fallback. |
| Saved inspection | Explicit owner check through `/maps/:id/edit-eligibility`, then GET `?freshness=tracked&includeStale=true`; separate inspection entry, never current/exportable. |
| Generate/regenerate | POST corresponding structured route with no engine/schema replacement body; ignore raw mutation response as authority and refetch tracked current output. Failed/lost POST also attempts a tracked read, preserving the mutation error and verifying any recoverable output. No automatic second AI call. |
| Relational export | GET `/maps/:id/relational-schema/sql?dialect=postgres|mysql|sqlite`; backend renders text. Filename `<product>-<dialect>-v<artifactVersion>.sql`. Changing dialect is local export presentation, not generation or a persisted schema change. |
| Document export | GET `/maps/:id/document-schema/script`; backend renders text. Filename `<product>-mongo-v<artifactVersion>.js`. No MongoDB/Firestore/etc. generation-engine selector exists. |

SQL/script export is a real asynchronous request, so existing pending behavior is meaningful. `ArtifactActionButton` provides common DownloadSimple/ArrowsClockwise icons, 44px controls, mobile compact labels and the shared single-spinner pending state. Export requires verified current output.

Downloads read/verify a fresh record, render via the existing text route, then reread and compare record identity/content before delivery. Cache lifetime/epoch/revision guards prevent obsolete delivery. `requestText` validates success, content type and supplied `X-Mappr-Current-Revision`, `X-Mappr-Artifact-Generation`, `X-Mappr-Render-Fingerprint` headers and rejects HTML/JSON error documents. Those headers are optional in the existing client; they are snapshot checks, not leases. No `includeStale` export path exists. Do not remove these protections or require new headers without an explicit backend agreement.

The single canonical owner controls revision acceptance. A fresh artifact can have source/version older than the current map revision; equality of legacy version is not currentness proof. Cache scopes retire on canonical/session changes and focus/pageshow; remount revalidates saved output without regeneration. Regeneration retains displayed content while pending, deduplicates per-entry operations and can complete across view unmounts. Failed output may remain visible but becomes unverified and cannot export.

`generated-artifact-cache.ts` invalidates assembled README cache entries before/after relational/document generation. That is frontend assembled-output invalidation, not evidence that the backend's README fingerprint depends on schema payloads. Exact backend artifact dependencies and freshness impacts remain unverified.

S4H canonical Database Apply can retire schema scopes; it does not regenerate or mutate either saved schema. Conversely, schema editing must not silently change canonical entities, fields, relations or the Database graph.

## 4. Confirmed exploration, selection and presentation

- Initial mode is guessed from free-text tech choices (`mongo`, `firestore`, `dynamo`, `couchbase`, `cassandra` favor document). This is only a presentation default; document export still targets MongoDB. `schema:mode` and `schema:dialect` are preserved within the existing cache scope.
- Both readers are mounted inside DB Schema, one hidden. Mode buttons appear for readers that report an actual displayed record, including a generated empty record. Availability is currently `schema ? true : loading/reloading ? null : false`; it is not proof of fresh editing eligibility. A separate “Set up … schema” action accesses an absent mode. Switching presentation does not POST or convert one artifact into the other.
- `SchemaExplorer` preserves `schema:workspace:<mode>` selection separately. Replacement records reconcile by unique `(entityId,name)`, then unique entity ID, then unique generated name, otherwise first entry. These fallbacks accommodate readable historical ambiguity; they do not establish a safe write identity.
- The horizontal navigator follows actual record order and supports arrows/Home/End. The complete selected definition and incoming/outgoing relationships appear below it. Unique relational table/column references navigate and highlight a field; document targets resolve by unique entity ID. Unavailable/ambiguous targets remain textual. There is no relationship-ID collection.
- Literal document field `name:'id'` is displayed as `_id` with “Generated field: id.” It remains `id` in data. A literal `_id` is a different input name; do not normalize either in writes/diffs based on this UI alias.
- `SchemaView.module.css` retains full-width desktop tables, compact alternate fields below a 720px container width, wrapping technical values, cyan references and amber selection. Relationship navigation focuses a visible target; ordinary selection does not scroll the page. Reduced motion and shared 160/240ms tokens are already present.
- `Metadata` renders supplied extra table/collection/field/reference/relation properties. Relational `unique`, `default` and `defaultValue` can appear, but are **not declared editable fields**. Document object/array types have no declared nested schema. No migration runner, database connection, execute-SQL action, live database status or fake editing control exists.

## 5. Proposed initial editing model — requires acknowledgment

**Recommendation:** edit the whole selected generated artifact, one mode per proposal. Natural-language instructions may concern one table/collection, but selection remains presentation only. No table/collection/column `selectedTarget` discriminator is needed initially. No compound edit of both artifacts, automatic relational/document conversion or canonical model write is proposed.

| Boundary | Proposed relational scope | Proposed document scope |
| --- | --- | --- |
| Existing tab | `database-schema` | `database-schema` |
| New backend `activeView` | `relational_schema` | `document_schema` |
| `selectedTarget` | `null` | `null` |
| Diff / affected section | `relationalSchema` / `['relationalSchema']` | `documentSchema` / `['documentSchema']` |
| Base artifact type | `relational_schema` | `document_schema` |
| Apply artifact record field | `relationalSchema` (separate from `data`) | `documentSchema` (separate from `data`) |

These are **proposed new identifiers**; the current frontend union/backend support does not establish them. Do not reuse `activeView:'database'`, which already means S4H canonical editing. SQL export dialect is not a Preview target or artifact binding.

Proposed stable container identity is exact case-sensitive `entityId`, **only if backend confirms one container per canonical entity and uniqueness in editable records**. Preserve that binding on in-place updates; container-name changes can then be reviewed as name updates. Additions may bind an existing canonical entity not yet represented; requests requiring a new canonical entity belong to S4H. No synthetic IDs are authorized. If backend supports generated join tables, embedded-only projections, unbound containers or multiple containers per entity, this proposed identity model must be reconciled before implementation; do not silently filter them or guess identity from an array index.

Within a container, column/field identity is exact name. A name change is removal plus addition, with no inferred rename pairing or new field ID. Relationship identity is derived from the actual source container/field and reference/relation value. Table-name changes must include all resulting reference changes; no hidden cascades. Mode/selection changes after Preview cannot retarget its request, retry, base or review.

Allowed candidate changes under this proposed model are additions/removals of valid containers/columns/fields; generated container names; relational declared type/nullability/primary-key/reference/enum values; document declared type/required/relation/enum values. `entityId` remains a binding, not an editable canonical identifier. Unique/default/index/SQL-expression/nested-schema editing is out of initial scope unless the backend explicitly declares and reconciles those additions. Existing extra metadata stays visible and preserved.

## 6. Proposed Preview/Apply/Reject envelopes

Reuse existing credentialed routes and lifecycle; no new editing endpoint, execution endpoint or generation request disguised as Apply.

```http
POST /maps/:id/changes/preview
Idempotency-Key: <fresh UUID for each intentional new Preview>
Content-Type: application/json

{"instruction":"<trimmed user instruction>","context":{"activeView":"relational_schema","selectedTarget":null},"expectedBaseRevision":R}
```

Document request changes only `activeView` to `document_schema`. Retain the existing 1–2000 instruction limit and shared transport/admission rules. Do not submit a client schema, operations, fake baseArtifact or a newly invented target field. Backend captures its coherent canonical/artifact base; frontend separately captures the actual tracked base for validation.

Proposed `baseArtifact` is `{artifactType:<chosen kind>,version,generationId,sourceRevision}`, using a valid immutable generation UUID and verified metadata. Older source/version with fresh current provenance is valid. A successfully generated empty collection is valid; missing/unverified/stale/inspected content is not.

Proposed Preview success uses HTTP 201 and the established complete contract-v1 ready envelope: `mapId`, `proposalId`, `status:'ready'`, `baseRevision:R`, exact context, original `createdAt/expiresAt`, server summary/operations, affected section, `baseArtifact`, complete diff, warnings, full registered impacts and `artifactImpactsContext:{asOfRevision:R+1,semantics:'proposed_revision_snapshot'}`. Canonical diff sections are complete and empty, `hasChanges:true` is justified by the selected schema delta, and unrelated artifact delta sections are absent. No canonical/artifact publication occurs during Preview.

A concrete minimal operation proposal mirroring S4K is `upsert_item`/`remove_item` on `relationalSchema.tables` or `documentSchema.collections`; upsert carries a complete declared container, removal uses its acknowledged identity key. Full-container upserts include complete declared column/field lists. Operations cannot write record/provenance metadata or undeclared extras. Backend must reconstruct effects, merge preserved extras by acknowledged identities and verify a substantive delta. No reorder-only proposal is proposed.

```http
POST /maps/:id/changes/:proposalId/apply
{"approved":true,"expectedBaseRevision":R}

POST /maps/:id/changes/:proposalId/reject
{"rejected":true,"expectedBaseRevision":R}
```

Apply/recovery has no fresh idempotency key; the original proposal is the commit identity. Proposed Apply success is HTTP 200 with contract version 1, map/proposal/status, `previousRevision:R`, `revision/version:R+1`, appliedAt/summary, complete **unchanged** `data:MapprSystem`, reviewed diff/base/affected section, complete committed selected artifact record, warnings, complete `artifactFreshness` inventory and `artifactFreshnessContext:{asOfRevision:R+1,semantics:'transaction_snapshot'}`. Preserve createdAt, issue new publication/update time and generation, bind source/current/version to R+1, and retain truthful provenance. No other artifact is silently regenerated.

Reject retains HTTP 200 `{contractVersion:1,mapId,proposalId,status:'rejected',baseRevision:R,rejectedAt}` and existing original-base/terminal semantics. It changes neither map revision nor either artifact. No 204/bodyless acknowledgment is acceptable. All new mode contracts remain proposed until backend acknowledgment.

## 7. Proposed complete diffs and receipt validation

Use complete raw-extension-preserving snapshots, not shortened SQL prose or only task-like summaries. Proposed relational delta:

```ts
type Rows<T> = {
  added: T[]; removed: T[];
  changed: { before: T; after: T; changedFields: string[] }[];
};
type RelationalDelta = {
  before: { tables: CompleteRelationalTable[] };
  after: { tables: CompleteRelationalTable[] };
  tables: {
    added: CompleteRelationalTable[];
    removed: CompleteRelationalTable[];
    changed: {
      before: CompleteRelationalTable; after: CompleteRelationalTable;
      changedFields: ('tableName' | 'columns')[];
      columns: Rows<CompleteRelationalColumn>;
    }[];
  };
};
// DocumentDelta is the exact structural counterpart:
// before/after {collections: CompleteDocumentCollection[]}; collections
// added/removed/changed; changedFields ('collectionName'|'fields')[];
// each changed collection includes fields: Rows<CompleteDocumentField>.
```

`Complete*` means the existing declared shape retaining all supplied JSON extras; it is not a new editable implementation schema. Proposed column changedFields follow declared order `name,type,nullable,primaryKey,references,enumValues`; field order is `name,type,required,enumValues,relation`. Name/identity changes are remove/add, so in-place name/identity changes are invalid. Before/after already contain every relationship; review can derive exact removed/added relationship tuples and cascade explanations from those snapshots. No additional persisted relationship-ID model is needed. If backend chooses explicit relationship deltas instead, reconcile that exact shape before implementation.

Validation must prove captured binding/before-values, disjoint unique membership, complete nested deltas, truthful changedFields, operation equivalence, preserved extensions and no hidden canonical/other-mode mutations. A changed parent with identical semantic contents is invalid. Removed containers/fields and their lost constraints/references are fully visible, including consequences of explicit removals. New dangling references are rejected rather than repaired silently.

Proposed semantic comparison ignores only acknowledged ordering of tables/collections by unique entity binding and columns/fields by name. Preserve authoritative display ordering; never sort/normalize received data in place. Enum value order and raw extension arrays remain exact unless backend explicitly establishes a different enum policy. Full canonical data remains exact; an artifact edit cannot modify it under an ordering excuse.

Apply validation must also check original proposal identity, original base, R+1, unchanged complete canonical data, exact reviewed diff, full committed schema matching reviewed after-state, new generation/provenance, both record/inventory agreement and transaction context. Inventory top-level status/reason and tracked nested freshness are different schemas. Old immutable receipts may prove a commit but cannot establish today's artifact freshness or replace newer canonical/artifact state.

## 8. Proposed domain validation and legacy policy

- Validate complete declared types/enums/booleans/nullability of metadata, nonblank exact identifiers, unique acknowledged container bindings/names and unique per-container field names before treating data as editable. Never silently lowercase, pluralize, trim identifiers, translate `id` to `_id`, repair data or fabricate canonical IDs.
- Validate generated `entityId` associations and document `targetEntityId` against the captured canonical base under the acknowledged mapping policy. Referenced canonical entities are not implicitly created/renamed/removed by schema operations. Generated logical types need not equal canonical free-text field types.
- Relational references must resolve unambiguously to a generated table/column in the final artifact. Renaming/removing a referenced name must include every affected column/reference edit or removal in reviewed data. No invented cardinality, ON DELETE/UPDATE action, composite-FK schema or execution of a cascade is supported by current declared types.
- Document relations must use `embed|reference` and an acknowledged valid canonical target. Whether a target needs a separately emitted collection, especially for embed, requires backend agreement; current UI explicitly tolerates absent/ambiguous collection targets. Do not impose SQL constraints on document output.
- Preserve `enumValues:null` versus `[]` versus populated arrays literally. Enum/type compatibility, empty enums, PK/nullability consistency, composite PK support, identifier grammar/quoting, reference-type/unique-target rules, MongoDB `id`/`_id` rules and embed cycles must come from explicit backend validation/rendering capabilities. The frontend declarations alone do not establish these policies. No exact-one-PK or Mongo required-ID rule is assumed.
- Preserve all existing unknown record/container/column/field/reference/relation metadata. Existing-item extras cannot be stripped, rewritten or introduced via AI operations. Nested extras survive by the acknowledged identity. Explicit item removal includes its metadata in review; field remove/add is not an inferred metadata-preserving rename. Backend must define and test extension behavior rather than rely on schema parsing that strips keys.
- Existing read/inspection/export compatibility is broader than strict editing eligibility. Generic S5 currently validates provenance and payload-root arrays, not a complete semantic schema. Invalid/ambiguous legacy content must remain readable under current protections while editing fails clearly; do not silently migrate or regenerate it. Backend must identify any legacy outputs that cannot meet the proposed identity/mapping policy.
- Validate exporter compatibility for each supported representation without executing output. Do not accept a reviewed schema whose acknowledged declared fields cannot be safely rendered by the existing SQL/mongosh generators. Unsupported instructions need explicit scope/validation errors, not invented SQL fields or partial hidden changes.

## 9. Proposed concurrency, S5, history and recovery

Reuse S4K's shared capture/publication/replay model after backend verifies it for these writers. Capture coherent R and the selected current artifact head under appropriate locks, release locks during AI, then recheck **both** revision and artifact identity/content before readiness. Freeze the original request, expiry, payload and bindings. Apply atomically commits unchanged canonical R+1 history, reviewed artifact publication, S5 generation/lineage, recorded delta and original durable receipt, or rolls back all of it.

Generation IDs are opaque. Same-revision or cross-version regeneration can replace a head; version equality is insufficient. Every relational/document generation/publication path must participate in parent revision/head CAS, including older in-flight generation. Backend must establish lock order and interaction across the two schema modes, API editing and other canonical writers. Frontend locks are advisory, never a substitute for database concurrency guarantees.

Preserve canonical-input fingerprint semantics when canonical content is unchanged; compute truthful payload fingerprint/provenance for the edited schema and truthful registered impacts on other artifacts. Do not mark everything stale, claim the counterpart schema is synchronized, invent dependencies, or regenerate README/Deployment automatically. Confirm actual fingerprint dependencies and renderer assembled-output rules in the backend.

After validated Apply, pass R+1 through the existing single canonical owner/high-water gate, retire old S5 scopes and refetch current tracked output. Never install proposal/inspection/receipt payloads as the current cache. A refetch failure preserves applied success and demands refresh; uncertain commit retries the original proposal/body. Original replay after later revisions/regeneration confirms the old commit without overwriting current data. Do not recover a new editing base from a receipt.

Canonical/artifact conflicts refresh accepted map and relevant tracked schema heads, retain safe draft/review information, disable obsolete approval and require intentional new Preview. Never replace original retry identity with new evidence. Same-key Preview must replay original body/expiry; Reject must retain original-base/terminal behavior. Preserve actual shared authorization/Origin/CORS, availability interlock, quota, error envelope `{error,message,requestId,retry,details}`, optional Date/Retry-After and no implicit iteration/generation fallback. Reuse S4K artifact-not-ready/stale/invalid/conflict error semantics only after backend confirms exact statuses/codes. Existing capacity is 503, quota 429 does not require Retry-After, and Apply/Reject must not invent additional charges/refunds.

**Proposed history extension:** retain canonical versions and `apiContractEvents`; add optional `relationalSchemaEvents` and `documentSchemaEvents`, each containing ordered `{revision,proposalId,baseArtifact,diff:<complete chosen delta>}` in ascending `(from,to]`. Persist immutable before/after and generation lineage, not current-head reconstruction. Adjacent edits expose matching `diff.relationalSchema`/`diff.documentSchema`; wider comparisons expose individual events without a net schema diff across independent regeneration. Mixed API/schema/canonical intervals preserve all event kinds and chronological order. No reverse artifact diff is proposed. Historical validation must use recorded evidence, not today's canonical references.

**Compatibility hazard:** today's `api-contract-history.ts` recognizes only the API optional delta and validates remaining canonical keys strictly. It will need an explicit additive extension before consuming new adjacent schema-diff keys. `DiffResult`, the Architecture history caller and `DiffView` must preserve API and legacy canonical behavior and show schema-only changes instead of blank/no-difference output. These history names/shapes are proposals requiring acknowledgment, not already accepted backend responses.

## 10. Proposed frontend integration after backend support

1. Add mode-scoped types/adapters and strict validators against backend-provided complete fixtures first. Keep schema artifacts outside `MapprSystem`, canonical `SystemDiff` and S4H targets; add only explicit artifact read-boundary/diff/context extensions.
2. Use the existing workspace owner and `ChangeProtocol` hooks (`captureBase`, `evidenceIssue`, `beforeApply`, `refreshArtifact`) with mode-specific evidence. Two workspace-retained domain instances can preserve each mode's original attempts, using the same shared lifecycle and one visible composer for the active mode. Coordinate mutation/recovery locks across both mounted schema readers; no second controller framework.
3. Report active presentation mode and actual artifact status from `DatabaseSchemaView` to the workspace. Mount the existing composer beneath the approved workspace; give it complete mode-specific review. Selecting a table or changing export dialect does not alter editing scope. Switching modes preserves unresolved reviews and does not reject, apply, rebase or regenerate them.
4. Preserve horizontal selection, responsive field layouts, incoming/outgoing relationship links, row metadata, shared buttons, focus/motion rules and current Generate/set-up workflows. Extend artifact-scope labels/freshness presentation rather than carrying API-only wording into schema feedback. Do not introduce another ER graph, layout or selected-target selector initially.
5. Coordinate new editing with existing generation/export. Initial loading, actual mutation and uncertain outcomes block conflicting actions, but a completed missing/stale/unavailable read must still allow explicit Generate/Regenerate (the S4K F3 regression is the reference). Generate both modes only on user request. Ready review obsoleted by same-artifact regeneration remains inspectable and explicitly decidable.
6. Validate/retain both snapshot contexts and full inventory; synchronize through canonical authority and tracked refetch only. Preserve asynchronous server-rendered SQL/script export and all current S5 safeguards.
7. Extend history additively for all event kinds, with mixed-range, legacy and schema-only tests. No unrelated view editing or release-gate expansion.

## 11. Required backend acknowledgment / unresolved decisions

Backend Codex should answer these explicitly before frontend implementation:

1. **Storage/publication:** which actual tables/keys/head resolver/generation records store each schema, and which writers need CAS changes? Does artifact-only Apply advance canonical R→R+1 with exactly unchanged canonical values, as proposed? What is the atomic history/receipt/publication mechanism?
2. **Identifiers/scope:** accept/revise the two `activeView` discriminators, null target, diff/affected/receipt keys and one-artifact scope. Are selected-table writes deliberately deferred? Do not silently overload S4H's `database` scope.
3. **Container identity:** are entity bindings unique and canonical for both modes? Can there be multiple projections, generated join tables, missing bindings or standalone containers? Accept the proposed entityId identity/read-only binding policy or provide a complete alternative with rename/reference behavior and legacy compatibility.
4. **Operations/diffs:** accept/revise complete container upsert/remove operations, nested field deltas/schema-order changedFields, metadata preservation and no-op/reorder semantics. Specify server ordering and extension behavior for removals/additions and name changes.
5. **Domain/export rules:** provide the actual schema/renderer validation policies listed in section 8, including enum, primary-key, identifier, reference, embed and `id`/`_id` behavior. Are additional existing metadata fields genuinely editable or read-only? How are invalid legacy bases reported without modifying them?
6. **Provenance/dependencies:** are both modes guaranteed fresh editing records with non-null generation identity/fingerprint metadata? Confirm source-version reuse, review-edit lineage, input/payload fingerprints, actual impacts on the counterpart/API/README/other artifacts and coherent renderer/export identity under races. Do existing export headers remain optional, and what server protection binds text to the observed head?
7. **History:** accept/revise the two optional event arrays, exact event/delta shape, adjacent versus wider/mixed intervals, authoritative lineage persistence and ascending-only semantics while retaining existing API history. Confirm corruption fails closed and no latest-record reconstruction occurs.
8. **Errors/replay/quota/gates:** supply exact success/status/error/retry/header contracts, original receipt replay and expiry/Reject semantics, shared daily admission and cross-mode concurrency behavior. Identify required migrations/transaction verification in the backend report; this frontend task authorizes none and cannot conclude they are unnecessary.

Until these are acknowledged/reconciled and fixture evidence is transferred, this is a proposed integration design, not a settled or implemented DB Schema contract.

## 12. Required backend tests, fixtures and next step

Supply a sanitized fixture bundle in the established S4K format: unique scenario name, method/path, request headers/body, exact response status/headers/full JSON or rendered text, fixture version and explicit reset/sequence boundaries. Include coherent **pre-Preview tracked GETs**, canonical base, full Preview/Apply/Reject, post-Apply tracked GETs and complete inventory/context evidence for each mode; do not require frontend to invent provenance from an after-receipt.

Required scenarios:

- Populated and generated-empty bases; old-source-but-fresh records; all permitted declared edits, additions/removals, container-name changes, field remove/add names, enum and PK/nullability/required flags, relational FK and document embed/reference changes; explicit cascade consequences. Provide complete snapshots including unchanged items.
- Valid read-only extras at record/container/field/reference/relation levels, preservation across generation/edit round trips, attempted hidden extra deletion/mutation, semantic ordering and nonsemantic raw-array ordering, no-ops/reorder-only rejection.
- Duplicate/ambiguous identities and generated names, missing canonical binding/target, dangling FK column/table, wrong type/enum/flags, unsupported SQL/index/default/nested instructions, invalid legacy records and exact `id`/`_id` cases under the acknowledged policy.
- Wrong map/mode/target/base/generation, incomplete/false nested deltas/changedFields, hidden canonical or counterpart edits, malformed contexts/inventory, mismatched committed payload, reused old generation and unreviewed Apply data.
- Original Preview key replay/changed-body conflict/pending/original expiry, HTTP-200 Reject and replay, expired/rejected/applied terminal cases, Apply commit-loss and original replay after later canonical revision or independent regeneration.
- Canonical conflict; same-revision/cross-slot artifact replacement; both winners of Apply/regeneration and Apply/Reject races; competing edits across modes; failure injection showing atomic rollback. Provide separate real-database verification limitations, not mocked concurrency claims alone.
- Missing/stale/unverified/inspection reads, authorization/Origin/access loss, shared quota/attempt/capacity/provider failures and exact optional header behavior; no silent fallback/repair.
- Current-only SQL for all three dialects and document JavaScript export, generation/refetch success/failure, artifact replacement between export checks and header/renderer snapshot mismatch. No execution of exported SQL/scripts is implied.
- Adjacent schema-only history, wider events spanning regeneration, mixed API/relational/document/canonical history, ascending requests, legacy no-event results and corrupted event rejection.

Frontend follow-up then proceeds through fixture-backed foundation, workspace/composer integration and final mocked regressions/TypeScript/lint/build. **Recommended immediate next step: backend read-only review and written contract reconciliation, followed by separately authorized implementation.** No application tests, build, migrations, live requests or browser verification were run for this handoff. Application files, release gates and deployment state remain unchanged. Stop here for review.
