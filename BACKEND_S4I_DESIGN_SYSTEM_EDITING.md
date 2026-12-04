# S4I: Design System AI editing

2026-11-13. **Backend implementation and focused verification PASS; not deployed or activated.**

Design System Describe a Change now uses the shared Overview/Architecture/Tech
Stack/Database Preview → Apply/Reject engine. No migration, dependency or second
editing lifecycle was introduced. Manual browser testing remains deferred until
JSON. Production and local testing gates were not expanded by this slice.

## Confirmed model and preserved behavior

Inspected current Git status/diffs and repository instructions before editing.
The starting tree was clean at `0866be45f221cd5579e1f252f582884538a9a850`.
Recorded fingerprints for 170 existing project files; no applicable AGENTS.md
was found. Earlier S4/S5 implementations and frontend work were preserved.
Frontend files were not accessed from this backend workspace.

`src/schema/mapprSystem.ts` defines exactly:

| Canonical collection | Item shape | Existing natural identity |
| --- | --- | --- |
| `designSystem.colors` | `{token:string,value:string}` | `token` within colors |
| `designSystem.typography` | `{token:string,value:string}` | `token` within typography |
| `designSystem.spacing` | `{token:string,value:string}` | `token` within spacing |
| `designSystem.components` | `{name:string,description:string}` | `name` within components |

`src/services/diff.ts` already compares token `value` and component `description`
by those identities. `GET /maps/:id` returns Design System data with the same
canonical map/revision as every other view. Initial system generation already
populates these collections. There was no independent Design System editor or
artifact store to replace.

The canonical schema has no component IDs/props/variants, themes/modes,
font-family/font-size object fields, CSS/code fields or formal token-reference
graph. Typography and spacing values remain strings, not invented nested shapes.
This implementation edits system data; it does not execute CSS/JavaScript or
automatically restyle Mappr's frontend.

## Implemented files

| File | Change |
| --- | --- |
| `src/services/changes/designSystem.ts` | Strict operations, prompt, identity/base validation, candidate/diff/summary, saved-proposal revalidation and scoped JSONB projection. |
| `src/services/changes/overview.ts` | Registers the new handler in the existing allowlist. Existing handlers and policies remain intact. |
| `src/services/changes/provider.ts` | Design System adapter uses the existing Gemini/Groq structured generator, correction/fallback, timeout/cancellation and sanitized failures. |
| `src/services/changes/engine.ts` | Adds provider/generator dispatch; reservation, admission, publication, Apply, rejection and persistence stay shared. |
| `tests/changes/design-system-changes.test.mjs` | Domain validation/diff tests and optional isolated read-only PostgreSQL projection verification. |
| `tests/changes/overview-preview-apply.test.mjs` | Existing transaction/admission/router fixtures extended for the new scope. |
| `tests/changes/provider-admission.test.mjs` | Shared provider orchestration tests with mocked transports. |
| `tests/artifacts/artifact-safety.test.mjs` | Actual candidate tested through existing S5 dependency/freshness resolution. |

Canonical schema, API routes/request schemas, legacy Architecture iteration,
authorization, revision helpers, daily accounting, S5 publishers/export guards,
migrations, environment files and local/production availability gates were not
changed.

## Exact API contract

### Preview

`POST /maps/:id/changes/preview`

Required header: `Idempotency-Key: <UUID>`. Use the established signed owner
session, credentialed requests and configured trusted Origin.

```json
{
  "instruction":"Use green as the primary color, larger body text and a Card component.",
  "context":{"activeView":"design-system","selectedTarget":null},
  "expectedBaseRevision":7
}
```

The literal view identifier is **`design-system`**. Canonical data/collection
names remain **`designSystem`**. `design_system`, `designSystem` and display labels
are not view aliases. This slice requires `selectedTarget:null`; component/token
selection kinds were not added to the existing context schema. Existing feature,
entity and architecture-node targets are unsupported for this view. An instruction
can name an exact collection/key.

The existing strict request contract remains: trimmed 1–2000-character instruction,
positive bounded integer revision, UUID key/map IDs and no unknown properties.

AI output is strictly `{operations:[...]}` using only:

```json
{
  "op":"upsert_item",
  "collection":"designSystem.colors",
  "value":{"token":"primary","value":"#008800"}
}
```

The same token shape applies to `designSystem.typography` and
`designSystem.spacing`, for example `{token:"body",value:"18px Inter"}` and
`{token:"md",value:"24px"}`.

```json
{
  "op":"upsert_item",
  "collection":"designSystem.components",
  "value":{"name":"Card","description":"Groups related content."}
}
```

```json
{"op":"remove_item","collection":"designSystem.spacing","key":"md"}
```

Removal uses the exact token for the three token collections and component name
for components. No `set_field`, list/root replacement, arbitrary path, CSS/code
operation or unsupported item property is accepted.

Validation/application rules:

- 1–50 operations per proposal. Unknown output/root fields, including AI-written
  summaries, are rejected.
- Keys are nonblank strings up to 128 characters, exact and case-sensitive.
  They must be unique within their collection. The same key in different
  collections is allowed. Existing ambiguous/invalid identities fail before
  admission or AI, with no silent normalization/repair.
- Upsert requires the complete canonical item shape. Proposed values/descriptions
  must be nonblank strings. A numeric spacing value must be represented as a
  string according to the canonical schema. No color-format/CSS-unit enum,
  contrast/accessibility certification or token-reference resolver is invented.
- Upsert changes an existing identity in place or appends a new item. Surviving
  order and unknown extensions are preserved. Renaming a token/component is an
  explicit removal plus addition, previewed as such. A new identity does not
  inherit deleted identity extensions.
- Duplicate writes to the same collection/key, missing removals, unknown
  collections and mismatched item shapes fail. Empty collections are permitted.
  Removals affect only explicit items; there is no inferred cascade through prose
  references in descriptions/values.
- Redundant upserts are omitted. An entirely unchanged proposal returns
  `422 no_changes`. The whole candidate passes the actual `MapprSystemSchema`.

The existing immutable `201` response contains:

| Field | Design System behavior |
| --- | --- |
| `contractVersion`, `mapId`, `proposalId`, `status` | `1`, UUID identifiers, `"ready"` |
| `baseRevision`, `context`, `createdAt`, `expiresAt` | Captured canonical revision/context and server timestamps; current admission policy retains 900 seconds |
| `operations` | Validated normalized upserts/removals |
| `summary` | Server-derived counts by collection, not AI claims |
| `diff` | Full existing `SystemDiff`; `designSystem.colors`, `.typography`, `.spacing`, `.components` each have added/removed/changed arrays |
| `affectedSections` | `["designSystem"]` |
| `warnings` | `design_system_only` plus artifact freshness snapshot warning |
| `artifactImpacts`, `artifactImpactsContext` | Existing S5 prediction with `{asOfRevision:8,semantics:"proposed_revision_snapshot"}` for base revision 7 |

For example, this **color-diff fragment** shows the actual before/after data:

```json
{
  "added":[],
  "removed":[],
  "changed":[{
    "before":{"token":"primary","value":"#123456"},
    "after":{"token":"primary","value":"#008800"},
    "changedFields":["value"]
  }]
}
```

Component updates contain complete before/after name/description objects and
`changedFields:["description"]`. Renames appear in removed/added arrays. Other
canonical sections remain unchanged. A representative summary is
`Updated design system: 1 color updated, 1 typography token updated, 1 component added.`
Preview changes no canonical data or history.

Generator ID: `design-system-operations:shared-ai-v1`; structured response name:
`design_system_change`; policy:
`{contract:1,operations:5,prompt:1,artifacts:"s5a-provenance-v1",scope:"design-system"}`.

### Apply and explicit rejection

`POST /maps/:id/changes/:proposalId/apply`

```json
{"approved":true,"expectedBaseRevision":7}
```

Clients submit no replacement system or operations. Existing map/proposal locks,
ownership, expiry, policy/context, base revision/fingerprint and candidate checks
remain in force. Saved operations, full diff, summary and affected section are
reconstructed and validated before persistence.

Only `maps.data.designSystem` is patched. The SQL expression is assembled from a
fixed server-owned four-collection list; all item values are bound parameters.
Raw model/item extensions are merged in PostgreSQL by their validated identities,
preserving exact numbers outside intended edits without a JavaScript JSON
round-trip. Other canonical sections and map ownership/input/creation metadata
are preserved. Normal revision/update timestamps advance through the same engine.

Canonical data/revision, exact history snapshot and durable Apply receipt commit
atomically. History retains `patch:null` and operations/diff in `change_metadata`.
The shared `200` receipt returns full authoritative `data`, previous/new revision,
`version`, timestamps, summary/diff, warnings, affected sections and S5 freshness
with transaction-snapshot context. Apply makes no AI request and consumes no
additional allowance.

`POST /maps/:id/changes/:proposalId/reject`

```json
{"rejected":true,"expectedBaseRevision":7}
```

The unchanged owner-bound rejection contract returns the existing receipt with
`status:"rejected"`, map/proposal IDs, base revision and rejection timestamp.
Rejection is idempotent and changes no canonical data/history/artifact/usage.
Apply after rejection returns `410 proposal_rejected`; rejecting an applied/
non-ready proposal returns `409 proposal_not_ready`. Apply/Reject races serialize.

### Shared allowance, replay and error behavior

Ready publication consumes one existing daily generation unit once. Failed/
invalid generation releases its hold without successful usage, while existing
attempt limits remain. Apply/rejection/replays consume no extra unit; rejected/
expired successful previews are not refunded. Internal migration-016 admission
operation remains `overview_preview`, as for all canonical proposal scopes;
context/policy/generator identify Design System. No quota/billing policy changed.

Same preview key/body replays its immutable response; a different request with
that key fails. Proposal ID remains the Apply idempotency key. Lost commit
acknowledgements are resolved by retrying the same proposal. Replayed receipts
can describe an older revision, and ready-preview replay never revives a terminal
proposal. All supported views/legacy iteration share one revision sequence;
there is no automatic rebase.

The existing `{error,message,requestId,retry,details}` envelope remains. Relevant
errors include `400 invalid_request`, authorization errors,
`422 unsupported_scope`/`change_not_valid`/`no_changes`, `409 revision_conflict`/
`proposal_obsolete`, `410 proposal_expired`/`proposal_rejected`, quota/capacity
failures and sanitized generation/timeout errors. Refresh/re-preview on conflict;
an expired approval needs a new explicit preview/key.

## Artifacts and related views

Existing S5 input fingerprints provide selective invalidation:

| Dependency group | Effect of a Design System edit |
| --- | --- |
| Full system: API contract, README, critique, requirements, traceability | Previously current outputs become stale |
| Data model: relational/document schemas | Can remain current with unchanged proven inputs |
| Tech Stack + Architecture: ADRs, environment variables, deployment | Can remain current with unchanged proven inputs |

These are the existing conservative dependency rules, not automatic semantic
regeneration. No artifact payload, saved generation or provenance is rewritten.
Missing remains missing; unknown provenance is not promoted to current. Stale
inspection and current-only exports retain S5 protection. Preview impacts predict
a candidate snapshot; Apply freshness reflects its transaction snapshot.

The new canonical revision synchronizes through the same map data as other views.
Stored design strings do not automatically restyle frontend components or rewrite
features/development tasks. The scope warning requests related-view consistency
review; no unsupported cross-section changes are introduced.

## Frontend integration requirements

1. Reuse existing Describe a Change, eligibility, signed-session/Origin and
   credentialed API flows. Send literal `activeView:"design-system"`,
   `selectedTarget:null`, the current accepted revision and a new UUID preview
   key for each distinct user request.
2. Render the four `diff.designSystem` groups with complete before/after values,
   additions/removals, `changedFields`, server summary, warnings, artifact impacts
   and expiry. Match identities within their collection; do not use array indices
   or component IDs that do not exist in the canonical schema. Renames are
   removal/addition. Preview must not replace canonical state.
3. Use the existing explicit approval/rejection bodies. Do not submit operations
   or invent token/component target kinds. Disable opposing actions in flight.
   On rejection clear proposal UI without changing canonical data or refunding
   usage. Do not let delayed immutable ready responses reopen terminal UI.
4. On Apply, install complete authoritative `data`/`revision` in the common map
   cache for all views, including Design System, All and JSON. **Older successful
   or replayed responses must never overwrite newer canonical state.** Equal/
   older receipts must not regress newer artifact/UI state. Rejection's base
   revision is not a canonical snapshot.
5. Refresh/invalidate history and affected artifact caches. Order artifact
   responses using existing S5 revision/generation/fingerprint metadata. Keep
   stale/unknown outputs visibly inspectable with guarded exports; do not treat
   proposed artifact impacts as current freshness.
6. On conflict refresh and explicitly preview again; do not rebase locally.
   On expiry during review disable Apply and offer a fresh preview. Retry
   uncertain requests with the same body/key or proposal. Render stored strings
   as data; no returned value is executable HTML/JavaScript or an instruction
   to alter Mappr's own application theme.

Frontend confirmation remains necessary for the literal view identifier mapping,
canonical token/component rendering and shared map/history/artifact caches. No
frontend implementation or browser result is claimed from this workspace.

## Verification and remaining release boundary

| Check | Actual result |
| --- | --- |
| Positively selected S4I domain/lifecycle/provider/artifact tests | **67 tests: 66 passed, 0 failed, 1 optional PostgreSQL skip; exit 0.** |
| Design System run with explicitly isolated PostgreSQL enabled | **28 passed, 0 failed, 0 skipped; exit 0.** |
| TypeScript `tsc --noEmit` | PASS. |
| Backend `npm run build` | PASS. |
| Source preservation/whitespace checks | PASS. |

The broader compatibility run reported **518 tests: 513 passed, 4 optional SQL
skips, 1 failure**. Its only failure was the existing fixed-port local-browser
mode test: `EADDRINUSE` at `127.0.0.1:4000`. Negative test-name filtering did not
exclude that test in this Node runner. A shared-lifecycle retry likewise reported
199 passes and the same one port conflict. No process was stopped/restarted to
make it run, and no application change was made for that environment issue. The
final positive S4I selection above excluded it and passed. No S4I implementation
test failed. This task does not claim a completely green unfiltered suite or a
new browser-mode integration verification.

Passing regression cases covered Overview, Architecture, Tech Stack and Database,
ownership/Origin, revisions, durable daily admission, artifact safety and pure
local-gate denial. S4I tests cover all four collections, exact before/after diffs,
cross-collection identities, renames, unknown-field/duplicate/no-op rejection,
saved-proposal tampering, expiry, conflicts against all earlier views and legacy
iteration, in-flight conflicts, atomic Apply rollback, uncertain acknowledgement
replay, concurrent Apply/rejection, last-unit contention and real router guards
with mocked persistence/providers. Shared provider correction/fallback/cancellation
and selective S5 impacts were exercised through their actual services.

The real PostgreSQL test positively checked the existing isolated local PG17
cluster's loopback endpoint, non-application port, database, data directory and
system identifier. It used only synthetic JSON literals in a READ ONLY transaction,
not application tables. Actual scoped SQL preserved unrelated JSONB and exact
`9007199254740993` extensions in root, design-system and item data during updates,
additions and empty-collection removals. A punctuation/SQL-looking token was
verified as bound string data. The transaction rolled back and the test-owned
cluster was stopped. No migration or Supabase connection was involved. The older
optional Architecture/Tech Stack/Database SQL checks were not repeated.

Live provider quality, full real-database proposal-lifecycle integration and
frontend/browser synchronization remain unverified. Lifecycle concurrency and
transaction failure tests used the existing controlled fixtures; the new JSONB
projection was separately verified on PostgreSQL. No live AI request or real
allowance consumption occurred.

The remaining backend slices are Development Plan, API Contract, All and JSON.
Complete all requested views and their verification before deployment/activation.
The existing local visual-test gate still permits only its earlier three views;
this task did not broaden it or start/restart any backend. No Supabase connection,
live AI call, migration, manual browser test, environment change, feature
activation, Git commit/push or deployment was performed. **STOP for review.**
