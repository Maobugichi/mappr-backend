# S4K API Contract editing — frontend/backend integration handoff

Prepared from the frontend repository on 2026-11-14. **Documentation only. S4K is not implemented or enabled.** The backend repository and running services were not inspected. No backend support is assumed. Existing uncommitted S4H/S4I/S4J work was inspected and preserved.

## 1. Evidence and the architectural boundary

**Confirmed:** API Contract is a separately generated, S5-tracked artifact. It is **not a canonical field of `MapprSystem`**. There is no `MapprSystem.apiContract`, no API Contract entry in `SystemDiff`, and no API Contract member in `ChangeContext`. Calling the existing shared Apply endpoint alone cannot make API Contract editing work.

The authoritative API document currently comes from `GET /maps/:id/api-contract?freshness=tracked`, not `GET /maps/:id` or the JSON tab. Its record has its own `version` and provenance; artifact `version` is not proof of the accepted map revision. For example, the S5 test fixture explicitly has artifact version/source revision 7 and current map revision 8 while remaining verified fresh.

| Frontend source | Confirmed responsibility |
| --- | --- |
| `src/lib/api.ts` | `MapprSystem`, `ApiContract`, `ApiEndpoint`, field/error enums, `SystemDiff`, shared transport, generation/read adapters, exact Apply/Reject bodies. |
| `src/components/ApiContractView.tsx` | Existing API Explorer, resource grouping, endpoint inspection, selection reconciliation, keyboard handling, generation, guarded OpenAPI download. |
| `src/components/ApiContractView.module.css` | Approved desktop 30/70 explorer, natural height, conditional sticky directory, narrow-screen inline disclosure, motion/reduced-motion rules. |
| `src/lib/openapi-export.ts` | Converts the saved contract to OpenAPI 3.1.0 locally; does not invoke an API or execute endpoints. |
| `src/components/MapWorkSpace.tsx` | Existing `api-contract` tab; one canonical owner plus Overview/Architecture/Tech Stack/Database/Design System/Development Plan controllers. No API editing controller yet. |
| `src/lib/overview-change.ts` | Shared Preview/Apply/Reject state machine, retained drafts/proposals, authorization, retry/expiry/conflict behavior, canonical high-water gate. |
| `src/lib/change-protocol.ts` | Generic change interfaces, full empty SystemDiff, strict HTTP-200 rejection receipt validation. |
| `src/components/OverviewChangeComposer.tsx` and `.module.css` | Shared Describe a Change form, explicit decisions, complete review slot, warnings/impacts/expiry/recovery UI. |
| `src/components/ActionButton.tsx`, `ArtifactActions.tsx` | Shared action appearance and spinner-only genuine pending behavior. |
| `src/lib/architecture-change.ts`, `tech-stack-change.ts`, `database-change.ts`, `design-system-change.ts`, `development-plan-change.ts` and corresponding `*-contract.ts` | Reusable domain protocols and strict receipt validators; selected canonical nodes/entities where supported. They edit canonical sections, unlike API Contract. |
| `src/lib/use-generated-artifact.ts`, `artifact-workspace.tsx`, `generated-artifact-cache.ts`, `tracked-artifact-cache.ts` | Artifact loading/mutation recovery, separate inspection/current entries, cache epochs, map/session/revision authority, preserved view state. |
| `src/lib/artifact-safety.ts`, `artifact-output.ts` | Tracked provenance validation, current-only copy/download, fresh reads before and after rendering, stale/revision/generation protection. |
| `src/components/DiffView.tsx`, `src/components/IterationBar.tsx`, `src/lib/api.ts` (`getVersions`/`getDiff`) | Existing map history/comparison; no API artifact history diff yet. |
| `src/lib/artifact-safety.test.mjs` | Real repository fixtures for API payload/provenance and same-revision regeneration/export races. |

The earlier `BACKEND_CHANGE_CONTRACT.md` and `FRONTEND_CHANGE_COMPATIBILITY.md` describe an older canonical-only pilot. Their future mappings are not evidence of implemented S4K support. Current source and the S4F–S4J reports establish the already integrated domains. S4J explicitly excludes reorder-only task edits; do not carry an assumption of generic reorder operations into S4K.

### Status of the contract in this document

- **Confirmed** sections describe current frontend code only.
- **Proposed S4K** sections below define one concrete integration contract for backend review/implementation. They are additions, not claims about existing backend behavior or authorization to activate it.
- The proposed artifact storage/revision model, identifier, and envelope additions require backend acknowledgment before frontend implementation. Section 10 lists those decisions separately. Do not silently substitute a different model.

## 2. Exact existing data shape

These declarations reproduce `src/lib/api.ts`; no operation IDs, schema fields, or enum values have been added:

```ts
type ContractFieldType =
  | 'string' | 'integer' | 'number' | 'boolean'
  | 'uuid' | 'datetime' | 'array' | 'object';
type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type AccessLevel = 'public' | 'authenticated';
type ContractField = { name: string; type: ContractFieldType; required: boolean };
type ContractError = { status: number; description: string };
type ApiEndpoint = {
  id: string;
  method: HttpMethod;
  path: string;
  summary: string;
  featureIds: string[];
  entityIds: string[];
  access: AccessLevel;
  queryParams: ContractField[];
  bodyFields: ContractField[];
  successStatus: number;
  responseFields: ContractField[];
  errors: ContractError[];
};
type ApiContract = {
  mapId: string;
  version: number;
  endpoints: ApiEndpoint[];
  createdAt: string;
  updatedAt: string;
};
```

Representative **existing code fixture**, not a live contract: `artifact-safety.test.mjs` defines `payloads.api_contract = {version:7,endpoints:[]}` and wraps it in `current('api_contract')` to produce:

```json
{
  "version": 7,
  "endpoints": [],
  "mapId": "cf872244-8b9a-4fb0-88ac-91ba3df52ca2",
  "sourceRevision": 7,
  "currentRevision": 8,
  "generationId": "ffffffff-ffff-4fff-8fff-ffffffffffff",
  "sourceFingerprint": "verified-inputs",
  "generatorVersion": "s5-test-v1",
  "publishedAt": "2026-11-10T09:00:00Z",
  "freshness": {"status":"fresh","reason":"inputs_unchanged"},
  "isCurrent": true,
  "inspectionOnly": false,
  "readMode": "tracked"
}
```

That deliberately minimal safety-test fixture omits the typed record timestamps; production S4K receipts must include the complete `ApiContract` record. No populated endpoint fixture was found in the inspected repository; the endpoint declaration above is the authoritative frontend shape, not an invented saved endpoint example.

Other representative behavior taken directly from `openapi-export.ts`:

- `uuid` exports as `{type:'string',format:'uuid'}`; `datetime` as `{type:'string',format:'date-time'}`.
- `array` exports with unconstrained `items:{}`; the model supplies no item schema. Do not invent nested schemas.
- `endpoint.id` becomes `operationId`; `featureIds` become tags.
- `endpoint.access === 'authenticated'` adds bearer-auth export syntax. This is an existing exporter convention, not proof of the generated system's real authentication implementation.
- Path parameters are derived from `{name}` placeholders. They are not stored in `ApiEndpoint`. The exporter derives string/required path parameters; do not add a canonical `pathParams` field on that basis.

The view additionally displays provided `description`, `tags`, `resourceGroup`/`group`, `pathParams`/`pathParameters`, `requestSchema`, `responseSchema`, and unknown extra JSON if present. These are **display compatibility**, not declared editable fields. Preserve such existing values; do not silently discard them or imply structured-schema editing is supported. See validation below.

## 3. Proposed S4K scope and identity agreement

| Boundary | Exact identifier / behavior |
| --- | --- |
| Existing frontend navigation | `api-contract` — unchanged. |
| Proposed backend editing context | `{activeView:"api_contract",selectedTarget:null}`. This is new; it is not currently in the frontend union or confirmed in a backend handler. |
| Existing S5 artifact identifier | `api_contract`. |
| Existing artifact route | `/maps/:id/api-contract`. |
| Proposed review diff domain / affected section | `diff.apiContract` and `affectedSections:["apiContract"]`. `apiContract` is a review domain, **not a new field in MapprSystem**. |
| Initial editing scope | Whole saved API Contract, including instructions about one named endpoint. |
| Selected target | Always explicit `null` for S4K. Reading a selected endpoint does not retarget the composer. No `api_endpoint` discriminator is currently agreed. |
| Endpoint identity | Exact case-sensitive `ApiEndpoint.id`, unique within the saved artifact. Not an array index, summary, group heading, or React key. |
| Operation uniqueness | Additionally unique method/path routing identity; different methods on one path are valid. |

Keep the initial scope whole-contract, following Tech Stack/Design System/Development Plan, rather than inventing a selected-target type. An endpoint-specific selected scope would require a separately agreed discriminator and restrictions; it is not part of this proposed first integration.

Require an existing **verified current** API artifact before Preview. A generated artifact with `endpoints:[]` is a valid editable base; no saved artifact is a different state and retains the existing Generate action. Stale/owner-inspected artifacts remain readable but cannot be editing bases. No hidden regeneration or first-contract generation occurs through Preview.

Allowed effects: add/remove endpoints; update method, path, summary, access, feature/entity links, query/body/response fields and required/type/name values, success status, and documented errors. Updating method/path retains the same stable endpoint ID. Changing the ID itself is removal plus addition. Nested field changes use complete endpoint snapshots; no invented field IDs. S4K must not edit features/entities/canonical system sections as a side effect, execute requests, generate implementation code, or add unsupported schemas, methods, examples, security schemes, or testing-client behavior.

Endpoint/field/reference/error ordering is presentation, not a separate AI reorder operation. Reorder-only proposals are unsupported. A valid substantive edit may return collections in a different order, which must not cause a false receipt rejection.

## 4. Proposed exact wire contract — existing endpoints, additive artifact data

Reuse the established credentialed JSON transport and backend interlock. All reads/change responses use no-store; owner/session/Origin enforcement stays server-side. Do not call `/iterate` or `POST /api-contract` as a substitute for a reviewed change.

### Preview request

`POST /maps/:id/changes/preview`

Headers: `Content-Type: application/json`, `Idempotency-Key: <fresh UUID>`. A distinct intentional Preview gets a new UUID; same-attempt recovery reuses the exact captured key/body.

```json
{
  "instruction": "<user instruction, trimmed, 1–2000 characters>",
  "context": {"activeView":"api_contract","selectedTarget":null},
  "expectedBaseRevision": 8
}
```

No endpoint payload, client-computed operations, fabricated revision, or artifact ID is submitted in this body. The backend atomically captures the current artifact with the canonical base; the response explicitly identifies which artifact was captured. The frontend must retain its verified pre-Preview artifact snapshot and validate this binding. If regeneration races that read, reject the mismatching review locally and refresh deliberately, rather than reviewing against an assumed base. Retries retain the original captured base; they must not recapture a different artifact under the same request identity.

### Preview response — HTTP 201, proposed S4K extension

All existing proposal fields remain required. The following TypeScript defines the wire structure; references to current types mean their complete definitions above/current source, not abbreviated JSON placeholders:

```ts
type ApiContractPayload = { endpoints: ApiEndpoint[] };
type ApiContractBase = {
  artifactType: 'api_contract';
  version: number;             // actual saved artifact version, not assumed R
  generationId: string;        // UUID; required and non-null for S4K editing
  sourceRevision: number;      // actual tracked source revision, may be < R
};
type ApiContractDelta = {
  before: ApiContractPayload;  // COMPLETE original endpoint collection
  after: ApiContractPayload;   // COMPLETE proposed endpoint collection
  endpoints: {
    added: ApiEndpoint[];
    removed: ApiEndpoint[];
    changed: {
      before: ApiEndpoint;
      after: ApiEndpoint;
      changedFields: string[];
    }[];
  };
};
type S4KDiff = SystemDiff & { apiContract: ApiContractDelta };
type S4KProposal = {
  contractVersion: 1;
  mapId: string;
  proposalId: string;          // UUID
  status: 'ready';
  baseRevision: number;       // equals request.expectedBaseRevision
  context: {activeView:'api_contract';selectedTarget:null};
  createdAt: string;          // valid ISO timestamp
  expiresAt: string;          // > createdAt, actual server expiry
  summary: string;
  operations: readonly unknown[]; // non-empty, server-owned, persisted/opaque
  affectedSections: ['apiContract'];
  baseArtifact: ApiContractBase;
  diff: S4KDiff;
  warnings: {code:string;message:string;sections:string[]}[];
  artifactImpacts: {
    artifactType:string;
    action:'invalidate'|'retain'|'none';
    reason:string;
  }[];
};
```

`baseArtifact` and `diff.apiContract` are **new proposed S4K fields**. Never imply they already work. Every existing SystemDiff section remains present and empty, with `hasChanges:true` for the artifact change. Compute the diff from validated saved/proposed payloads on the server, not from model-authored claims. `changedFields` lists exactly the changed top-level endpoint fields, including entire `queryParams`, `bodyFields`, `responseFields`, `errors`, or reference arrays when changed. Full before/after endpoint values must be supplied even for a one-word summary edit. Full collection snapshots expose hidden additions/removals and make zero-endpoint transitions reviewable.

`before`/`after` contain editable document content only. Do not invent future timestamps, generation UUIDs, or version metadata in the proposed after-payload. Saved envelope metadata is bound through `baseArtifact` and returned authoritatively on Apply.

Unknown existing endpoint/field/error properties must be retained verbatim in snapshots and candidates. The declared fields above are the only editable properties. Use an internal raw-JSON preservation layer if the backend schema strips unknown keys; reject an unsupported edit rather than deleting data. Complete receipt comparison must check these preserved values too.

### Apply request and response

`POST /maps/:id/changes/:proposalId/apply`

```json
{"approved":true,"expectedBaseRevision":8}
```

No new Apply idempotency key: the stored proposal ID is the existing idempotent commit identity. No AI call or implicit regeneration on Apply.

Proposed HTTP 200 receipt:

```ts
// Existing S5 metadata shape from src/lib/artifact-safety.ts.
type ArtifactMetadata = {
  mapId: string;
  currentRevision: number;
  sourceRevision: number | null;
  freshness: {status:'fresh'|'stale'|'missing';reason:string};
  isCurrent: boolean;
  inspectionOnly: boolean;
  readMode: 'tracked';
  generationId?: string | null;
  sourceFingerprint?: string | null;
  generatorVersion?: string | null;
  publishedAt?: string | null;
};
type TrackedApiContract = ApiContract & ArtifactMetadata;
type S4KApplyReceipt = {
  contractVersion: 1;
  mapId: string;
  proposalId: string;
  status: 'applied';
  previousRevision: number;   // stored base revision R
  revision: number;           // R + 1
  version: number;            // R + 1; existing shared receipt invariant
  appliedAt: string;
  summary: string;
  data: MapprSystem;          // COMPLETE authoritative map, unchanged by S4K
  diff: S4KDiff;              // same immutable reviewed diff
  affectedSections: ['apiContract'];
  baseArtifact: ApiContractBase; // same reviewed binding
  apiContract: TrackedApiContract; // NEW: complete committed API record/provenance
  warnings: {code:string;message:string;sections:string[]}[];
  artifactFreshness: Record<string, {
    status:'fresh'|'stale'|'missing';sourceRevision:number|null;reason:string;
  }>;
};
```

`apiContract` in the receipt is separate from `data`. It must contain exactly the reviewed after-payload, saved timestamps, a **new** generation UUID, and correct tracked provenance at the committed revision. For this proposed S4K commit policy, its artifact `version` and `sourceRevision` are R+1; `currentRevision` is R+1; `createdAt` is retained and `updatedAt`/publication metadata are server-issued. Fresh current metadata uses the existing S5 combination `readMode:'tracked'`, `freshness:{status:'fresh',reason:'inputs_unchanged'}`, `isCurrent:true`, `inspectionOnly:false`. The backend must implement truthful editable-artifact provenance; the frontend must never manufacture these values to pass S5 checks.

The reason for a complete authoritative `data` plus an R+1 map revision is compatibility with the one existing canonical owner/recovery/high-water lifecycle, while keeping API content out of MapprSystem. This is a **proposed new artifact-edit transaction policy**, not existing artifact-generation behavior. A backend design that keeps the map revision unchanged instead requires an agreed artifact revision gate and different integration work; it cannot be substituted silently under this receipt.

### Reject request and response — established shared contract

`POST /maps/:id/changes/:proposalId/reject`

```json
{"rejected":true,"expectedBaseRevision":8}
```

HTTP **200**, JSON:

```ts
{
  contractVersion:1;
  mapId:string;
  proposalId:string;
  status:'rejected';
  baseRevision:number; // original proposal base, not latest map/artifact revision
  rejectedAt:string;  // valid timestamp
}
```

Never return a bodyless 204. Rejection does not change canonical data, API payload, map revision, or artifact generation. Repeated rejection returns the same terminal outcome. An applied proposal cannot transition to rejected. Server-confirmed expiration/rejection remains inspectable; closing UI does not imply a second server action.

## 5. Backend validation and persistence requirements

These are **proposed S4K domain rules**, not validations currently enforced by the API view's permissive renderer. Existing owner, quota, request-size, origin, policy/version, and release-interlock enforcement must be reused.

1. Validate a complete current canonical base and current tracked artifact belonging to the same map; require an unambiguous non-null artifact generation UUID for S4K. Do not guess provenance from `version` alone or automatically migrate/regenerate a legacy base. Return a useful non-mutating error for an unsupported base.
2. Endpoint IDs must be nonempty and exactly unique, case-sensitive. Changed snapshots keep the ID; additions/removals cannot collide with changed/touched IDs. Validate the **final** whole endpoint set, including conflicts introduced by simultaneous edits.
3. Method must be one of the existing five uppercase enum values. Path must be a relative route beginning with `/`, without origin, query string, fragment, whitespace/control characters, or malformed placeholders. Use `{name}` placeholders for S4K-compatible records. The view's colon-placeholder display support does not make it compatible with the current exporter. Diagnose legacy incompatible bases rather than silently normalizing them.
4. Reject duplicate exact `(method,path)` operations. Also reject same-method routes differing only in placeholder names (`/items/{id}` versus `/items/{other}`), which describe the same routing shape. Preserve literal path casing and slash spelling; do not fold case or rewrite paths. Do not infer framework-specific trailing-slash equivalence. Different methods on one route remain valid. Placeholder names must be nonempty, unique within a path, and syntactically well formed.
5. Each query/body/response field has exactly the declared editable shape and valid type/required boolean, with nonempty, unique, case-sensitive names **within its own collection**. Same name in different collections is valid. Validate complete collections so OpenAPI object properties cannot overwrite duplicates. Preserve separately supplied read-only extra properties.
6. `featureIds` must resolve exactly against canonical `features[].id`; `entityIds` against `dataModel.entities[].id` in the captured revision. Use exact case-sensitive values, never labels or SQL table IDs. Reject dangling/duplicate references; do not silently filter them. Ambiguous canonical reference identities block editing. Empty reference arrays are valid.
7. Require integer success status 200–299 and error statuses 400–599 with nonempty descriptions, unique by status. Reject success/error collisions and duplicate errors that would overwrite OpenAPI responses. The current numeric TypeScript types alone do not enforce these proposed bounds; backend must acknowledge them.
8. Preserve complete summary text and all existing values not changed by the reviewed proposal. Do not infer request bodies, nested object/array schemas, defaults, examples, access rules, or authentication credentials from prose. Do not add HEAD/OPTIONS without a separately agreed model/export change. No new GET-body prohibition is inferred from the frontend.
9. New/updated data must pass the complete record schema and domain checks before readiness and again at Apply. Compute truthful `changedFields` and collection deltas; require before-values to match the captured artifact, and reconstruct exactly the full after-payload from the deltas. Reject hidden changes, malformed snapshots, duplicate/touched identities, out-of-scope canonical changes, and semantic no-ops/reorder-only proposals.
10. Compare reviewed/receipt endpoint collections by exact stable endpoint ID; known field arrays by name, errors by status, references by exact value. Ignore only these established collection ordering differences; reject duplicates before comparison and compare every value/extra property. Preserve server-returned ordering; sort copies for comparison only. Do not weaken checks on unrelated canonical arrays, raw schemas, or arbitrary extra JSON arrays.
11. Preview may persist immutable proposal/attempt/quota information, but changes neither map nor API artifact. Persist the captured canonical snapshot/revision, exact artifact generation plus complete payload, validated candidate, operations, diff, expiry, and original request identity together. Before publishing readiness after AI generation, recheck both the canonical revision and artifact generation/content; an intervening replacement must produce a conflict, not a ready proposal for an obsolete base. Candidate storage is server-side, not submitted by the client at Apply.
12. Apply atomically checks owner, saved proposal, current map R, and the **same artifact generation/content** before committing. A map revision check alone misses regeneration at the same revision. In one transaction, commit the edited artifact, R+1 map/history event (unchanged MapprSystem data), artifact provenance/dependency metadata, and durable immutable receipt. No partial canonical/artifact publication or duplicate revision is allowed.
13. Existing `POST /maps/:id/api-contract` regeneration must participate in artifact-generation compare-and-swap, even if it does not advance map revision. Whichever writer loses a concurrent artifact replacement must fail/reconcile, not publish an old generated snapshot over the approved edit. A proposal becomes obsolete when its captured artifact changes, even if all canonical values/revision stayed identical. New generation IDs are opaque; never order UUIDs lexically.
14. Persist API before/after content with the history event so `GET /versions` and `GET /diff` can report the artifact change. Existing history comparing only `maps.data` would otherwise misleadingly show an empty diff at R+1. Historical pre-S4K diffs have no `apiContract` key; preserve their compatibility. No restore/undo feature is implied.
15. Recompute impacts/freshness using real server dependencies, including consumers of API contract content where applicable. The edited API artifact must not instantly mark itself stale merely because its own commit advances R. Do not automatically regenerate README, schemas, or any other artifact. Display actual downstream impacts, not frontend-invented dependencies.

## 6. Recovery, revisions, errors, and quota behavior

Reuse the current lifecycle rather than creating another proposal endpoint or controller state machine:

- Read eligibility and refresh the accepted map before a new Preview. Unknown/missing canonical revision blocks editing; never substitute artifact `version` or revision 1. Preflight must also capture/validate the current tracked API base for this artifact-specific protocol.
- Use current owner-session credentials, uncached requests, and actual server error messages/request IDs. Failed reads do not prove editing authorization. Reauthorize every mutation and replay; never fabricate sessions or override Origin.
- Save Preview UUID/body/base for retry. Same key plus different normalized request must fail without AI. Same-key replay returns the original proposal, not a newly generated artifact or refreshed expiration.
- Explicit Apply/Reject only. Prevent duplicate pending actions. Draft/proposal/recovery survive tab changes in the existing workspace; map/session loss retires them. Full reload loses the existing in-memory recovery identity; no durable discovery endpoint is assumed.
- Apply replay first checks authorization and an existing committed receipt, then returns that **original receipt** even after expiry, artifact regeneration, or later map revisions. Do not build a new receipt from the latest map/artifact. Do not rerun AI or allocate another revision.
- A lost/malformed successful Apply receipt is uncertain, not a failed commit. Preserve the proposal/base and recover the same Apply. Artifact appearance or a newer map alone does not prove a specific proposal succeeded. Do not allow Reject/new Preview while an approval outcome remains uncertain.
- Validate the complete S4K receipt before passing its `data/revision` through the existing canonical owner. R+1 replaces accepted state atomically; older/replayed receipts may confirm success but never overwrite newer canonical/artifact state. Equal-revision divergent canonical data is rejected. Validate the receipt's API artifact against the reviewed payload as well as the unchanged MapprSystem.
- Map conflict: preserve draft/diff, refresh coherent map **and API artifact**, disable old approval, require an intentional new Preview. Never auto-rebase, silently regenerate, or use the latest revision in a retry of the old proposal.
- Artifact conflict at the same map revision needs the same explicit invalidation/refresh behavior. Proposed error `409 artifact_conflict`, `retry:'refresh_map'`, with safe diagnostic metadata identifying changed artifact generation; the future frontend refresh path must refresh the artifact too. This code is new, not currently specially handled.
- Use absolute `expiresAt` and server Date; do not invent TTL/stages/progress. Same-proposal recovery may obtain a committed receipt after local expiry. Unapplied expiry is terminal unless the backend explicitly creates a new proposal.

Required error envelope matches the existing transport:

```ts
{
  error:string;
  message?:string;
  requestId?:string;
  retry?:'same_request'|'new_preview'|'refresh_map'|'none';
  details?:unknown;
}
```

Prefer explicit `message`, `requestId`, and `retry`; omit secrets/provider prompts/raw model output from details. Existing frontend-compatible categories:

| Case | Response / required behavior |
| --- | --- |
| Invalid request/body/discriminator | 400 `invalid_request`; no mutation. |
| Session/Origin/inaccessible map or proposal | Existing 401/403/404 policy; shared controller treats these as access loss. |
| Canonical conflict | 409 `revision_conflict`, `retry:'refresh_map'`. |
| Artifact base changed | Proposed 409 `artifact_conflict`, `retry:'refresh_map'`; refresh both records. |
| Missing or invalid artifact base | Proposed 409 `artifact_not_ready` / `invalid_base_artifact`, `retry:'none'`; explain existing Generate/current-read workflow. Do not use 404 for a missing artifact on a change request, because shared 404 handling means inaccessible map/proposal. |
| Stale API artifact | 409 `artifact_stale`, `retry:'refresh_map'`; no stale editing, retain owner-only inspection and explicit regeneration. |
| Different body with same preview key | 409 `idempotency_key_reused`; no second generation. |
| Same preview still processing | 409 `preview_in_progress`, `retry:'same_request'`, `Retry-After`. |
| Invalid/unsupported/no-op candidate | 422 `change_not_valid` / `unsupported_scope` / `no_changes`; no ready proposal. |
| Unapplied expired / terminal rejected | Existing `proposal_expired` (410) / `proposal_rejected` terminal behavior. Applied receipt replay takes precedence over expiry. |
| Feature interlock/policy/revision unavailable | Existing `feature_disabled`, `preview_policy_not_configured`, `revision_not_ready`; no fallback. |
| Quota/attempt allowance | Existing 429 `daily_limit_exceeded` / `attempt_limit_exceeded`, actual `Retry-After` and retry classification. Preserve draft, no automatic replacement generation, no new billing/refund assumptions. |
| Network failure, 500, uncertain Apply/Reject | Keep original proposal/body recovery. A generic retry hint must not authorize a duplicate commit. |

Allow `Idempotency-Key` in CORS and expose `Date`, `Retry-After`, `Idempotency-Replayed` as already needed by the shared flow. The client must remain revision-safe without relying on the replay header. Reject uses the original proposal base after any map/artifact change; it must not require current revision equality. A rejected/expired proposal cannot be newly applied; a committed proposal can only replay its outcome.

## 7. Existing generation, export, and S5 compatibility constraints

**Preserve these confirmed behaviors:**

- `getApiContract` performs the tracked GET; current 404 returns null. Saved inspection is an explicit owner-checked GET with `freshness=tracked&includeStale=true`, held separately from current output. Do not use inspection as a Preview base or export source.
- `runApiContract` sends `POST /maps/:id/api-contract` through `mutateArtifact`, then performs a tracked current GET. It checks tracked output even when the mutation response fails. Keep explicit generation/regeneration and failure retention; do not route those actions through change Preview or change their existing return shape.
- The approved Explorer retains resource grouping, full details, sticky-fit behavior, desktop selection, narrow inline disclosure, keyboard focus, reduced motion, and displayed `version`/real endpoint count. Selection reconciles by ID, then exact method/path, then the first existing endpoint. Do not use that display fallback as write-target identity.
- Export is local `buildOpenApiDocument` serialization to `<product-slug>-openapi-v<artifact.version>.json`. There is no dedicated OpenAPI export backend endpoint to invent. Preserve all existing conversion rules and unsupported-schema limitations.
- The serializer is synchronous, but S5 download verification performs real asynchronous tracked reads through `runDownload`/`checkedArtifactDownload`: fetch current, validate current authority/epoch, render, fetch again, require identical artifact/provenance, then deliver. Keep that guard; do not export cached proposal content or inspection output. Do not add an artificial serialization spinner or remove genuine pending verification handling.
- S5 current metadata requires `readMode:'tracked'`, a positive `currentRevision`, non-null valid source revision, fresh/`inputs_unchanged`, `isCurrent:true`, `inspectionOnly:false`. Supported reasons are `inputs_unchanged`, `source_changed`, `generator_changed`, `payload_changed`, `provenance_unknown`, `not_generated`. Do not invent new reasons without coordinated validation changes.
- Artifact `sourceRevision < currentRevision` may be fresh if actual inputs are unchanged. Freshness is never inferred from artifact version or hash equality. Non-null generation UUIDs are currently optional for reading; this proposal requires one for new S4K editing only.
- The existing canonical revision/session authority retires old artifact scopes, including pending exports/inspection. Artifact metadata cannot allocate a canonical revision. A complete accepted Apply receipt can advance it; receipt freshness is commit-time information, never a substitute for a new tracked read.
- Following S4K success, use the shared revision gate and refetch the API artifact through its existing tracked route. Do not directly seed a stale cache from a replayed receipt or force `current` status on the receipt payload. A later regeneration at the same map revision may already have superseded that committed record.

## 8. Frontend changes after backend agreement/support

Do not implement these in this documentation task:

1. Add the explicitly agreed `api-contract` → `api_contract` mapping and whole-contract `selectedTarget:null` type. Keep all existing mixed hyphen/underscore domain identifiers unchanged; no global conversion.
2. Add API-specific request/proposal/receipt types, a Preview adapter on the existing shared endpoint, and strict artifact/diff/receipt validators. Make the new diff field scope-specific/optional for old histories and other domains, not mandatory on every older SystemDiff. Preserve current validators' rejection of foreign effects.
3. Add a workspace-owned API controller using the existing lifecycle/authority. Extend its protocol integration minimally to retain an immutable **artifact base** alongside the canonical base and request identity, preflight tracked freshness, invalidate on artifact replacement, and refresh both sources on conflict/success. The existing generic protocol captures only MapprSystem; a naive subclass is insufficient.
4. Mount the existing Describe a Change composer below the unchanged Explorer. Review full endpoint before/after values, every field and reference, all added/removed/changed endpoints, changedFields, summary, warnings, impacts, artifact base generation/version, and expiry. No testing client or second endpoint directory. Endpoint selection stays read-only presentation context.
5. Validate receipt API content semantically and all unrelated canonical content strictly before canonical installation. Preserve authoritative ordering. Let accepted revision retire S5 scopes and perform a current tracked refetch; a refetch failure after a verified commit remains applied success with a refresh requirement, not another Apply/new generation.
6. Coordinate local generation/regeneration/export and proposal state without replacing server CAS: disable conflicting actions while a mutation is pending; a replacement artifact invalidates an old ready proposal. Do not let the local lock become the sole protection against another session/regeneration race.
7. Extend history display for artifact diffs while retaining old canonical-only histories and reader compatibility. Keep JSON/All canonical content unchanged unless a separate scope is approved; the API artifact is not silently inserted into them.
8. Add mocked tests for exact context/body/UUID and rejection contract; immutable Preview; add/update/remove and field/reference changes; duplicate IDs/routes/template collisions; invalid methods/status/types/references; full snapshot/changedFields validation; legacy extras; generation races at unchanged map revision; conflict/stale/owner inspection/export guards; explicit Apply/Reject and terminal states; semantic ordering; replay/uncertain recovery and high-water; quota/expiry/access loss; cross-view synchronization and history.

Run the relevant existing S4/S5 tests, TypeScript, lint, and production build once after implementation. Manual browser work stays deferred until JSON. Do not enable S4K or deploy merely because mocked tests pass.

## 9. Backend acceptance evidence needed for the later frontend task

Return a backend implementation report and scrubbed fixtures covering: current tracked artifact and generated-empty/missing/stale variants; exact Preview/Apply/Reject envelopes; summary-only and nested field edits; add/remove/method-path changes; invalid duplicate routes/IDs/references; artifact replacement during Preview and before Apply; generation losing a race to Apply; durable applied receipt replay after expiration/later revision/regeneration; actual policy/quota/error responses; map history with a nonempty API diff; and truthful S5 current/inspection/export behavior.

In particular, prove one committed map revision and one artifact publication per proposal; atomic rollback on conflict; unchanged MapprSystem for S4K; original receipt replay rather than latest payload; persisted API edits returned by tracked GET; and explicit later regeneration remaining available. These are requested backend verification results, not tests performed in this frontend audit.

## 10. Unresolved questions / decisions requiring backend acknowledgment

These are separate from confirmed frontend facts and must be settled before frontend S4K implementation:

1. **Storage/revision model:** approve editing the existing API artifact with one R+1 map/history transaction and unchanged MapprSystem, as proposed. Current code provides no canonical API field. If API data must instead become a canonical section or use artifact-only revisions, provide an explicit coordinated model/envelope/history change; do not assume the existing controller supports that automatically.
2. **Identifiers and scope:** confirm the proposed backend `api_contract`, whole-contract null target, `diff.apiContract`, `affectedSections:['apiContract']`, `baseArtifact`, and receipt `apiContract` names. None are established S4K wire support today. If selected-endpoint scope is required, agree its target discriminator and mutation restrictions first.
3. **Schema and policy:** confirm actual backend API schema matches all frontend fields/enums and the proposed path/status/duplicate/reference rules. Supply existing size/string/collection limits and legacy compatibility policy; this handoff does not invent numeric limits absent from source. Confirm treatment of pre-existing extra JSON/colon paths/duplicate-invalid records; preserve read functionality and fail closed for unsupported edits.
4. **Artifact CAS and identity:** can the current generation store expose stable generation UUIDs and support atomic comparison against independently regenerated content? Can legacy artifacts without identity remain read-only until explicit generation? Confirm every writer participates and existing artifact-version semantics remain compatible with proposed S4K R+1 publications.
5. **Provenance and dependencies:** establish how edited artifacts receive truthful S5 metadata and how canonical/supporting-artifact changes invalidate them and their real consumers. Existing generated-input fingerprint rules must not instantly stale an approved edit or falsely certify changed payloads. Confirm the new history artifact snapshots/diff extension can persist and be replayed without replacing stored receipts with newer tracked metadata.
6. **Contract/version/error rollout:** acknowledge the additive v1 proposal or specify a coordinated version boundary; supply final error codes/retry classifications for artifact-specific conflicts/not-ready states and compatible fixtures. Preserve exact established Apply/Reject bodies and HTTP-200 rejection. Existing backend support, activation, billing policy changes, and capability discovery are not inferred from this document.

## 11. Work performed and boundaries

Read-only source/report/Git inspection plus creation of **this file only**. No application code, existing reports, dependencies, or uncommitted work were changed. No tests/builds, migrations, database/service operations, AI generation, browser testing, commits, pushes, deployments, or feature activation were run. Backend access was neither attempted nor assumed. Stop for handoff review; frontend implementation follows only after the contract and backend support are confirmed. Deployment remains blocked until editing is implemented and verified across all required views.
