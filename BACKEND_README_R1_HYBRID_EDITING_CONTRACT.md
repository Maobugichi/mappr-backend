# README R1 — hybrid editing and regeneration contract proposal

2026-11-28. **CONTRACT READY FOR REVIEW. Documentation only.**

R0's narrow hybrid product direction was approved on November 27. This report
proposes the implementation contract for that direction; its wire additions,
protection mechanism and recovery choices are **not yet approved or implemented**.
No README editor, publisher, history reader or release gate was changed.

## 1. Approved scope and evidence

**APPROVED PRODUCT DIRECTION:** independently review changes to `overview` and
the complete ordered `gettingStarted` array. All product names, technical metadata,
Features, Tech Stack, Architecture, Development Plan and generated-artifact links
remain server-derived. There is no whole-Markdown editor, new documentation
section, canonical mutation or competing architectural source of truth.

**VERIFIED EXISTING IMPLEMENTATION:** README is a version-keyed generated artifact,
not a canonical MapprSystem field. Only those two prose fields are generated and
stored. Markdown combines them with canonical sections and optional fresh-artifact
links. The R0 audit remains the source investigation; this report extends its
approved direction rather than repeating or changing it.

| Evidence inspected | Relevant existing implementation / reuse boundary |
| --- | --- |
| `src/schema/readme.ts` | `GeneratedReadmeSchema`, `ReadmeRecordSchema`: string overview; ordered steps with string description and required nullable string command. No step IDs. Empty strings and arrays are representable. |
| `src/services/readme.ts` | `buildPrompt`, `generateReadme`: currently sends meta, features, techStack, architecture, developmentPlan, **not product.summary**. No repository/command execution evidence. |
| `src/routes/readme.ts` | Explicit POST replaces both fields at the captured version; existing owner, admission and usage handling. Legacy GET/render fallbacks are preceded by S5 guards. Public POST has no durable client idempotency key. |
| `src/services/readmeRender.ts` | `renderReadme` deterministically assembles technical sections and four optional API/schema/ADR links. Support contents, env-vars and deployment are not README prompt inputs. |
| `src/db/migrations/010_readmes.sql` | Existing readmes columns and unique `(map_id,version)` slots. `getting_started` is JSONB; overview is text. |
| `src/services/artifacts/registry.ts` | README full-system input expression; current generator `readme:s5a-1`; current renderer fallback `s5a-1`. |
| `src/services/artifacts/provenance.ts` | `captureArtifactSource`, `publishArtifact`, `resolveArtifact`, `artifactReadTransaction`, `publishVersionedReview`: source/snapshot/parent-lock infrastructure. Strict revision/head CAS and review publication currently cover API/schema kinds, **not README**. |
| `src/middleware/artifactReads.ts` | Coherent current-only Markdown, owner stale inspection, dependency generation/status-aware composite fingerprint; GET/HEAD safety. |
| `src/schema/changeProposal.ts`; `src/routes/changes.ts` | Existing Preview/Apply/Reject bodies, UUID identities, status codes and replay headers. |
| `src/services/changes/engine.ts`, `artifacts.ts`, `overview.ts`, `provider.ts`, `errors.ts` | Shared actor-scoped proposal, admission, capture/readiness, terminal replay and commit dispatch. README dispatch does not exist. Existing artifact capture requires fresh API/schema output; stale README review needs a scoped extension. |
| `src/services/changes/apiContractCommit.ts`, `dbSchemaCommit.ts`; `src/services/schemaJson.ts` | Independent reconstruction, fixed JSONB projection and lossless source evidence patterns; not automatic README support. |
| `src/routes/diff.ts`; `src/services/apiContractHistory.ts`; `src/services/schemaHistory.ts` | Recorded artifact events and adjacent/wider diff patterns; no README event support today. |
| Migrations `014_change_proposals.sql`, `015_artifact_provenance.sql` | Generic immutable-ready/receipt JSONB, revision metadata, review_edit origin, parent generation and retained snapshots can represent the proposal below. No schema change has been executed. |

Read the R0 audit, S4K B4 Apply/history contract and frontend handoff, DB Schema
reconciled contract and R8/R9 implementation evidence, and S5 artifact-safety
documentation alongside current source. Historical pass counts are not new test
results. `MAPPR_CROSS_ACCOUNT_HANDOFF_2026-11-23.md` remains unavailable; no contents
or authorization were inferred from it.

Frontend evidence is available at `C:/Users/HomePC/mappr-client/frontend`:
`src/components/ReadmeView.tsx`, `src/lib/api.ts`, `artifact-document.ts`,
`artifact-output.ts`, `artifact-safety.ts`, `generated-artifact-cache.ts`,
`tracked-artifact-cache.ts` and existing composer/review patterns. Existing
continuous reader, outline, export controls and `mappr-readme-redesign.md` brief
are retained. No frontend file was written.

## 2. Candidate, instructions and operations — PROPOSAL

Use `activeView:"readme"`, `selectedTarget:null`, one saved README per proposal.
The candidate is the editable payload, **not** a complete Markdown document:

```ts
type Step = { description: string; command: string | null }; // known fields
type EditableReadme = { overview: string; gettingStarted: Step[] };
```

Stored legacy step extensions may be present in server-owned snapshots. They are
preserved as described below, not accepted as model-controlled new fields.
No changes to ReadmeRecord's existing public content fields are proposed.

Accepted instructions include “shorten the introduction,” “replace the setup
steps,” “move the configuration step before installation,” and “regenerate both
editable sections from current project facts.” The last is an ordinary reviewed
replacement, not a second approval lifecycle. “Change the architecture to X” or
“add a database entity” must not be executed through README; explain the scope
and use the authoritative view. Never claim a prose edit changed those facts.

Provider output uses strict operations, with one or two entries, unique paths:

```ts
type ReadmeOperation =
  | { op: 'set_field'; path: 'readme.overview'; value: string }
  | { op: 'set_field'; path: 'readme.gettingStarted';
      value: Step[]; sourceIndices: (number | null)[] };
```

`sourceIndices` is a **proposed README-specific operation field requiring review**.
It is never a stored step property or new canonical ID. Each output step is bound
to one original index in the captured base, or null for a new step. Length equals
`value.length`; nonnull entries are nonnegative in-range integers, used at most
once. Unreferenced original steps are explicitly removed. No guessing by prose,
current position or invented IDs, including when duplicate descriptions exist.
This small binding is necessary because the stored model has no stable step IDs.
Replacing the array without such evidence would lose or misattach unknown extras
when a step's text changes or steps move.

Canonicalize operation order as overview then gettingStarted; preserve step order
and exact strings. Reject duplicate paths, extra operation/value keys, mixed
artifact/canonical operations, arbitrary JSON paths, inserted extension fields,
invalid source mappings and missing `command`. Never silently strip an unsupported
operation or “repair” malformed input. Context other than the exact whole-view
scope is unsupported. The client submits instructions, not these operations.

Validation retains the existing content types, including empty overview,
description or command strings, null commands and an empty setup array. No new
length/count ceiling or trimming/normalization is invented; the shared instruction
limit, HTTP body limit, provider deadline and response resource limits still apply.
Blank instructions remain invalid. UI/prompt guidance recommends useful prose;
schema validity alone is not evidence of useful or technically true instructions.

There is no arbitrary-Markdown payload/path. Existing Markdown within saved
strings stays readable; do not sanitize by silently rewriting historical prose.
Use the existing safe Markdown presentation boundary. Scope validation restricts
what is stored; it cannot prove that arbitrary prose never contradicts a fact.
The prompt and human review must surface that limitation.

### Lossless construction and semantic no-op rule

Clone from verified raw saved evidence. Overlay overview only if selected. For a
gettingStarted replacement, copy each mapped original step's raw object, overlay
only description and command, and put it at the declared new position. New steps
contain exactly the two declared fields. Unchanged root/storage metadata is not
model-editable; preserve supported unknown saved content through fixed projection.
Removal discards that step only, with its complete before snapshot in the diff.

There is no arbitrary root JSONB prose document in the current SQL schema:
overview is text and getting_started is the extensible JSONB array. Unknown keys
inside saved step objects are preserved recursively, including unchanged nested
objects. Unknown root keys in a retained generation snapshot stay in that private
original snapshot; they are not new editable/public fields or instructions to
invent SQL columns. New root/value keys from the provider are rejected. An
unrecognized future storage shape requires explicit compatibility review rather
than silently projecting away content. Known malformed steps remain ineligible;
never use schema stripping to turn them into an apparently valid base.

Do not spread user keys into prototype-sensitive objects. Preserve raw JSONB
extensions, nested arrays and large numeric values without an ordinary Number
round trip. Reuse the DB Schema source-text/evidence and safe raw-response approach
in a **scoped README path**, with fixed SQL projection for `getting_started`.
Current schema numeric-fidelity work is a pattern, not proof README is covered.
No numbers become strings, no public BigInt DTO and no unchecked raw interpolation.
Reject inconsistent/insufficient exact evidence. JSONB's retained numeric value
is authoritative; pre-JSONB whitespace, object-key order and exponent spelling
are not promised. Decoded Number equality is never an exact-value check.

Accept only an actual change in the complete editable payload, including meaningful
array order and retained metadata placement. Object-key ordering is not a change.
Do not use rendered Markdown equality: null and empty command have different stored
values even if a renderer presents them similarly. A semantically identical
candidate returns shared **422 no_changes / new_preview**, including regeneration
and stale-source requests. It neither creates a ready proposal nor rebinds source
provenance. An explicit unchanged-content source-reaffirmation workflow is **not**
part of this initial proposal; see the review decisions in Section 14.

## 3. Complete delta — PROPOSAL

Add only optional `SystemDiff.readme`, `affectedSections:["readme"]`. Compute the
normal canonical diff against identical canonical data, retaining its established
empty sections; set `hasChanges:true` for a real README delta. No fake product,
architecture or dataModel change is introduced.

```ts
type ReadmeDelta = {
  before: EditableReadme; // complete stored editable fields, step extras included
  after: EditableReadme;
  changedFields: ('overview' | 'gettingStarted')[];
  gettingStarted: {
    added: { afterIndex: number; after: Step }[];
    removed: { beforeIndex: number; before: Step }[];
    changed: { beforeIndex: number; afterIndex: number; before: Step; after: Step;
      changedFields: ('description' | 'command')[] }[];
    positions: { beforeIndex: number; afterIndex: number }[];
  };
};
```

Here Step in snapshots includes its retained raw extensions. `changedFields` uses
the written field order; step changes compare only the two editable fields, with
complete before/after snapshots. Added is null-mapped outputs in ascending output
index; removed is unreferenced sources in ascending source index; changed and
positions sort by afterIndex then beforeIndex. Positions includes every mapped
step whose index changed, including shifts caused by insertions: label it
“position changed,” not an invented assertion that the user deliberately moved it.
An unchanged overview/array is still present in the full before/after payload.
No hidden metadata replacement operation exists. These rules make duplicate
prose, reorder-only edits, nulls and extension attachment independently reviewable.

## 4. Durable customization and authoritative selection — PROPOSAL

**VERIFIED LIMITATION:** S5 snapshots preserve content, but do not by themselves
establish customization ownership. Current README selection prefers a fresh row
across slots. Checking only the selected origin could miss an earlier review,
and source reversion could select old generated prose instead of customized prose.

| Approach | Assessment |
| --- | --- |
| Current selected origin / frontend flag | Reject: not durable across slots, revisions, clients or source reversion. |
| New map state column/table containing protection and head | Feasible, but adds a migration and duplicated state requiring atomic reconciliation with receipts/events. Keep as fallback if evidence retention cannot be guaranteed. |
| Existing committed review evidence, with sticky protection and reviewed-head selection | Recommended minimum: use existing proposal/receipt, revision event and generation lineage atomically; no new persistence structure initially. |

Protection becomes permanently required for the map after its **first successful
README Apply**, including a reviewed regeneration. No attempt to infer whether
the human personally typed the prose: the accurate label is “reviewed README
customization,” not human authorship or verified setup. Reject/Preview alone do
not activate protection. No retrospective classification of legacy content.

Derive the first-reviewed revision and latest reviewed generation from committed
README events joined to their applied proposals, original receipts and matching
review_edit snapshots. Require map, proposal, applied revision, parent, payload
and generation agreement. A candidate signal in any of these stores with missing
or contradictory partners fails closed; it never means “not customized.”
No expiry cleanup may delete successful receipts/evidence needed for this guard.
Rejection's terminal storage is not customization evidence.

Migration 014 supplies generic JSONB and cross-map proposal/revision constraints;
015 already allows README review_edit and parent lineage. No application history
pruning path was identified in the inspected lifecycle. These are application
invariants, not database-enforced immutable ledgers or native verification. Future
retention/deletion policy must retain a durable latch/head or introduce separately
reviewed persistence before deleting its evidence. Map deletion may cascade normally.

Once protected, **the latest successfully applied README generation is the head**,
even when stale. Do not fall back to an older generated or reviewed row merely
because it matches current inputs. Extend README's resolver, inventory, capture
and current export consistently, without changing other artifact kinds. Legacy
current-slot GET compatibility may still yield 404 when that slot has no row;
it must not become alternate current/export authority. Tracked GET remains the
authoritative path. Resolve a missing/corrupt protected head as unsafe, not by
resurrecting another generation.

Proposed owner history metadata supplies the UI state without changing existing
ReadmeRecord content envelopes:

```ts
type ReadmeProtection = {
  required: boolean;
  firstReviewedRevision: number | null;
  reviewHeadGenerationId: string | null;
};
```

False requires both null; true requires both valid and linked. Preview includes
the captured protection snapshot; Apply includes the committed snapshot. Owner
history list with limit 1 can supply current state to the editor. Old receipt
replay retains old state, so it never supersedes an authoritative refetch. Public
readers need not receive new owner-only history/private evidence.

## 5. Shared Preview wire and immutable base — PROPOSAL

Reuse credentialed shared endpoints and Origin/session/owner/release checks:

```http
POST /maps/:id/changes/preview
Content-Type: application/json
Idempotency-Key: <new UUID for a deliberate new request>
```

```json
{"instruction":"Shorten the introduction and review the setup steps.","context":{"activeView":"readme","selectedTarget":null},"expectedBaseRevision":8}
```

The client does not submit its Markdown, artifact payload, operations, head or
private provenance. R is the authoritative **current project revision**, not the
README storage version V or its original source revision S. V and S may be older.
R, V and S are integers in the established 1–2147483647 revision range, V/S ≤ R;
map/proposal/generation identities follow existing UUID validation. Source and
payload evidence hashes are validated 64-character lowercase SHA-256 values.

```ts
baseArtifact: {
  artifactType: 'readme'; version: V; generationId: G; sourceRevision: S;
}
```

Capture canonical raw text/system at R, exact saved editable record, original
generation/snapshot/source binding, payload fingerprint, protected selection,
head/slot tokens, original input/generator/policy, actor and instruction digest.
Persist the evidence privately through the shared proposal store. No prompt or
raw private evidence enters public output. Provider receives the allowed source
projection, known editable fields and base step indices, not unknown extras.

README-specific base eligibility differs deliberately from S4K's fresh-only base:
verified fresh **or verified stale source_changed/generator_changed** content may
be reviewed against current R. Validate old source evidence under its recorded
policy, then validate the candidate under the current README policy. Do not
mislabel the old base as fresh. Missing/unverified/legacy-source-unknown bases
are not editable; malformed known fields or payload/source corruption are invalid
bases. Preserve broader legacy read/owner inspection. Unprotected legacy may be
explicitly regenerated through POST, retaining its archived source-unknown copy;
protected broken evidence cannot be bypassed through generation.

Release all database locks/connections before provider work. Reuse structured
generation, cancellation, deadlines and existing correction/fallback limits, but
strictly validate README operations and server-construct the candidate/diff.
No canonical/artifact publication occurs during Preview.

Before saving ready, acquire parent map → proposal → README rows, re-read coherent
canonical R and exact text, selected head, generation, protection and slot state.
Require the captured identities and current policy; then settle existing admission
in its established lock order. Any revision advance conflicts even with identical
canonical JSON; any selected-head replacement conflicts even at unchanged R.
Supporting API/schema/ADR regeneration at the same R is not a prose-input conflict.

HTTP **201** ready/replay uses the existing v1 shape, with these scoped additions:

```ts
{
  contractVersion: 1, mapId, proposalId, status: 'ready', baseRevision: R,
  context: { activeView: 'readme', selectedTarget: null }, createdAt, expiresAt,
  summary, operations, diff, affectedSections: ['readme'], baseArtifact,
  protection, warnings, artifactImpacts,
  artifactImpactsContext: { asOfRevision: R + 1, semantics: 'proposed_revision_snapshot' }
}
```

`summary` and warnings are validated/server-derived review descriptions, not proof
of executed setup. Preserve the established inventory meaning: impacts describe
registered artifact freshness against unchanged canonical data at hypothetical
R+1; do not claim the old stale README becomes fresh in that inventory before
publication. The proposed replacement's intent is shown by its delta. After Apply,
freshness is recomputed from actual committed state. No invented downstream
invalidation or automatic regeneration is introduced.

Same key + normalized request replays the original persisted ready outcome,
including after expiry, Apply or later changes, without recapture, new AI, charge
or expiry extension. Changed body conflicts. Preserve established in-progress,
failed/uncertain settlement and terminal replay rules. Revalidate immutable exact
evidence for lossless replay; corruption fails safely rather than manufacturing
a replacement response. Frontend must not equate replayed ready with still-applicable.

## 6. Atomic Apply, Reject and durable receipts — PROPOSAL

```text
POST /maps/:id/changes/:proposalId/apply
{"approved":true,"expectedBaseRevision":8}

POST /maps/:id/changes/:proposalId/reject
{"rejected":true,"expectedBaseRevision":8}
```

No new key, replacement body or client operations. Keep authentication/Origin/
owner and proposal's original base matching before terminal replay. Authorized
applied replay returns the original persisted receipt **before** current revision,
head, expiry or policy checks. Preserve existing release-interlock precedence.

New Apply locks parent map → proposal → README artifact rows across slots. Verify
ready/unexpired/current policy and canonical R/text, protected state and head;
reconstruct from exact captured raw record + original operations. Verify complete
candidate, delta, affectedSections, warnings, source bindings and fingerprints.
Do not trust saved model summaries/diffs as authority. No provider or quota charge.

One existing revision transaction must perform all or roll back:

1. Project the reviewed fields with fixed SQL, preserving mapped raw step extras.
2. Advance maps.current_revision R→R+1 and timestamp, **without assigning maps.data**.
3. Insert exact canonical R+1 snapshot and versioned readmeEvent/proposal binding.
4. Insert README version R+1 only; occupied slot is a conflict, never overwrite.
   Preserve original createdAt, assign the real update timestamp.
5. Publish a new UUID review_edit snapshot, parent G, sourceRevision R+1. Compute
   the **current** full-system input fingerprint/policy/generator at R+1 (same
   canonical data as R), not a stale base's old fingerprint/version. This marks
   reviewed content compatibility, not an AI generation or historical source approval.
6. Validate the new protection/head evidence, attach/resolve this exact generation
   and require fresh current metadata. Persist the complete receipt and applied
   proposal transition in the same transaction.

Publication validation can use the staged event/proposal/receipt participants;
it must validate the complete final combination before commit, not require a
previously committed receipt midway through its own transaction. Failure at any
stage, including attachment/inventory/receipt, throws and rolls back all writes.
Existing API/schema commit functions are fixed-kind; a small scoped README
participant is required rather than pretending they accept arbitrary payloads.

HTTP **200** returns the persisted v1 receipt (first success and original replay):

```ts
{
  contractVersion: 1, mapId, proposalId, status: 'applied',
  previousRevision: R, revision: R + 1, version: R + 1, appliedAt,
  summary, data, // complete unchanged canonical MapprSystem
  diff, affectedSections: ['readme'], baseArtifact,
  readme, // complete committed ReadmeRecord + existing tracked S5 metadata
  protection, warnings, artifactFreshness,
  artifactFreshnessContext: { asOfRevision: R + 1, semantics: 'transaction_snapshot' }
}
```

`readme` is fresh/inputs_unchanged, source/current R+1, new generation UUID,
`isCurrent:true`, `inspectionOnly:false`, `readMode:"tracked"` at commit. It is not
a full Markdown snapshot or perpetual cache authority. Other artifacts retain
their actual registered freshness; no canonical data change invalidates them here.
Receipt raw numeric extensions must retain exact JSONB value evidence on first
send and replay. Never rebuild a receipt from today's head.

Reject returns existing HTTP 200 `{contractVersion:1,mapId,proposalId,
status:"rejected",baseRevision:R,rejectedAt}`. Replay returns that original receipt.
Original proposal-base matching does not require today's map still at R. Retain
shared ready/terminal/expiry behavior; Reject cannot undo Apply. Parent/proposal
locks serialize both winner orders and duplicate Apply to one terminal outcome.
No canonical/artifact/protection change and no new charge/refund on Reject.

After uncertain Apply acknowledgment, retry **same proposal + original body**;
never automatically create another generation or approve a new proposal. Refetch
canonical map and tracked README after recovery, respecting revision high-water
and generation identities. An old receipt must not replace newer cache state.

## 7. Regeneration enforcement and stale recovery — PROPOSAL

Before protection, retain existing explicit initial/replacement POST behavior
where source/head checks succeed, with existing usage accounting and archival.
Add **README-only strict canonical revision + authoritative head + same-slot/input
CAS** before any hybrid editing enablement. Capture before AI; recheck inside
the existing parent-map publication transaction. Do not alter ADR selective-input
publication or global hash rules.

After protection, existing `POST /maps/:id/readme` must return proposed **409**:

```json
{"error":"readme_review_required","message":"Review a README replacement before publishing it."}
```

This fixed legacy-generation-route error is a **new contract decision**, not an
existing shared change error. Check owner/readiness first, then protection before
quota admission or provider work. Do not reinterpret old `{}` requests as accepted
proposals, return a misleading 201, auto-approve or charge for this denial.
Recheck protection under the parent lock before publication too. A generation
already running when first review commits cannot publish: R/head/protection CAS
fails, its existing hold/failure handling settles without artifact/usage success.
If generation wins first, the older review proposal conflicts instead. Both paths
must use the same map lock; application prechecks alone are insufficient.

New frontend Regenerate for an existing saved record uses shared Preview with an
explicit replacement instruction. No new request mode or provider-only approval
endpoint is needed. Initial missing content still uses explicit POST. Generated
empty `{overview:"",gettingStarted:[]}` with verified provenance is a valid base;
it is not missing. A missing protected head is an integrity failure.

| Situation | Required behavior |
| --- | --- |
| Canonical change; no proposal | Keep latest reviewed prose, mark stale against current inputs, owner structured inspection only; current Markdown/copy/download denied. No auto replacement. |
| Review replacement | Capture saved stale head plus current R/source context; show complete prose delta and explicit stale-base warning. Proposal has no publication effect. |
| Rejected replacement | Keep same head/protection/content/source metadata and stale status; original rejection replays. |
| Applied replacement | Atomic R+1 reviewed generation, new truthful source binding, old content/evidence retained; refetch current composite Markdown. |
| Semantically identical candidate | 422 no_changes, no ready proposal/rebinding. Old custom content remains stale if its inputs differ; explain this limitation rather than silently certifying it. |
| Concurrent canonical edit or reviewed README edit | 409 revision/head conflict; preserve saved head, refresh and deliberately request a new preview/key. |
| Uncertain Apply response | Same-proposal recovery; original receipt, no double publication. Do not label failed network acknowledgment as rejected. |
| Source A→B→A, same latest reviewed head | It can become fresh again only if its original full input fingerprint and generator policy match A. Its original sourceRevision/publication remain unchanged. |
| Source reversion with a later reviewed head | Latest reviewed head remains selected, even stale. Never resurrect an older A generation over later reviewed B prose. |
| Unverified/corrupt protected evidence | Fail closed; inspection only where integrity permits. No legacy POST escape, invented provenance or automatic reset. |

Unrelated canonical changes still advance R and conflict pending proposals even
when prose is unaffected. This strict rule is intentional for review, and separate
from freshness (which compares full input content). Same-revision supporting link
changes require only Markdown refresh, not prose regeneration or a new revision.

## 8. Error, authorization and accounting compatibility

Reuse established owner session, no-new-cookie mutation, Origin, parameter/body,
revision-readiness, no-store/Cookie variation, credentialed CORS and release checks.
No public/shared link grants edit/history rights. Never expose prompts, raw private
evidence, diagnostics or private user strings in errors.

Shared errors retain `{error,message,requestId,retry,details}` and their registered
statuses. Extend **README-scoped fixed wording** for API-specific artifact errors;
do not globally change accepted API/schema messages.

| Case | Proposed reuse: HTTP / code / retry |
| --- | --- |
| Bad request / missing established session / Origin / non-owner | 400 invalid_request; 401 session_required; 403 origin_not_allowed; concealed 404 not_found, all none |
| Unsupported target/field | 422 unsupported_scope / none (context); 422 change_not_valid / new_preview (operations/candidate) |
| Missing or unverified generation | 409 artifact_not_ready / none |
| Malformed/edit-ineligible saved base | 409 invalid_base_artifact / none |
| Verified stale base | Eligible for this scoped review, not an artifact_stale refusal; current tracked/export still use S5 artifact_stale |
| Canonical advance / selected-head change | 409 revision_conflict or artifact_conflict / refresh_map |
| Wrong proposal base / obsolete evidence-policy | 409 proposal_mismatch / none; 409 proposal_obsolete / new_preview |
| Invalid candidate / no-op | 422 change_not_valid or no_changes / new_preview |
| Expired / rejected proposal Apply | 410 proposal_expired or proposal_rejected / new_preview |
| Daily/attempt allowance | 429 daily_limit_exceeded or attempt_limit_exceeded / none |
| Global capacity / in progress | 503 capacity_exceeded / same_request; 409 preview_in_progress / same_request |
| Provider validation / timeout | 502 change_generation_failed; 504 generation_timeout, new_preview |
| Temporarily unavailable / unknown failure | 503 temporarily_unavailable / same_request; 500 internal_error / same_request |

Reuse existing feature/revision/policy interlock errors as registered. Protection
evidence infrastructure failures map to shared 503 temporarily_unavailable; do
not let an unregistered code become a generic 500. Existing artifact GET/POST
infrastructure keeps its artifact_safety_not_ready convention. The new legacy
POST readme_review_required envelope above stays local to that route.

Ready Preview consumes the existing one successful admission unit; failures,
holds, retry/timeout/uncertain outcomes retain current ledger rules. No separate
“regeneration proposal” allowance, refund on Reject/expiry or new billing model.
No quota or AI use in Apply/Reject/history/GET/export. Only preview_in_progress
requires the established Retry-After:2; do not invent quota Retry-After headers.
Preview replay has Idempotency-Replayed:true with 201; terminal Apply/Reject replay
has that header with 200. Existing 100 KB body and trimmed 1–2000-character
instruction bounds remain, as do current TTL/admission configuration constraints.

## 9. Generation/edit history and persistence — PROPOSAL

Retain S5 generations for generated and reviewed payloads, including parent UUID,
original sourceRevision/input/generator/policy and real publication timestamp.
Archive replaced unverified legacy rows with unknown source, never fabricate a
source or claim past approval. A reviewed edit proves approval of the two fields,
not that commands ran or technical decisions were approved retrospectively.

Persist this event in R+1 map_versions.change_metadata alongside existing audit:

```ts
readmeEvent: {
  eventVersion: 1, revision: R + 1, proposalId, baseArtifact,
  diff: ReadmeDelta,
  publication: { generationId, parentGenerationId: G,
    version: R + 1, sourceRevision: R + 1 }
}
```

The enclosing established change metadata retains operations, validation policy
and SystemDiff. Do not persist raw prompts publicly. Event readers must validate
all revision/proposal/base/delta/publication bindings and fail safely on malformed
evidence. For an established owner, adjacent
`/maps/:id/diff?from=R&to=R+1` exposes diff.readme for a recorded README edit;
ascending intervals also return optional `readmeEvents`, each exactly
`{revision,proposalId,baseArtifact,diff,publication}` from the validated event.
Arrays contain only `(from,to]`, ascending by revision; absent when no such events.
Wider intervals never fabricate a net prose diff across regenerations. Existing
reverse canonical comparisons do not synthesize reverse README history.
An exposed README event sets hasChanges true even with unchanged canonical data.
For non-owners, omit README-specific delta/events entirely and retain existing
canonical/API/schema response behavior; do not use private README events to alter
their hasChanges result. This owner-only projection is a proposed shared-reader
extension, not existing behavior, and needs explicit compatibility fixtures.
Never expose the private capture. Owner-only README history is the initial
inspection UI, not a new public archive browser.

Proposed **README-specific**, owner-only history routes:

```text
GET|HEAD /maps/:id/readme/generations?limit=20&cursor=<opaque>
GET|HEAD /maps/:id/readme/generations/:generationId
```

List v1: `{contractVersion:1,mapId,artifactType:"readme",currentRevision,
selectedGenerationId,readMode:"history",inspectionOnly:true,protection,
generations:GenerationMetadata[],pagination:{limit,nextCursor}}`.
Detail replaces generations/pagination with `generation:{...GenerationMetadata,
document:{mapId,version,overview,gettingStarted,createdAt,updatedAt}}`.

GenerationMetadata is exactly `{generationId,origin,sourceRevision,
sourceFingerprint,generatorVersion,publishedAt,recordedAt,parentGenerationId,
proposalId,appliedRevision,selected,freshness}`. Origins are generated, review_edit
and public legacy_archive (stored legacy/legacy_edit). Generated/review fields
have known source/hash/version; legacy source/hash/version and original
publishedAt are null, but its real archive recordedAt is known. Only review_edit
has proposalId/appliedRevision, backed by the joined receipt/event; other origins
have nulls. Parent is recorded UUID or null. Freshness is current compatibility
using existing S5 status/reason, independently from selected, never approval.
Protected selection follows Section 4. Full exact step extension data is retained
within these owner-only editable snapshots; arbitrary archived root columns,
private evidence and unknown root diagnostics are not projected.

Reuse the ADR history implementation's **security/timestamp techniques**, not its
content DTO or as-if-generic dependency semantics: establish owner before archive
counts/cursors, scope by map/type, bounded read-only repeatable-read per request,
strict canonical keyset cursor map/version/time/UUID and boundary validation.
Default 20, maximum 50, descending `(published_at,id)` recording keys; limit+1.
Metadata recording times are canonical six-fraction UTC without a Date roundtrip;
generated/review publishedAt equals recordedAt, whereas legacy original publication
is unknown/null. Saved payload date strings use the calendar-valid, explicit-zone
grammar of `validAdrHistoryTimestamp(value,false)` in `src/services/adrHistory.ts`
and are copied verbatim, not padded/replaced with recording time. Pagination requests
are separate snapshots. No export/restoration from history, quota, writes or AI.
No arbitrary archived JSON endpoint. Detail HEAD follows GET auth/status/headers
without a body. Require no-store/Vary Cookie, current-revision header and detail
generation header matching the response. Fixed safe history errors follow existing
owner-history conventions, with no diagnostics; capture exact fixtures later.

This is an initial history contract proposal requiring frontend review; do not
assume ADR routes already provide README history. There is **no promise of exact
old complete Markdown**, historical support selection, technical sections or render
fingerprint. Snapshots preserve prose/source evidence; current Markdown is newly
assembled. Inspection must state that distinction.

**Persistence recommendation:** no additional table/column migration is presently
required beyond existing 010/014/015 structures. New scoped publishers/readers,
JSON event validation, lossless projections and retained-evidence selection are
required code. Native verification must confirm constraints, FK/retention and
query performance. If evidence retention cannot support the sticky guard, stop
and propose a durable head/latch migration explicitly; do not implement a partial
guard. No migration is created, rerun or authorized here.

## 10. Source-summary and truthfulness policy — PROPOSAL

The user-approved additional prompt input is precisely:

```ts
{
  meta: system.meta,
  product: { summary: system.product.summary },
  features: system.features,
  techStack: system.techStack,
  architecture: system.architecture,
  developmentPlan: system.developmentPlan
}
```

Other product fields are not silently added. Canonical Database, generated schema
contents, API contents, ADR prose, Environment Variables and Deployment remain
excluded prompt inputs. Optional artifact links are renderer inputs only. Preserve
the conservative **full canonical system fingerprint**, even though the prompt
projects fewer fields; no selective dependency redesign is authorized.

Propose README-only generator marker **readme:hybrid-v1** for the changed prompt
and truthfulness policy, and a separately versioned README operation/validation
policy (`contract:1, operations:readme-v1, prompt:readme-v1`, same S5 artifact
policy). Existing generator values in retained snapshots never change. Old output
is generator_changed/stale under the new policy and remains owner-readable; no
automatic regeneration/backfill. Proposal provider identity is independently
versioned, not fabricated as the original source's AI model identity.

Clearly label overview/setup as generated or reviewed documentation based on
evidence, and setup as **suggested instructions, not operationally verified**.
Do not claim repository scripts, paths, ports, credentials or environment values
exist merely because a stack is selected. Prefer null command when no grounded
literal command is available, with explanatory prose for the user's required
configuration. Empty/unknown steps remain representable; never invent validation
success from their presence. Explicit source facts may be restated; extrapolated
prose and commands must not be presented as approved architecture or execution
evidence. Unknown extensions are data, not prompt instructions or proof.

New model output must strictly match the two known content fields (generation)
or exact operations (Preview). No permissive Zod stripping that silently accepts
extra unsupported changes. Prompt grounding and structural validation cannot
prove all prose facts; review must make this boundary visible. No string-matching
heuristic is a historical-truth guarantee.

If fixed suggestion/provenance labeling changes exported Markdown, propose
README-only **readme-render:v2**, keeping generator and renderer identities separate.
Renderer-only changes alter render fingerprints, not source bindings or generation
UUIDs. Do not change shared techArchHash, ADR versions or other view renderers.

## 11. Composite Markdown and export integrity — PROPOSAL

**VERIFIED:** S5 assembles README in one snapshot; its fingerprint hashes primary
generation, canonical revision, optional support generation/status identities,
dialect and renderer version. API/schema/ADR regeneration at unchanged revision
can change that fingerprint without staling the stored prose. Fresh support
availability is not proof that a SQL/Mongo export passes its own renderability
checks; preserve those separate guarded exports and avoid claiming successful DDL
validation from a link. No support regeneration should call README AI automatically.

**VERIFIED FRONTEND GAP:** requestText currently returns Markdown text while
discarding the render fingerprint; optional header checking is insufficient.
artifactDocument rereads the primary and compares it; output helpers compare
rendered wrappers/text too, which catches some support drift but does not establish
composite identity when text is equal and a support generation changed. In-workspace
cache invalidation already invalidates README for API/schema/ADR regeneration;
that does not prove remote-tab/current output consistency.

Add a scoped adapter retaining `{markdown,currentRevision,generationId,
renderFingerprint}` as transport/cache state, **not a new backend content DTO**.
Require successful content type and all three identity headers; revision is valid,
generation UUID valid, fingerprint 64 lowercase hex. Header/body primary metadata
must agree. Malformed/error/HTML text, missing headers or stale/current mismatch
never enter the current Markdown cache. Preserve existing callsites through a
README-specific helper rather than weakening shared artifact behavior.

Use existing guarded `/maps/:id/readme/markdown` HEAD/GET semantics:

1. Fetch authoritative tracked README and require fresh/current, matching map and
   current canonical authority. Fetch HEAD to observe composite identity.
2. GET Markdown, retaining actual revision/generation/render fingerprint.
3. Recheck HEAD and tracked primary; require all observed composite identities
   equal and primary still matching. Any change fails delivery and requests refresh.

HEAD must execute the same coherent export selection/render identity path; do not
invent a cheaper unchecked fingerprint. This is a client protocol over existing
URLs/headers, subject to future offline and native verification. No lock spans
network requests, so it detects observed drift, not all future changes after the
last check. Keep map/session/revision epoch cancellation around the whole sequence.

Copy displayed Markdown only if its retained composite identity still matches a
fresh guarded observation; download checks before and after rendering/delivery
preparation. Never regenerate after a mismatch; refresh derived output explicitly.
Same-revision support changes invalidate the composite document even if prose is
unchanged. Do not mix cached older prose with newly fetched canonical sections or
reuse rendered Markdown under a new fingerprint.

Saved stale owner inspection remains **structured prose only**, clearly marked;
do not assemble it with current technical sections or offer normal current Markdown
copy/download. Historical prose is also inspection only. Returning to current
refetches tracked primary and guarded Markdown. A full reviewed prose proposal is
not a frozen full Markdown export: canonical R is bound, but optional links can
change independently. Show any technical preview as derived context, not editable
or included in the approved payload. Receipt freshness is a commit snapshot, not
a cached render authorization.

## 12. Frontend integration requirements — PROPOSAL

Keep the continuous README.md reader, outline and existing export UI. Add one
compact owner-only “Describe a change” entry point explaining “Introduction and
setup instructions only”; derive all other sections server-side. Do not add a
full-document textbox, ADR-style decision approval or multiple competing editors.

Reuse composer, request/replay keys, proposal review, Apply/Reject and conflict
patterns, but add exact README validators/diff renderer. Show full introduction
and complete ordered setup before/after, commands including null, added/removed/
changed/positioned steps and stale-base warnings. Long steps wrap accessibly;
controls remain keyboard reachable with stable focus and mobile sizing. Do not
hide removals or rely only on AI summary. Preserve a submitted proposal's immutable
evidence even if newer context is fetched; block stale Apply through backend CAS.

Use owner-scoped proposal/history/protection state distinct from current artifact
cache and session/map/revision epochs. Latest reviewed text can be stale; show
“reviewed customization” and source/current metadata, not “verified setup.”
Legacy content without evidence stays “saved/source unknown.” Regenerate on saved
content opens reviewed replacement; legacy POST denial prompts that workflow.
No automatic Apply, AI repair or regeneration on load/edit/conflict/focus.

After Apply/uncertain recovery, obey revision high-water rules, invalidate current
README/composite state, refetch tracked data and guard export afresh. Old ready
replay/receipts/history never overwrite newer canonical or artifact authority.
Owner history is read-only and has cancellation; current output actions are
disabled during stale/history inspection. Shared/non-owner readers keep existing
read behavior and cannot access edit/protection/history internals.

## 13. Bounded implementation and verification sequence — PROPOSAL

Each stage needs separate authorization and review. No work below started in R1.

| Stage | Smallest responsibility / gate |
| --- | --- |
| R2 contract reconciliation | Backend/frontend review this proposal, operation sourceIndices, no-op recovery, sticky protection/head, POST409 and history shapes; freeze only accepted decisions. |
| R3 source/publication foundation | README-only strict revision/head/slot CAS; lossless saved evidence; protected selection and staged committed-evidence checks. Add server POST protection before any reviewed edit can be exposed. Test with synthetic staged evidence; preserve other publishers. |
| R4 generation truthfulness | Add product.summary projection, README-only prompt/generator marker and necessary renderer label marker. Legacy/read compatibility; no automatic migration or generation. |
| R5 pure editing | Strict ops/base/candidate, source-index mapping, complete delta/no-op and scoped exact-number handling; no routes/provider activation. |
| R6 shared Preview | Artifact-bound capture, stale verified base review, provider dispatch, quota/replay/readiness; keep Apply unavailable until next stage. |
| R7 atomic commit | Scoped README publisher, R+1 unchanged canonical data, event/receipt/protection atomicity, Apply/Reject/recovery. Recheck old generation publication cannot overtake review. |
| R8 readers/fixtures | Owner generation/prose-edit history, mixed event readers, exact raw HTTP captures and all envelope/JSON/headers conformance fixtures; existing export behavior preserved. |
| R9 frontend | Reader/composer/review, stale/protection/history state and retained composite export protocol; responsive/offline tests; gate remains closed pending verification. |
| Later separately authorized verification | Isolated PostgreSQL locks/JSONB/retention/roles/atomicity, real provider only if authorized, browser/mobile/E2E and cross-view verification. Enablement/release require explicit separate approval. |

Required focused offline cases and transferred fixture evidence:

- Exact context/body/ops, unknown paths/keys, duplicate ops, empty/null/string
  boundaries, whole arrays and reorder-only changes, duplicate step prose,
  source index bounds/reuse, immutable input/canonical data and generated-empty base.
- Legacy readable but edit-ineligible fields/provenance; exact nested extras,
  prototype-sensitive keys, large/negative integers, decimals/exponents and
  distinct values Number collapses. Verify actual raw HTTP GET/Preview/replay/
  receipt/history and fixed JSONB projection, not stringify of rounded objects.
- Strict R/head/input/slot/protection CAS with controlled barriers: same-slot
  regeneration, cross-slot pending generation, competing reviews, canonical
  advancement with equal JSON, A→B→A including an older fresh unreviewed row,
  protected head corruption and no fallback, both publication winner orders.
- Old-client POST protection before admission and at publication; no AI/usage on
  denied starts; failure cleanup/rollback of work already in flight. Generated
  success before first review remains compatible. No new writes on replay/reject.
- Immutable Preview keys/body/expiry/failed ready recovery, duplicate Apply and
  Apply/Reject races, original receipt after expiry/later revision/regeneration,
  wrong-owner/base rejection, write-stage rollback and lost acknowledgment.
- Source-summary exact projection, prompt injection treated as data, absent
  command evidence, truthful labels, version transition and preserved old records;
  no new DB/schema/API/ADR/env/deployment prompt dependency.
- Impacts versus postcommit freshness, exact R+1 with maps.data unchanged,
  readmeEvent/receipt/generation linkage, malformed-event fail-closed, ascending
  `(from,to]`, no fabricated history net diff or historical complete Markdown.
- Coherent current-only export, GET/HEAD matching identity, missing/invalid
  headers/content type, support regeneration with equal/different Markdown,
  mid-export changes, renderer-only version changes and no AI regeneration.
- Established auth/Origin/session and no-store/CORS; quota capacity503 versus
  daily429, failure/uncertain settlement, no invented Retry-After. Existing S4K,
  schemas, ADR D0–D3C, canonical domains, README, env-vars and deployment regressions.

Versioned synthetic fixtures must distinguish pure validation inputs from actual
mocked HTTP captures and later native evidence. Transfer complete before/after,
raw response numeric files, checksums and sequence requirements. Frontend uses
scoped lossless parsing where raw numeric evidence is required; response.json()
alone cannot preserve all extension numbers. Test unsupported/ambiguous evidence
as failure. No historical/current record becomes authority merely by parsing it.

Native gates must prove real parent→proposal→artifact ordering, all participating
publishers, occupied-slot/FKs, exact JSONB source projection and numeric semantics,
receipt/history/head atomicity, true COMMIT uncertainty, read snapshot integrity,
microsecond pagination and retention/role isolation. Browser/mobile/E2E gates cover
credentials, stale/current/history separation, epochs, accessible review, clipboard/
download cancellation and cross-tab support regeneration. Mocks/source inspection
are insufficient native or operational-command verification.

## 14. Review decisions and limitations

The following are precise proposed additions, **not implied by R0 approval**:

1. Accept the exact readme discriminator/paths, sourceIndices operation-only
   mapping, full delta and shared v1 envelope additions. No new stored step IDs.
2. Accept sticky protection after any successful README Apply and **latest
   reviewed head selection**, including when stale. No auto fallback, reset or
   “discard customization” capability. Require retained event/proposal/receipt/
   generation evidence; use a new state migration only if that invariant fails.
3. Accept legacy POST409 readme_review_required rather than silently returning
   a proposal through a previously direct 201 route. Frontend must handle it.
4. Accept review of verified stale source_changed/generator_changed bases against
   current R, with exact original source identity. This differs from fresh-only
   API/schema Preview, intentionally and only for README recovery.
5. Accept strict no-op rejection even when a user would like to reaffirm identical
   prose against changed sources. Initial recovery cannot certify unchanged stale
   text; a future explicit source-reaffirmation policy would need separate approval.
6. Accept owner history metadata/protection and readmeEvent contracts, with exact
   stored fields but no reconstructed historical complete Markdown; review shared
   diff privacy projection before exposing any new event fields.
7. Accept proposed README-only version markers and migration-free evidence model,
   subject to implementation and isolated retention/SQL verification. The summary
   input itself and two-field scope are already approved and are not reopened.

No source contradiction blocks this **reviewable design**. It is not a frozen
wire contract or an authorization to implement. The largest technical dependencies
are the protected-head resolver, real transaction/evidence retention, README-scoped
exact-number handling and frontend composite fingerprint retention. Do not expose
half of the protection protocol or count existing S4K/schema mocks as README proof.

## 15. Git preservation and stop point

Pre-design SHA-256 inventory in operator Temp:
`mappr-readme-r1-preservation-baseline.json`, covering **263 existing backend**
and **284 existing frontend** nonignored files. Backend branch main, HEAD
`0866be45f221cd5579e1f252f582884538a9a850`; frontend branch main, HEAD
`b6cf06ddc5936566c4bd98fc507d8771d01fd98e`. Both indexes were empty. Existing dirty
implementation, tests, fixtures, contracts and reports were not staged/reset.
Frontend Git used only a command-scoped safe.directory exception; no Git config
was changed. Private/ignored environment/configuration files were not read.

Only `BACKEND_README_R1_HYBRID_EDITING_CONTRACT.md` is created by this task.
Final SHA-256 comparison against that original pre-design inventory passed:

| Repository | Verified result |
| --- | --- |
| Backend | All **263 existing nonignored files byte-identical**; this report is the sole added path; zero changed/missing existing paths. Branch, HEAD and empty index unchanged. |
| Frontend | All **284 existing nonignored files byte-identical**; zero added/changed/missing paths. Branch, HEAD and empty index unchanged. |

The comparison is saved in Temp as `mappr-readme-r1-preservation-result.json`.
Both backend and frontend `git diff --check` passed, exit 0. Explicit checks also
cover this untracked report: no trailing whitespace, balanced code fences and
all cited explicit source paths resolve in the inspected repositories. No original
baseline was overwritten to claim retrospective preservation. Ignored/private
files are outside this hash inventory and were not modified by this task.
No test/build/native/provider/service/browser/fixture-writing process is required
or run for this documentation-only stage. No migration, feature change, commit,
push, activation or deployment is authorized or performed.

**Final verdict: CONTRACT READY FOR REVIEW.** Next: independent backend/frontend
contract review of the enumerated proposals before any README implementation.
ADR D4, Database Schema P3 mounting, native/browser verification and all remaining
view/release restrictions remain unchanged. Stop after R1; do not start R2 or
another view automatically.

## 16. R2-FINAL — frontend reconciliation and final proposed contract

2026-11-28. **Current verdict: REQUIRES PRODUCT DECISION. Not frozen.**

Sections 1–15 are the preserved historical R1 proposal. This section takes
precedence for the **final proposed** README contract where it explicitly
clarifies or replaces R1 wording. In particular, it proposes replacing R1's
unchanged-stale-content limitation with an intentional source-reaffirmation
operation and replacing unconditional AI-ready accounting for that operation.
Neither change is user-approved by this reconciliation. No implementation,
contract activation or new allowance exemption is authorized here.

### 16.1 Evidence and compatible decisions

Read both backend reports and the complete frontend
`FRONTEND_README_R2_CONTRACT_COMPATIBILITY_AUDIT.md` at
`C:/Users/HomePC/mappr-client/frontend`. Its verdict is **COMPATIBLE WITH CHANGES**.
The two-field hybrid and product.summary inclusion are already user-approved.
Retain the frontend-compatible readme/null context, whole-array operations,
sourceIndices, complete exact deltas, unchanged canonical Apply, latest reviewed
head, sticky protection, all-writer CAS and protected legacy POST denial. No
architectural redesign, persistent step IDs or full-Markdown editing is proposed.

Targeted source verification for the disputed details:

| Actual evidence | Confirmed limitation / consequence for the proposed implementation |
| --- | --- |
| `src/services/changes/engine.ts`, `ChangeEngine.preview`, `replayPreview`, `fail` | Preview currently recovers admission, reserves a generating proposal, invokes provider, and settles ready through the AI admission adapter. There is no deterministic README branch. Replay precedes current-base checks inside the proposal transaction. |
| `src/services/changes/admission.ts`; `dailyAdmission.ts`; `src/services/dailyAdmission.ts` | The real adapter's ready calls successful generation settlement and inserts generation usage. Its reserve/ready/failed methods cannot simply be called for a free reaffirmation. Current real adapter also requires the approved 900-second TTL. |
| `src/services/rateLimit.ts`; `src/app.ts` | These inspected limits count AI usage; app JSON limit is 100 KB. No independent per-request HTTP rate limiter for this new deterministic operation was found. Do not claim an existing non-AI request budget protects it. |
| `src/routes/iterate.ts`, GET /versions | Selects `version,summary,created_at` and returns stored summary verbatim. It is not owner-private. Private README review text would leak if used as that revision summary. This is a prospective gap, not an existing implemented README leak. |
| `src/routes/diff.ts`; `src/middleware/mapEditAuthorization.ts` | GET/HEAD pass the mutation-only owner middleware. Current diff is shared/public under existing access policy and projects canonical/API/schema history only. New private README fields need their own request-snapshot ownership check. |
| `src/services/adrHistory.ts`; `src/routes/adrHistory.ts` | Proven owner-read, microsecond timestamp/canonical cursor and fixed error techniques exist. README content/protection/review DTOs differ and must not reuse the ADR parser unchanged. |
| `src/db/migrations/014_change_proposals.sql`, `015_artifact_provenance.sql`; S5 `saveGeneration`, `archiveUnverified` | Generic proposal JSONB, applied receipt, review_edit source/parent and retained row snapshots support the proposed records. Neither schema proves application append-only retention or authentic human authorship. |
| Frontend `src/components/ArchitectureCanvas.tsx` and its existing diff caller, as identified by R2 | Private README additions cannot enter ordinary retained/shared diff state without owner/session lifetime and cancellation changes. No such frontend changes were made. |

The R0/R1 investigations were not restarted. No live settings, database rows,
provider output, native locks or browser behavior were inspected. The previously
missing master handoff was not fabricated. Existing source/report limitations
remain distinct from future implementation and execution requirements.

### 16.2 Exact step mapping and independently verifiable deltas

These executable invariants close the frontend findings. They apply identically
to Preview, Apply reconstruction, receipts, recorded events and frontend validation.

1. A base contains N raw step objects; each has a string description and an
   explicitly present command that is string or null. Unknown nested JSON data
   belongs to that particular raw object. Repeated descriptions and repeated
   commands are valid and convey **no identity**.
2. A replacement supplies M strict known-field step values and M sourceIndices.
   Each nonnull source is a unique integer in `[0,N)`. Null means a new object
   containing exactly description and command. Unused sources mean removal.
   Mapping is bound to original G/V/S and the exact captured raw base, never a
   newly fetched array. No operations or stored steps acquire synthetic IDs.
3. Construct output j by copying the entire mapped original i safely, then
   replacing only its two known values; source null constructs a new known-only
   object. Preserve arbitrary nested keys, arrays, Unicode and exact JSON numeric
   values, including prototype-sensitive names as own data. Never merge metadata
   from another source or a guessed text match. No provider-supplied extensions.
4. Compare complete before/after payloads using lossless JSON value semantics:
   object-key order ignored, arrays ordered, strings exact, null distinct from
   empty string, numbers compared from exact evidence, not decoded Number.
   JSONB does not promise original pre-storage exponent spelling/whitespace.
   `9007199254740992` and `9007199254740993` are distinct. Do not hide metadata
   movement merely because the rendered descriptions/commands are equal.
5. Every full snapshot includes overview and the complete ordered setup array.
   Root changedFields is exactly the changed fields in overview/gettingStarted
   order. Step changedFields is exactly changed description/command in that
   order, and cannot be empty in a changed entry. Arrays and snapshots must agree.
6. Added is exactly null-mapped outputs (afterIndex order); removed is exactly
   unused sources (beforeIndex order). Changed contains exactly mapped pairs
   whose known values changed. Positions contains **every** mapped pair with
   different indices, including insertion/removal shifts. Changed and positions
   sort by afterIndex then beforeIndex. A pair may occur in both, with identical
   indices and consistent full snapshots; no duplicates within either array.
7. An unchanged complete payload in normal editing is 422 no_changes/new_preview,
   including a swap of truly identical objects. A metadata-distinct reorder is a
   real array change. Each supplied set_field must change its selected value:
   if one is redundant within an otherwise-changing request, reject it as
   change_not_valid/new_preview rather than silently strip it or record spurious
   removals/positions. When gettingStarted is equal, all its nested delta arrays
   must be empty. Overview-only edits still show the complete unchanged array.

**Historical mapping without operations:** do not infer sourceIndices from text.
Validate all snapshot objects and positional bounds. Build a partial bijection
from the union of changed and positions pairs; identical pairs across the two
arrays coalesce, conflicting source/output assignments fail. Exclude removed
source indices and added output indices, which are unique and cannot be paired.
The remaining unpaired source/output index sets must be identical; pair each
remaining index only with itself and require its full raw objects equal. Then:

- Check added/removed snapshots against the full arrays.
- For every retained pair require exact unknown-extension equality, and reconstruct
  its after object by overlaying only the two declared known fields.
- Recompute all changed/positions entries, their snapshots, order and changedFields
  from that bijection and require exact agreement with the recorded delta.
- Require every source and output accounted for exactly once. Missing position
  evidence, unexplained metadata mutation or an ambiguous/conflicting pair fails.

This reconstructs a complete positional mapping without stored sourceIndices in
the **public event**. The private proposal/audit still retains the original
operations. A public historical event must validate independently from its own
complete delta; authorization does not authorize guessing or filtering corruption.

Example conformance vector: raw base objects 0 and 1 share the same description
and command but have different exact metadata. Mapping `[1,0,null]` preserves the
second object's extras at output 0, the first's at output 1 and creates output 2
without extras. Positions is `[{beforeIndex:1,afterIndex:0},
{beforeIndex:0,afterIndex:1}]`; changed is empty if known strings did not change.
An insertion ahead of an existing step similarly records its index shift, not an
assertion about the user's historical intention to move it.

### 16.3 Explicit source reaffirmation — RECOMMENDATION REQUIRING APPROVAL

Recommend the frontend's intentional recovery, not an automatic no-op exception.
Extend the strict Preview request only for the readme/null context:

```json
{
  "instruction":"Reaffirm the unchanged README against the current project sources.",
  "context":{"activeView":"readme","selectedTarget":null},
  "expectedBaseRevision":8,
  "readmeIntent":"reaffirm_source"
}
```

Use the existing Preview URL, credentials, UUID Idempotency-Key and body limit.
When readmeIntent is absent, normal content editing applies. No other supplied
intent value is accepted, and the property is invalid outside README. For this
deterministic action, instruction must equal the literal above after the shared
instruction trim; arbitrary instructions are not silently ignored. Normalization
and the request digest include explicit intent. Omission is not an alias for
reaffirmation, even if AI returns equal text or the instruction sounds similar.

Server produces exactly this singleton operation, with no provider:

```json
[{"op":"reaffirm_source","path":"readme"}]
```

It is mutually exclusive with every content operation and carries no client
payload/sourceIndices. Eligible base: selected, complete, integrity-verified,
source-known README whose observed freshness is stale/source_changed or
stale/generator_changed. Include verified generated-empty content. Fresh bases
return no_changes; missing/unverified/legacy-source-unknown/corrupt bases retain
the existing scoped artifact_not_ready/invalid_base_artifact behavior. A protected
head may not be replaced by a more convenient eligible older record.

Extend the proposed ReadmeDelta, **for both intents**, as a strict union:

```ts
type SourceReview = {
  originalSourceRevision: number;
  originalSourceFingerprint: string;
  originalGeneratorVersion: string;
  reviewedRevision: number;
  reviewedSourceFingerprint: string;
  reviewedGeneratorVersion: string;
  staleReason: 'source_changed' | 'generator_changed';
};
type FinalReadmeDelta = ReadmeDelta & (
  | { sourceReaffirmed: false }
  | { sourceReaffirmed: true; sourceReview: SourceReview }
);
```

For content_edit: sourceReaffirmed is false, sourceReview is prohibited, and the
complete payload must actually change. For reaffirm_source: sourceReaffirmed is
true, sourceReview required, before and after are exactly equal including every
step extension, root changedFields and all four nested arrays are empty.
SystemDiff.hasChanges is true because **source provenance changes**, not prose;
affectedSections remains `["readme"]`. This explicitly supersedes R1's blanket
no-op rule for this intentional operation only.

SourceReview is server-owned: original revision/hash/generator agree with captured
base G; reviewedRevision is current canonical R, not V/S or publication R+1;
reviewed fingerprint is the current full-system/current-generator binding at R.
The same canonical JSON and current policy produce that binding at R+1. Record
the actual observed stale reason using S5's existing precedence. Do not claim a
full list of changed source facts when only this coarse comparison is available.
Historical sourceReview validation uses the recorded review policy/source at R,
not today's generator marker. Backend recomputes fingerprints from exact retained
SQL source evidence; frontend checks format and agreement with its authoritative
captured metadata, not a guessed PostgreSQL JSONB serialization of a JavaScript DTO.

Ready and Apply receipts retain the R1 envelopes and add required README-only
`readmeIntent:"edit_content"|"reaffirm_source"`. Absence in the request normalizes
to edit_content in the saved/returned README protocol. The source review is in
diff.readme, not client-authoritative fields or duplicated private evidence.
Use fixed private summary “Reaffirm the README source without changing its
content.” and a server warning stating no AI was called and setup was not
operationally verified. Do not add a misleading approval/status field.

Apply/Reject bodies and their 200 terminal semantics are unchanged. Apply rechecks
R, current policy, exact canonical/base/head/slot/protection and stale eligibility;
reconstructs an identical candidate, then atomically publishes R+1, a new UUID
review_edit generation parented to G, unchanged canonical data/content, current
source binding, event, protection and original receipt. This is a new reviewed
publication, never an update to G's original sourceRevision. Reject leaves G and
its source/protection unchanged. Normalized request intent, operation, delta flag,
source review, saved provider/processor identity and receipt must agree.

Keep readmeEvent version 1 and the public five-field event from R1; discriminate
content edit versus reaffirmation by diff.sourceReaffirmed. No new S5 origin is
needed: both are review_edit. Generation history exposes reviewKind derived from
that validated event, not from prose or UUID ordering. Reaffirmation is neither
AI generation nor command execution nor architectural decision approval.

### 16.4 Deterministic Preview admission and accounting — PROPOSED POLICY

**Recommendation: no AI call and zero AI-generation allowance units. User approval
is required.** Do not inject a no-op admission adapter globally or make client
intent a bypass of validation/release controls. Ordinary README content Preview
and direct initial generation keep their established AI accounting unchanged.

The smallest safe implementation is a scoped branch inside the shared Preview
service after strict request/context dispatch, preserving route authorization and
the existing availability interlock. It does not enter AI admission recovery,
reserve, ready or failed settlement. Every recovery/terminal path chooses this
behavior from validated persisted intent plus the immutable processor identity
`readme-reaffirmation:deterministic-v1`, not an untrusted caller switch. A forged
content proposal with that identity fails policy validation.

In one bounded revision transaction: lock owner map, look up the original key
and replay it first, validate canonical R, capture exact selected head/protection
under README row locks, validate eligibility, build equal candidate/full delta,
check deterministic request admission, and insert a complete **ready** proposal.
No provider window, generation_attempts row, generations usage row or AI hold.
Populate admitted_at/ready_at from the database clock; ready expiry remains the
approved 900 seconds, and the required lease_expires_at can use the existing
admission timestamp +180 seconds without representing an AI reservation. Validate
the non-AI configuration/TTL independently; do not bypass the common release gate
because an AI ledger is unused. R1's AI-ready lifecycle remains unchanged elsewhere.

Atomic insert avoids a durable partially generating deterministic request. An
uncertain COMMIT is recovered by the same actor/map/key/body; a saved ready result
replays at 201 with Idempotency-Replayed:true, including after Apply or expiry.
Changed intent/body under that key is idempotency_key_reused. If no proposal was
committed, a repeated request revalidates current state and may now conflict;
do not fabricate the lost response or silently rebase to a newer head.

**Request-abuse limits need their own explicit approval.** Existing 100 KB body,
1–2000 trimmed instruction range, UUID/context checks, owner/Origin/session checks,
availability gates and bounded SQL timeouts still apply. Current code supplies
no separate generic non-AI request budget. Recommend this narrow initial policy:

- Limit **new committed reaffirmation proposals** to 5 per actor/map and 20 per
  actor across maps in the rolling database-clock interval `(now−60s,now]`.
  Count all retained proposal states with the deterministic processor identity;
  Reject/expiry/Apply do not refund request-admission capacity. Same-key replay
  does not insert/count again. Invalid/no-op/rolled-back attempts create no row.
- Serialize this check with a dedicated, namespace-isolated transaction-scoped
  actor admission lock after map/proposal/README locks; count in a fresh statement
  and commit the proposal before releasing it. Do not lock other maps or reuse
  AI budget-lock keys. Multiworker native behavior must be verified later.

These are new **non-AI request-admission limits**, not additional AI allowance or
an unlimited free write path. Proposed exhaustion reuses 429 attempt_limit_exceeded,
retry:none, details:{}, with fixed README-reaffirmation wording “Too many README
source-review requests. Try again later.” No new error code, quota Retry-After
requirement or change to other scopes' messages is needed. The exact numbers and
scoped wording are part of the requested product decision, not existing behavior.
General ingress abuse protection remains separate; invalid-request floods are
not claimed solved by counting committed proposals.

AI allowance/global AI capacity exhaustion alone does not charge or deny this
approved deterministic operation; actual infrastructure failure still returns
the existing sanitized service error. If a release policy requires AI readiness
for the whole feature, it remains closed until separately reviewed—do not alter
flags in an accounting change. Content Preview never inherits this exemption.

Concurrent same-key requests serialize and replay. Different keys may each create
their own ready reaffirmation at the same base within those request caps; do not
alias keys or strand a caller behind an undiscoverable older draft. Content-edit
and reaffirmation proposals may coexist, but only one can Apply at R. The loser
conflicts after the winner advances R. AI work already running must fail its
readiness CAS and settle its own hold;
the deterministic branch cannot settle/cancel another proposal's allowance.
Apply/Reject/replays consume no AI units and retain original terminal receipts.
Distinct content and deterministic processor identities/policies are persisted
and validated on replay/Apply. These are additions to the still-unimplemented
README v1 proposal, not a policy rewrite of retained API/schema proposals.

**Technical finding:** 014 supports direct ready insertion and arbitrary processor/
policy JSON; 015 supports the resulting review_edit. No schema blocker was found.
The present engine/admission coupling requires a bounded scoped implementation;
configuration alone cannot provide it. If reaffirmation/no-charge/admission policy
is not approved, retain R1's honest no_changes limitation. Do not charge for a
deterministic action or trigger AI solely to fit the ledger without a new decision.

### 16.5 Sticky protection, head integrity and retention

Confirm R1's migration-free recommendation **subject to these explicit retained
evidence invariants**, not a claim of database-enforced immutability:

- Every successful README Apply, either intent, creates exactly one map_versions
  row P=R+1 with proposal_id, validated readmeEvent and identical canonical data;
  one applied proposal with original actor/map/context/intent/base and receipt;
  and one same-map/readme review_edit snapshot attached to version P.
- Its event revision, proposal.applied_revision, receipt revision/version, new
  record version, generation.source_revision and publication version/sourceRevision
  all equal P. Event/receipt publication generation matches the attached UUID;
  parent is the original baseArtifact.generationId, which remains retained.
  Exact payload/candidate/delta, source hashes/policies and unchanged maps.data
  must agree. Only permitted timestamp/publication metadata changes.
- After the first such commit, required is permanently true for the map. Compute
  firstReviewedRevision=min(P), reviewHeadGenerationId at max(P). Selected README
  must be that head whether fresh or stale. Never select by largest publication
  time, sourceRevision alone, first fresh match, matching text or input reversion.
- Any applied readme proposal, readmeEvent/diff marker or readme review_edit
  generation is a protection signal. Missing partners, duplicate/contradictory
  heads, missing attachment/parent or impossible bindings are unsafe—not proof
  that protection is false. Reject/generating/ready alone is not a signal.
- A→B→A can freshen **the same latest reviewed head** if its recorded input/policy
  matches A again, without changing its original source. An older A generation
  cannot displace a later reviewed B head. Same-hash generation replacements
  before protection remain retained; they never establish reviewed ownership.
- Unverified legacy has unknown source and no automatic approval/protection.
  Archive it on explicit eligible replacement as today, never on history GET.
  A source-unknown archive remains readable owner evidence but is not an editing
  or reaffirmation base. Missing protected evidence has no legacy POST escape.

Retain applied proposals and original ready/Apply responses, complete events,
generation snapshots and parent/source revision rows for the map lifetime. No
TTL cleanup of ready/failed work may prune successful protection evidence. Keep
the source-index operations privately for auditing, even though historical public
delta reconstruction does not require them. Map deletion retains existing cascades.

Existing 014/015 generic JSONB, origin enum, source/parent FKs, current-row pointers
and unique proposal-to-version relationship can store this atomically. They do
not fully enforce cross-kind/parent/source/event consistency; scoped SQL validators
must enforce it, and native tests must prove actual rollback/retention/roles.
No applicable application pruning path was identified; privileged deletion of all
evidence is outside this integrity guarantee. Partial deletion must fail closed.

If retention policy cannot commit to those invariants, the minimum fallback for
separate approval is a durable map-keyed README state row containing protected
flag, first reviewed revision and head generation, with same-map/readme ownership
checks and atomic update alongside receipt/event publication. It does not replace
the need to retain exact reviewed history. No such migration is currently required
by inspected storage or authorized here; do not introduce it speculatively.

### 16.6 Final proposed owner-history DTOs

The following is the exact proposed v1 owner-only projection, superseding R1's
abbreviated history DTO. All shown keys are required unless a union prohibits
them. Null is explicit, never omission. No unknown root keys are projected.
`UUID` means canonical lowercase validated UUID; `Revision` is an integer in
1–2147483647, bounded by currentRevision; `Hash` is lowercase SHA-256 hex.
`Utc6` is a calendar-valid `YYYY-MM-DDTHH:mm:ss.ffffffZ` string.

```ts
type Protection = {
  required: boolean;
  firstReviewedRevision: Revision | null;
  reviewHeadGenerationId: UUID | null;
};
type HistoryFreshness =
  | { status: 'fresh'; reason: 'inputs_unchanged' }
  | { status: 'stale'; reason:
      'source_changed' | 'generator_changed' | 'provenance_unknown' };
type GenerationMetadata = {
  generationId: UUID;
  origin: 'generated' | 'review_edit' | 'legacy_archive';
  sourceRevision: Revision | null;
  sourceFingerprint: Hash | null;
  generatorVersion: string | null;
  publishedAt: Utc6 | null;
  recordedAt: Utc6;
  parentGenerationId: UUID | null;
  proposalId: UUID | null;
  appliedRevision: Revision | null;
  reviewKind: 'content_edit' | 'source_reaffirmation' | null;
  selected: boolean;
  freshness: HistoryFreshness;
};
type HistoryDocument = {
  mapId: UUID; version: Revision; overview: string;
  gettingStarted: RawStep[]; createdAt: string; updatedAt: string;
}; // RawStep has the declared known fields plus exact retained JSON extensions.
type ReadmeEvent = {
  revision: Revision; proposalId: UUID; baseArtifact: ReadmeBaseArtifact;
  diff: FinalReadmeDelta;
  publication: {
    generationId: UUID; parentGenerationId: UUID;
    version: Revision; sourceRevision: Revision;
  };
};
type HistoryBase = {
  contractVersion: 1; mapId: UUID; artifactType: 'readme';
  currentRevision: Revision; selectedGenerationId: UUID | null;
  readMode: 'history'; inspectionOnly: true; protection: Protection;
};
type HistoryList = HistoryBase & {
  generations: GenerationMetadata[];
  pagination: { limit: number; nextCursor: string | null };
};
type HistoryDetail = HistoryBase & {
  generation: GenerationMetadata & {
    document: HistoryDocument;
    reviewEvent: ReadmeEvent | null;
  };
};
```

ReadmeBaseArtifact is R1's exact `{artifactType:"readme",version,generationId,
sourceRevision}`; its V/S are bounded by the proposal base R, not equated to the
current project revision. Detail's reviewEvent is the validated five-field
event, not raw change_metadata, instructions or private source evidence.

| Origin | Required combinations |
| --- | --- |
| generated | Known sourceRevision/fingerprint, nonblank original generatorVersion, publishedAt=recordedAt; proposalId/appliedRevision/reviewKind/reviewEvent null. Validate recorded source/policy/fingerprint without requiring today's generator version. |
| review_edit | Known source/hash/version and publishedAt=recordedAt; nonnull parent/proposal/appliedRevision/reviewKind/reviewEvent. Applied revision equals sourceRevision and saved version for these reviewed publications; event parent equals original base G. Kind is content_edit iff delta flag false; source_reaffirmation iff true. Validate receipt/event/request intent agreement. |
| legacy_archive | Map stored legacy/legacy_edit to this public origin only if its declared README snapshot is valid. sourceRevision/sourceFingerprint/generatorVersion/publishedAt/proposalId/appliedRevision/reviewKind/reviewEvent all null. recordedAt is real archive recording time, not original creation/publication. |

All parent IDs, when present, must resolve to retained same-map/readme evidence;
review parent is mandatory and exact. Generated/legacy parent is copied if recorded,
otherwise null; never manufacture a parent from chronological adjacency. Do not
infer supersession or approval from lineage. Snapshot row map/storage version,
payload hash and original source binding are verified before any projection.
Malformed payload/source evidence fails the request, not a filtered partial page.

Fresh items use inputs_unchanged; stale items use the actual current S5 reason.
Legacy is always stale/provenance_unknown. A historical item may be fresh but
unselected; selected may be stale. Missing is not an item freshness. Payload_changed
or contradictory snapshots are corruption, not an apparently valid archived item.
Unprotected selection follows verified S5 current-row selection, including a
fresh older source; a retained archive without an attached selected row is not
selected. A raw source-unknown row without a recorded generation has no invented
generation UUID: selectedGenerationId may be null even if legacy saved inspection
is available. List reads never archive/backfill it.

When protection.required is false, its other fields are null and no committed
review signal may exist. When true, both are nonnull, firstReviewedRevision ≤
currentRevision, and selectedGenerationId exactly equals reviewHeadGenerationId.
The selected generation may lie outside the page. Detail `selected` and each
list selected flag agree with that request snapshot's selectedGenerationId.
An empty retained history is a 200 list with [], nextCursor:null; a missing detail
is concealed 404. No missing schema/readiness failure is converted into empty.

**Timestamp and pagination rules:** preserve metadata directly from PostgreSQL
UTC microsecond projection, not Date.toISOString. generated/review publishedAt
equals recordedAt exactly; legacy publishedAt is null. Copy payload.created_at
and payload.updated_at verbatim to document dates after validation with the
explicit-zone/calendar grammar referenced in R1; preserve milliseconds, offsets,
spaces and fractional precision actually retained. Do not substitute current-row
dates or manufacture six digits in a saved document string.

GET/HEAD routes remain the R1 proposed README-specific list/detail URLs. List
accepts only one limit and one cursor, default 20/max 50; limit is canonical decimal
1–50 (no zeros/padding/signs/fraction/empty/repeats). Detail accepts no query keys.
Order by database `(published_at,id)` descending, using the recording column even
for legacy whose public publishedAt is null. Read limit+1 for continuation.
Cursor is unpadded canonical base64url UTF-8 JSON in fixed key order
`{v:1,mapId,at,generationId}`; at is exact Utc6 recording time, not sourceRevision
or a Date-roundtripped timestamp. Reject unknown/duplicate JSON keys, noncanonical
encoding, wrong map/version/time/UUID, missing boundary, or boundary time mismatch
as safe 400. Reauthorize **before** archive/boundary/cursor disclosures on every
request. Limit+1/boundary evidence must be internally valid, not a source of an
unchecked continuation. Each request is one bounded read-only repeatable-read
snapshot; multiple pages are not a frozen database snapshot.

**HTTP/privacy:** require an established owner session, not a newly issued cookie;
uniform 404 for missing/non-owned map or foreign/missing/wrong-kind generation.
Scope SQL by map and readme. No mutation, quota, provider, archival or regeneration.
Success 200 JSON `application/json; charset=utf-8`, Cache-Control:no-store, Vary
including Cookie and existing CORS variation; X-Mappr-Current-Revision matches body.
Detail alone has X-Mappr-Artifact-Generation matching requested/body generation.
No render fingerprint or export authority. HEAD performs identical checks/status/
headers, with no body, including errors.

| History failure | Exact proposed body / status |
| --- | --- |
| Invalid path/query/cursor | 400 `{"error":"invalid_request"}` |
| No established owner session | 401 `{"error":"session_required"}` |
| Missing/non-owned resource, cross-map/kind probe | 404 `{"error":"not_found"}` |
| Canonical revision readiness unavailable | 503 `{"error":"revision_not_ready"}` |
| Provenance infrastructure or protected-head safety unavailable | 503 `{"error":"artifact_safety_not_ready"}` |
| Malformed archived content/source/event or unexpected internal failure | 500 `{"error":"internal_error"}` |

Errors also use no-store/Vary Cookie, no source/generation/render headers or
partial content, and never include exception messages, identifiers, prompts or
archive counts. Owner proof precedes readiness/cursor/archive disclosure. Missing
or contradictory **protection** partners make protection unsafe (503), rather
than silently unprotected; malformed detail/event content fails 500. Shared change
requests retain their separate R1 registered error envelope, mapping protection
infrastructure failure to temporarily_unavailable, not an unregistered error.

Exact nested step extras are an **explicit owner-only historical projection
exception**, not a generic arbitrary-archive API. Preserve them losslessly while
excluding unknown snapshot root columns, private request evidence and diagnostics.
Transport JSON numbers as JSON numbers with validated exact raw fragments/source
evidence; frontend must read response text through its scoped lossless parser.
Ordinary response.json() can round values and is insufficient for exact approval.
Existing public current structured-read behavior is not widened to include private
history/review envelopes. No complete historical Markdown/render reconstruction,
historical copy/download, restore or current export bypass is provided.

### 16.7 Public /versions and owner-only /diff privacy

**Accept the frontend's prospective leakage finding.** Future README-only Apply,
including reaffirmation, must store map_versions.summary as the exact fixed text
**README documentation updated**. Keep owner-specific review descriptions in the
private proposal/receipt, not that public summary. Do not include intent, original
instructions, prose/commands, metadata or source-review particulars in /versions.
Revision and createdAt visibility remain as established. Owners see the same
fixed public summary there; their detailed record is in private history.

Add a narrow read projection safeguard: rows identified as README by readmeEvent,
diff.readme, or their joined README proposal use that fixed summary, even if the
stored summary is unexpectedly private or their README metadata is malformed.
This does not rewrite historical rows or alter unrelated canonical/API/schema
summaries. No new public revision fields. Do not fall back to raw private summary
because a README marker is incomplete. Future unsupported mixed canonical/README
write markers must also be redacted conservatively, not certify an invalid writer.

For /diff retain existing public canonical/API/schema semantics and validation;
add **request-snapshot established-owner verification** for README projection.
Mutation-only middleware is insufficient. Authorize within the coherent read
snapshot used to load revisions/events; no network/AI work or publication locks.
Non-owner callers remain permitted to receive their established public information,
not owner-only errors merely because README revisions exist.

Owner ascending interval rules:

- Require existing valid distinct endpoint revisions for that map. Inspect only
  recorded README events in `(from,to]`, ascending revision. Verify proposal_id,
  P=base R+1, map/source/head/parent/publication bindings, equal canonical snapshots
  for the artifact-only commit, exact delta/mapping/source review and supported
  event version. Detect orphan diff.readme/event markers; never silently skip one.
- Adjacent `to=from+1` with a README event exposes exactly that event's delta as
  diff.readme and also its five-field readmeEvents entry. They must agree exactly;
  presentation shows it once. No event means both fields absent.
- Wider ranges return recorded readmeEvents only; omit diff.readme, never compare
  current generations, collapse edits, or synthesize a net across regeneration.
  Keep other artifact arrays independent; frontend may merge visible events by
  revision with the existing canonical chronology without inferring causal links.
- Nonempty visible README events set hasChanges:true even for reaffirmation's
  identical prose. Reverse canonical comparisons remain supported as before, but
  have no synthesized README event array/reverse delta. Equal endpoints remain
  the existing invalid range. Malformed in-range owner evidence is a fixed safe
  500 internal_error, not partial history. Outside-range private events are not
  opportunistically added. Existing canonical/API/schema error contracts remain.

For non-owners omit diff.readme/readmeEvents, private summaries, operations,
source-review particulars and incidental event metadata. Compute hasChanges solely
from visible canonical/API/schema information; a README-only/reaffirm-only range
with identical canonical snapshots yields false. Do not run private event validation
and leak corruption through a public error when its visible records are valid.
Prefer SQL-scoped private-field projection while preserving inputs required by
existing public readers; never spread raw change_metadata into any response.
Public canonical artifact information is not removed to hide unrelated private
README history. Public route errors/headers must not echo private stored values.

All owner-sensitive diff/history/proposal/protection responses use no-store and
Vary Cookie. Frontend private diffs/history are owner/session/map/epoch-scoped,
not localStorage, generic persisted viewState or shared/module-global artifact
cache. Clear on access loss, session/map changes and scope retirement; canceled
requests cannot install late private content. Existing Architecture compare state
must be separated/cleared before it can consume README additions. Returning to
current refetches canonical/tracked/composite authority. No receipt/history payload
is promoted into the current cache merely because its revision number matches.

### 16.8 Composite export and source/version reconciliation

Accept the README-scoped verified render snapshot exactly:
`{markdown,currentRevision,generationId,renderFingerprint}`. It is client transport
state, not a new generated content DTO. Require successful Markdown content type,
valid 1–2147483647 revision, canonical UUID generation and 64-lowercase-hex render
fingerprint headers; all primary identities agree with trusted tracked authority.
No missing-header/legacy-text fallback. Preserve raw Markdown together with the
observed identity; never pair old Markdown with newly observed metadata.

HEAD → GET → HEAD on the existing guarded Markdown URL plus tracked pre/post
reads must observe equal revision/generation/render fingerprints, with current
map/session/owner/revision epoch checks at install/delivery. HEAD follows the
same current-only guard/selection/fingerprint path, not an existence shortcut.
Copy displayed Markdown/code verifies that displayed composite identity before
clipboard delivery; download guards the actual fetched render and rechecks before
file delivery. Failed checks never create a Blob/download/success notification.
Same-revision optional-artifact or renderer changes invalidate the composite
snapshot, even when text is equal. Refresh derived rendering only; do not call AI.

This detects **observed drift**, not a network-spanning lease, every unobserved
A→B→A intermediate change, or changes after the final observation. No locks span
client requests. History/stale inspection never supplies current Markdown or an
export bypass; inspection and returned current state remain separate. Other
artifact transport protocols are unchanged by this README-specific integration.

Retain exact product.summary projection and full-system input fingerprint from
R1. No DB/schema/API/ADR/env/deployment prompt input is added. Recommend the same
new README generator `readme:hybrid-v1` and renderer `readme-render:v2`; frontend
keeps original nonblank generator strings in historical evidence and compares
current compatibility through backend freshness, not a hardcoded “all versions
must equal v1” history check. Renderer version is represented by the opaque render
fingerprint; no extra response header or source rebind is needed. Historical old
versions remain intact; new policy may make them stale/generator_changed without
auto-regeneration. Setup remains suggested and not operationally verified, even
after review or reaffirmation. Reaffirmation's deterministic processor marker is
not an AI model or a new historical generator execution claim.

### 16.9 Required conformance fixtures and future verification

No fixtures/tests were added or executed in this documentation stage. Before
implementation acceptance, capture actual mocked HTTP sequences with exact raw
response text/checksums, separately from synthetic validators and native evidence:

| Area | Required positive and negative fixtures/tests |
| --- | --- |
| Content mapping | Duplicate descriptions/commands; metadata-distinct and identical swaps; shifted positions after insertion/removal; new versus mapped objects; changed+positions same pair; omitted/conflicting pairs; null versus empty; redundant operation; full-payload no-op; whole-array empty/generated-empty. Validate history bijection without operations. |
| Exact values | Nested objects/arrays and special keys; distinct huge positive/negative integers, precise decimals/exponents and retained relationship-like extras. Raw tracked GET → Preview/replay → Apply/replay → GET → adjacent/wider history; no rounding, metadata stripping or Number-based equality. Insufficient/tampered evidence fails. |
| Reaffirmation | Explicit literal intent, singleton op, equal raw payload/all nested extras, empty content delta, correct source review; fresh returns no_changes; no implicit upgrade of AI no-op; no mixed ops; no forged source hash; legacy/corrupt base denied. Both stale reasons and source/policy transitions. |
| Free admission | No provider, AI attempt/usage/hold/cleanup calls; exhausted AI allowance does not silently charge deterministic work; unchanged release gates still deny. Same-key replay before new rate checks, body/intent reuse conflict, different-key ready proposals with one Apply winner, rollback/lost COMMIT, exact rolling-window/cross-map/multiworker admission boundaries. |
| Apply/Reject | Both intents use original proposal/base receipts; new R/head/slot/protection/policy validation; no maps.data assignment; exact equal reaffirmation publication and new source; rollback at every required write; both race winners; original replay after expiry/regeneration; postcommit refresh failure remains committed. |
| Protected generation | Both legacy POST guard points; old generation versus first Apply, cross-slot and same-slot races, same-hash replacement, latest reviewed stale head and A→B→A; orphan/contradictory evidence never unprotects/falls back. |
| Owner history | Every metadata/nullability/origin/reviewKind combination; selected outside page, fresh-unselected/stale-selected, unarchived legacy and empty list; exact full steps and retained saved timestamps; source/event/payload/parent mismatch; private root exclusion. |
| Cursor/HEAD | Same millisecond different microseconds, equal times UUID tie-break, canonical base64url/UTF-8, duplicate/extra JSON keys, wrong map/kind, deleted or altered boundary, limit+1, pages with intervening publication, HEAD no body with same status/headers. |
| Public privacy | Put unique synthetic secrets separately in instruction, summary, overview, command, nested extras and source review. Anonymous/new-cookie/other-owner /versions and /diff must expose none; mixed public canonical/API/schema information stays intact. Corrupt private-only metadata cannot change visible public hasChanges/error; owner still fails safely. No leak via headers/details/fallback/spread. |
| Frontend lifetime | Access loss, map/session/foreground/tab changes, canceled/late same-revision requests, generic compare state and persistent/shared caches; no private retained data after scope loss. Higher revision triggers trusted refresh; old receipts/history cannot seed authority. |
| Export | Required headers/type and HEAD/GET/HEAD agreement; equal-text changed support generation, renderer-only changes, intermediate/late observations, stale/history blocking, copy/download failure cancellation and no AI refresh. |

Regress completed S4K, Database Schema, ADR D0–D3C and canonical domains plus
README/env-vars/deployment. Existing schema/ADR fixtures do not certify README.
Isolated PostgreSQL later must verify SQL JSONB projection, the rate admission
lock/query, source/head CAS, real constraints/roles/retention, transactional
event/receipt/head publication, timestamp/cursor precision and uncertain commit.
Browser/mobile/E2E must verify actual credentialed private state, accessible review,
clipboard/download and cache races. Neither is authorized or proven by this task.

### 16.10 Decisions, blockers and stopping point

| Decision / finding | Current status |
| --- | --- |
| Narrow scope, summary input, derived sections and unchanged canonical data | User-approved direction; retained, not reopened. |
| Positional mapping, metadata/diff reconstruction, protected latest head, strict CAS, legacy POST guard and composite snapshot | Frontend-compatible; executable clarifications above form the final proposed contract, not a source implementation or frozen release. |
| Explicit source reaffirmation with a new source-bound R+1 and equal prose | **USER PRODUCT DECISION REQUIRED. Recommend approval.** Supersedes R1's intentionally documented unchanged-stale limitation only if approved. |
| Deterministic no-AI, zero AI-unit accounting plus separate 5-per-map/20-per-actor rolling-minute admission | **USER PRODUCT DECISION REQUIRED. Recommend approval as one bounded policy.** It is not today's shared admission semantics or an implied free production path. |
| Owner disclosure of exact arbitrary retained step extras, strict DTOs and private history/shared-diff projection | Explicit proposed privacy exception/contract for approval. No widening of public current-read content or arbitrary root archives. |
| Fixed public summary and owner-scoped hasChanges | Necessary prospective privacy safeguard; compatible with existing revision/time and unrelated summary visibility. Include in final contract approval and later fixtures. |
| Storage/migration | No material schema contradiction found in 010/014/015. No migration presently necessary if full evidence retention is accepted. Native durability/performance is unverified; fallback state migration requires separate approval if retention cannot be upheld. |

The current engine's AI admission coupling and lack of independent deterministic
request limiting are **verified integration work**, not reasons to silently charge
or enable reaffirmation. No source-level impossibility was found that requires a
new approval lifecycle or new persistence framework. The remaining blocker to
freeze is explicit product approval of reaffirmation/accounting and acceptance
of this final wire/privacy clarification—not a missing source or claimed native
test result. If approval is withheld, preserve R1's no_changes policy honestly
and reconcile that narrower recovery promise before implementation.

After approval and independent contract review, keep the R1 implementation order:
README-only source/head/protection foundation before any reviewed publication,
prompt/version truthfulness, pure validation, scoped Preview/admission, atomic
Apply/Reject, history/fixtures and frontend. Add reaffirmation tests to each
relevant bounded stage; no deterministic branch may ship ahead of its protection,
privacy and receipt guarantees. Native/browser and explicit release gates remain.

### 16.11 R2-FINAL Git preservation evidence

Pre-edit Temp inventory `mappr-readme-r2-final-preservation-baseline.json` covers
**264 backend** and **285 frontend** existing nonignored files, including the
frontend R2 audit. Backend main/HEAD
`0866be45f221cd5579e1f252f582884538a9a850`; frontend main/HEAD
`b6cf06ddc5936566c4bd98fc507d8771d01fd98e`; both indexes empty. No applicable backend
AGENTS.md; frontend code-writing instructions are not invoked for read-only use.
Frontend Git used command-scoped safe.directory only, no persistent config change.

Only this existing contract file is modified, by appending Section 16. The
original **55,630 bytes** of R1, SHA-256
`c542a82051e46134624e6c0ad5138b1113b826ec1cc2a7a5f08237df672b7ee8`, are preserved
as a byte-prefix; historical findings/statuses are not erased or silently edited.
Final SHA-256 comparison against that original R2-FINAL inventory passed:

| Repository | Verified preservation result |
| --- | --- |
| Backend | **263 other pre-existing files byte-identical**; only this contract changed among 264 inventoried files. Zero additions or missing paths. Branch, HEAD, empty index and Git status path list unchanged. |
| Frontend | All **285 pre-existing files byte-identical**, including the R2 audit. Zero added/changed/missing paths. Branch, HEAD, empty index and status unchanged. |

The original R1 byte-prefix/hash check passed. Results are retained in Temp as
`mappr-readme-r2-final-preservation-result.json`; the original baseline was not
replaced. Both repository `git diff --check` commands passed, exit 0. Explicit
untracked-document checks also found zero trailing whitespace, balanced fenced
blocks and no missing cited source paths. The inventory is for nonignored project
files; private/ignored configuration was not read or modified. No application
test/build/lint/native result is claimed from these documentation checks.

No application, frontend, test, fixture, configuration, migration or dependency
change, and no database/provider/service/browser/test/build/fixture-writing mode,
commit, push, activation or deployment. Only contract documentation and Temp
preservation/check evidence were written. ADR D4, Database Schema P3 mounting,
native/browser/all-view verification and release restrictions remain unchanged.

**Final R2-FINAL verdict: REQUIRES PRODUCT DECISION.** Stop for review and explicit
approval before contract freeze or implementation; do not start the next stage.

## 17. R2-FREEZE — final user approval and offline implementation contract

**Approval date: November 28, 2026.**
**Final contract status: FROZEN FOR OFFLINE IMPLEMENTATION.**

The user explicitly approved all four outstanding R2-FINAL decisions. Section 16
is now the approved version-1 contract and takes precedence over conflicting R1
proposals in Sections 1–15. This section records the final approval/status and
supersedes earlier pending-decision labels; their original wording remains
historical evidence, not a current approval blocker. No earlier recommendation
is rewritten to suggest it was approved retrospectively. This freeze does **not**
authorize source implementation, enablement, native testing or deployment.

### 17.1 Approved decisions

| Decision | Final approved policy |
| --- | --- |
| A — Explicit source reaffirmation, Section 16.3 | Intentional owner review uses the dedicated reaffirm_source operation on a verified stale selected base. Complete editable content and nested metadata remain equal. Apply publishes a new source-bound review_edit generation at R+1 with canonical data unchanged; Reject preserves the original stale generation. Normal content-edit no-ops remain rejected. No command execution or architectural approval is implied. |
| B — Zero AI-generation allowance, Section 16.4 | Use the scoped deterministic shared Preview path: no provider invocation, AI attempt/hold/usage settlement or AI-generation allowance consumption. Authentication, availability gates, revision/head checks, idempotency, expiry and durable terminal receipts remain mandatory. Existing AI-generation accounting is unchanged. |
| C — Separate request admission, Section 16.4 | Maximum **5 new committed reaffirmation proposals per actor/map** and **20 per actor across maps** in each rolling database-clock `(now−60s,now]` interval, with the specified scoped transaction/admission locking. Same-key replay counts once; Reject, expiry and Apply do not refund counted proposals. The scoped 429 attempt_limit_exceeded behavior and fixed wording are retained. |
| D — History, protection, privacy and export, Sections 16.5–16.8 | Approve sticky latest-reviewed-head authority, exact retained evidence relationships, owner-history DTOs and step extras, fixed public summary, owner-only README diff/events, visible-information-only non-owner hasChanges and README-scoped composite export verification. Historical records remain inspection-only; no historical complete Markdown reconstruction or export. |

The earlier approved narrow hybrid remains unchanged: only overview and the
complete ordered gettingStarted array are independently editable. Technical
sections and support links remain derived; canonical MapprSystem is not mutated.

### 17.2 Frozen v1 interface and privacy boundaries

- Reuse shared POST `/maps/:id/changes/preview`, `/changes/:proposalId/apply` and
  `/changes/:proposalId/reject`, under that map. Context is exactly
  `{activeView:"readme",selectedTarget:null}`. Preview keeps UUID Idempotency-Key;
  Apply/Reject keep their original proposal/base bodies and durable identity.
  HTTP 201 ready/replay and HTTP 200 decision/replay behavior remain as specified.
- Content operations are the two strict set_field paths in R1, governed by
  Section 16.2's whole-array/sourceIndices and full-delta invariants. Reaffirmation
  requires Section 16.3's explicit readmeIntent and literal instruction, singleton
  `{op:"reaffirm_source",path:"readme"}`, equal before/after content, empty content
  change arrays and explicit sourceReaffirmed/sourceReview evidence. These intents
  cannot be mixed or selected implicitly from an AI no-op.
- Ready/Apply envelopes, immutable base and receipt bindings, readmeEvent v1 and
  the exact owner-history list/detail/HEAD DTOs, nullability, errors, microsecond
  metadata, saved date strings and keyset pagination are frozen by Section 16.
  Owner history URLs are `/maps/:id/readme/generations` and its generationId detail.
  Exact nested JSON values are retained without Number-roundtrip approval or
  conversion of numbers into strings; private root evidence is not exposed.
- Public README-only revision summary is exactly **README documentation updated**.
  Only authorized owners receive diff.readme/readmeEvents. Non-owner responses
  expose no private README changes and compute hasChanges solely from visible
  information. Owner history/diffs are private, no-store and session-scoped.
- Current Markdown uses the scoped
  `{markdown,currentRevision,generationId,renderFingerprint}` snapshot and guarded
  HEAD/GET/HEAD plus tracked authority checks. This detects observed drift, not a
  perpetual lease. Stale/historical prose is never current export authority.
- Section 16.8's README-only `readme:hybrid-v1` / `readme-render:v2` markers and
  product.summary inclusion are retained with the conservative full-system source
  fingerprint. No additional Database/schema/API/ADR/env/deployment prompt inputs,
  shared hash changes or claims of operationally verified setup are introduced.

Frontend compatibility is confirmed at the **contract-design** level: the R2
audit's COMPATIBLE WITH CHANGES findings are reconciled by Section 16 and these
explicit user approvals. This is not evidence that frontend consumers, fixtures,
composite transport or backend handlers have already been implemented or tested.
The frontend audit file is preserved unchanged as its original review record.

### 17.3 Persistence, verification and implementation sequence

The migration-free approach is approved **conditionally on Section 16.5's durable
retention and exact proposal/event/receipt/generation/head invariants** using
existing 010/014/015 structures. No unresolved technical contract contradiction
was identified. Native retention, constraints, JSONB fidelity, transaction/lock
behavior, admission concurrency, timestamp precision and performance remain
unverified. If the retention invariant cannot be upheld, stop that implementation
portion and request separate approval for the minimal durable-state migration;
do not silently weaken protection or introduce a migration under this freeze.

Future stages require separate bounded authorization, in this order: **README R3
source/publication/protection foundation**, R4 source-summary/truthful generation
and versions, R5 pure validation/diffs, R6 shared AI/deterministic Preview, R7 atomic
Apply/Reject, R8 history/readers/fixtures, R9 frontend integration. All-writer README
CAS, protected-head selection and legacy POST enforcement precede any reviewed
publication or user enablement. Reaffirmation's admission/privacy/receipt guarantees
must be completed together with the relevant stages, never shipped as a free bypass.

Section 16.9's offline conformance/HTTP fixture requirements remain mandatory.
Native PostgreSQL/database, browser/mobile/E2E and all-view verification are later
separately authorized gates. ADR D4, Database Schema P3 mounting and existing
release restrictions are unchanged. Deployment requires completion of all required
view/verification gates and explicit user release authorization.

### 17.4 Freeze preservation and stop point

Only this existing Markdown document is amended, by appending Section 17.
The pre-freeze inventory is retained in Temp as
`mappr-readme-r2-freeze-preservation-baseline.json`: 264 backend and 285 frontend
nonignored existing files, including both original audit/contract records.
Final SHA-256 comparison passed: all **263 other backend files** and all **285
frontend files** are byte-identical; this contract is the only changed file, with
zero added/missing paths. All **105,372 pre-freeze bytes** (Sections 1–16) remain
an exact prefix, verified against the original hash. Both repositories' branches,
HEADs, indexes and Git status path lists are unchanged. Both git diff --check
commands passed, exit 0; document checks passed for all four approvals, the final
status/date, exact public summary, admission caps, trailing whitespace and balanced
fences. Results are retained in Temp as
`mappr-readme-r2-freeze-preservation-result.json` and
`mappr-readme-r2-freeze-document-check.json`. The original baseline was preserved.
No application source, tests, fixtures, migrations or frontend files are changed;
no application tests/builds, database/provider/service/browser operations, release
gate changes, commit, push, activation or deployment are performed.

**Authoritative final status: FROZEN FOR OFFLINE IMPLEMENTATION.** All four product
decisions are approved; no product decision remains pending in this frozen v1
contract. Stop after this documentation freeze. README R3 has not started and
requires its own implementation instruction.
