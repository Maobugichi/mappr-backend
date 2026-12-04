# S4J: Development Plan AI editing

2026-11-14. **Backend implementation and automated verification PASS. Not deployed or activated.**

Development Plan editing now uses the shared Preview → Apply/Reject engine.
Earlier S4I working changes were preserved. No frontend files, migrations,
environment settings, production/local gates or artifact-generation procedures
were changed. Browser testing remains deferred until JSON.

## Contract evidence and inspected behavior

Inspected Git status/diffs, repository instructions, canonical schema, plan
generation/rendering, diff logic, S4I handlers/provider/engine and S5 dependencies.
No applicable AGENTS.md was found. The starting HEAD was
`0866be45f221cd5579e1f252f582884538a9a850`, with existing uncommitted S4I work.
A fingerprint baseline covered 173 project files before S4J edits.

**`activeView:"development_plan"` comes from the existing checked-in
`BACKEND_CHANGE_CONTRACT.md`, section 1, endpoint context identifiers.** It was
not derived from the display label or converted to match other scopes' hyphens.
No newer Development Plan view identifier exists in the inspected backend source
or handoffs. The current frontend is in a separate environment; confirmation of
the exact string it sends was requested but has not been supplied in this task.
This implementation follows the available backend contract and does not claim
independent confirmation of the frontend's current request. Frontend agreement
on that identifier remains an integration requirement.

Confirmed existing behavior:

- `src/schema/mapprSystem.ts` defines `developmentPlan` as an array of phases.
- `src/services/gemini.ts` already instructs initial generation to respect
  `features[].dependsOn` and use real feature IDs in item links.
- `src/services/diff.ts` matches phases by numeric `phase`; task changes use
  removed/added objects because items have no IDs.
- `src/services/readme.ts` includes the plan in its generation prompt, and
  `readmeRender.ts` renders the canonical roadmap in array order.
- Map reads and version/diff routes use the same canonical revision infrastructure
  as the five previously implemented scopes.

## Canonical schema, operations and identities

Actual phase shape:

```json
{
  "phase":1,
  "title":"Foundation",
  "items":[
    {"description":"Build account management","relatedFeatures":["accounts"]},
    {"description":"Configure CI","relatedFeatures":[]}
  ]
}
```

`phase` is a positive safe integer accepted by the actual Zod schema. `title`
and item `description` are strings. `relatedFeatures` is an array of existing
`features[].id` strings; setup/infra work can use `[]`.

There are no task IDs, task status/dates/estimates, milestone fields, task-level
dependency properties or explicit reorder operations in this canonical model.
Milestone-like work may be described in existing titles/descriptions; unsupported
properties are rejected rather than added to the schema.

Allowed strict AI operations:

```json
{
  "op":"upsert_item",
  "collection":"developmentPlan",
  "value":{
    "phase":1,
    "title":"Accounts and setup",
    "items":[
      {"description":"Build account management","relatedFeatures":["accounts"]},
      {"description":"Configure CI","relatedFeatures":[]}
    ]
  }
}
```

```json
{"op":"remove_item","collection":"developmentPlan","key":3}
```

Rules:

- Phase number is the stable canonical write identity. Upserts supply the whole
  final phase, including its complete item list. Removals use numeric keys, not
  strings or array indices. Preserve phase number when editing its title/tasks.
- Phase numbers must be unique and increasing in stored array order. Gaps are
  allowed. Existing phases update in place; a new phase inserts at its numeric
  position while preserving surviving phases' relative order. No phase is
  automatically renumbered. Changing identity requires explicit remove/add.
- At most 50 operations; at most 500 tasks and 500 feature references per task
  in proposed upserts. Proposed titles/descriptions must be nonblank. Unknown
  operation/item properties, arbitrary paths/list/root replacements, duplicate
  writes to a phase and missing removals are rejected. Empty item/plan arrays
  remain valid where the canonical schema permits them.
- Task items have no stable ID. The editor does not pretend an index or description
  alone is one. Unchanged canonical task content within the same phase retains
  its raw extensions; edited/moved tasks are removed/added. It does not attach an
  old task's unknown metadata to an edited task by guessing its identity.
- Preservation matches unchanged description plus feature-reference set, requires
  the original reference-array order, and rejects duplicate such task content
  within a phase. Surviving unchanged tasks retain their relative order.
  Reordering-only tasks or unchanged reference arrays is rejected. Across phases,
  repeated task content is allowed but does not imply a shared task identity.
- Redundant upserts are omitted; an entirely unchanged result returns
  `422 no_changes`. Full base/candidate validation uses `MapprSystemSchema`.

### Feature integrity and schedule validation

Feature IDs must be valid and unambiguous. Each task reference must name an exact
existing feature, and each task's reference list must be unique. The earliest
phase referencing a feature is its schedule position. Every dependency in the
`features[].dependsOn` closure of a scheduled feature must also be scheduled in
the same or an earlier phase. Dangling dependencies and cycles in that scheduled
closure fail validation. Same-phase dependencies are allowed; no task-level
completion/order semantics are invented.

Unscheduled features need not all appear in the plan. Their unrelated dependency
graph defects are not rewritten. These checks validate declared scheduling links,
not whether work is complete or a plan is comprehensive. A malformed/ambiguous
touched plan, dangling task links or invalid existing schedule blocks admission
before AI rather than being silently repaired.

Removing a prerequisite phase while dependent features remain scheduled fails.
Any required task/reference changes must be explicit phase operations and visible
in the preview. The handler never edits features or performs hidden cleanup in
other canonical sections.

## Implementation files

| File | Change |
| --- | --- |
| `src/services/changes/developmentPlan.ts` | Contract identifier, strict operations/prompt, phase/task/reference/order validation, candidate/summary, saved-proposal validation and scoped SQL projection. |
| `src/services/changes/overview.ts` | Registers the handler in the existing allowlist; adds plan-scope/task-identity warnings. |
| `src/services/changes/provider.ts` | Uses shared Gemini/Groq structured generation with correction/fallback, cancellation/deadline and sanitized failures. |
| `src/services/changes/engine.ts` | Adds provider/generator dispatch only; proposal/admission, locks, Apply/rejection and recovery remain shared. |
| `src/services/diff.ts` | Additive full `before`/`after` phases on plan changed entries, retaining all previous keys. |
| `tests/changes/development-plan-changes.test.mjs` | Canonical/reference/dependency/order/diff tests plus optional isolated PostgreSQL projection verification. |
| `tests/changes/overview-preview-apply.test.mjs` | Existing fixtures extended for S4J lifecycle, earlier-scope compatibility, rollback/replay, quotas and HTTP. |
| `tests/changes/provider-admission.test.mjs` | Actual shared provider orchestration with mocked transports. |
| `tests/artifacts/artifact-safety.test.mjs` | Actual plan candidate exercised through S5 freshness resolution. |

## Exact request, diff and receipt behavior

`POST /maps/:id/changes/preview`

Required header: `Idempotency-Key: <UUID>`. Existing signed owner session,
credentialed browser requests and trusted Origin checks remain mandatory.

```json
{
  "instruction":"Rename Foundation to Accounts and setup; add a Tooling phase.",
  "context":{"activeView":"development_plan","selectedTarget":null},
  "expectedBaseRevision":7
}
```

`selectedTarget` must be `null`. Existing feature/entity/architecture-node target
kinds do not select phases/tasks, and no new target kind was invented. Instruction
remains trimmed and limited to 1–2000 characters; expected revision is the existing
positive bounded revision integer. Unknown request fields are rejected.

The unchanged `201` preview envelope includes contract/map/proposal IDs,
`status:"ready"`, captured base/context, server timestamps/expiry, normalized
operations, actual full diff, derived summary, `affectedSections:["developmentPlan"]`,
warnings and S5 artifact impacts. It creates no canonical revision/history.
Preview impact context remains a proposed next-revision snapshot. Clients use
the returned `expiresAt`; the existing admission policy retains 900 seconds.

### Additive plan diff

`diff.developmentPlan` keeps `added`, `removed`, `changed`. Added/removed phases
contain complete values. Changed entries retain `phase`, `titleChanged` and
`items:{added,removed}`, and now also include complete `before`/`after` phases:

```json
{
  "phase":1,
  "titleChanged":true,
  "before":{
    "phase":1,"title":"Foundation",
    "items":[{"description":"Configure CI","relatedFeatures":[]}]
  },
  "after":{
    "phase":1,"title":"Accounts and setup",
    "items":[{"description":"Configure CI","relatedFeatures":[]}]
  },
  "items":{"added":[],"removed":[]}
}
```

This makes title-only edits reviewable and also shows full task-array changes.
Task modifications remain removed/added objects, including visible loss of raw
extensions on replaced tasks. The same diff function powers proposal receipts
and historical version comparisons. Existing fields are not removed/renamed;
older saved history metadata is not rewritten. Earlier scopes' unchanged plan
diffs still have empty changed arrays and retain their validation policies.

Server summaries count actual phases added/removed/updated and tasks added/
removed, including tasks inside whole added/removed phases. For example:
`Updated development plan: 1 phase added, 1 phase updated, 1 task added.`
Warnings identify plan-only scope, schedule/coverage limits and the absence of
task IDs/extension inheritance, plus the existing artifact snapshot warning.

Provider ID: `development-plan-operations:shared-ai-v1`; schema name:
`development_plan_change`; policy:
`{contract:1,operations:6,prompt:1,artifacts:"s5a-provenance-v1",scope:"development_plan"}`.

### Apply and rejection

`POST /maps/:id/changes/:proposalId/apply`

```json
{"approved":true,"expectedBaseRevision":7}
```

Only the saved, revalidated proposal can commit. Existing map-then-proposal locks,
fresh ownership/coherence checks, expiry, revision/fingerprint and policy/context
checks remain. No automatic rebase or Apply-time AI work is introduced.

The fixed SQL projection patches only `maps.data.developmentPlan`. Its bound
payload contains known schema values. Raw JSONB phase extensions are merged by
numeric phase identity, and unchanged tasks preserve exact original JSONB by
description/reference-array content within that phase. Deleted/replaced identities
are intentionally removed rather than mapped by position. Other canonical data,
ownership, input description and creation metadata remain intact.

Canonical data/revision, exact `INSERT SELECT` history snapshot and durable receipt
commit atomically. History uses existing `patch:null` and operations/diff in
`change_metadata`. The shared `200` receipt returns full authoritative `data`,
previous/new revision, `version`, timestamps, summary/diff, affected sections,
warnings and commit-snapshot S5 freshness. A lost acknowledgement is recovered by
retrying the same proposal; no duplicate revision is created.

`POST /maps/:id/changes/:proposalId/reject`

```json
{"rejected":true,"expectedBaseRevision":7}
```

The existing rejection receipt/terminal storage is unchanged. Rejection is
owner-bound/idempotent and changes no canonical data/history/artifact/usage.
Apply after rejection returns `410 proposal_rejected`; rejecting an applied/
non-ready proposal returns `409 proposal_not_ready`. Opposing actions serialize.

### Shared idempotency, quota and errors

Same preview key/body replays its immutable response; a changed body with that
key fails. Proposal ID remains Apply idempotency identity. Ready preview replay
never revives an expired/applied/rejected proposal. Replayed Apply receipts can
describe older revisions; clients must enforce revision ordering.

Successful ready publication consumes one existing daily unit once. Invalid/
failed generation releases its hold without successful usage; attempt limits
remain. Apply/rejection/replays add no unit, and successful previews are not
refunded on rejection/expiry. The internal migration-016 admission class remains
`overview_preview`; context/policy/generator identify the plan scope. No payments
or allowance policy changes were made.

All six scopes and legacy iteration share one revision sequence. Existing error
envelopes/codes apply: invalid input, ownership/Origin denials, unsupported scope,
invalid/no-op changes, revision conflicts, obsolete/expired/rejected proposals,
quota limits and sanitized provider/timeouts. On conflict refresh and explicitly
request a new preview rather than rebasing locally.

## S5 dependencies

Existing dependency fingerprints determine impacts:

| Artifact group | Effect of a plan edit |
| --- | --- |
| Full-system API contract, README, critique, requirements, traceability | Previously current outputs become stale |
| Data-model relational/document schemas | Can remain current with unchanged proven inputs |
| Tech Stack + Architecture ADRs, environment variables, deployment | Can remain current with unchanged proven inputs |

No artifact is regenerated, rewritten or promoted to current automatically.
Missing remains missing; unknown provenance remains unverified. Stale inspection,
safe publication and current-only exports retain existing S5 protection. Preview
impacts predict a candidate snapshot; Apply freshness reflects its transaction
snapshot. Canonical roadmap data updates through the shared revision, while saved
generated prose remains a separate artifact until explicitly regenerated.

## Frontend requirements and outstanding agreement

1. Confirm that the frontend's actual view mapping sends `development_plan`, as
   specified in the inspected backend contract. Do not infer a hyphenated alias.
   Frontend source is unavailable here; no current frontend request was observed.
2. Reuse existing eligibility, owner cookie/Origin and credentialed API flows.
   Send current accepted revision, a new UUID per distinct preview request and
   `selectedTarget:null`. Use numeric phase identities, not indices/task IDs.
3. Render complete before/after phases, title differences and task added/removed
   objects, plus summary/warnings/impacts/expiry. Preserve phase numbering/gaps;
   do not automatically renumber. Expect inserted phases at numeric positions.
   Treat older stored diff metadata as potentially lacking additive before/after
   fields; new comparisons supply them.
4. Require explicit Apply/rejection using the unchanged bodies, and submit no
   replacement operations/data. Preview must not update canonical state. Terminal
   UI must not be reopened by delayed ready-preview replay. Rejection does not
   imply a canonical snapshot or refund.
5. Install complete authoritative Apply data/revision in the common map cache for
   every view, including Development Plan, All and JSON. **Older successful or
   replayed responses must never overwrite newer canonical state.** Keep newer
   artifact/UI state when an equal/older receipt arrives.
6. Refresh/invalidate history and affected artifact caches. Apply existing S5
   revision/generation/fingerprint ordering and stale inspection/export rules.
   Do not install proposed impacts as current freshness. On conflict/expiry,
   refresh and explicitly request a fresh preview. Retry uncertain outcomes with
   the same body/key or proposal.

Frontend/browser integration remains deferred. No production/local gate was
expanded; the current local visual-test allowlist remains unchanged.

## Actual verification

| Check | Result |
| --- | --- |
| S4J and all prior-scope compatibility automated run | **593 tests: 588 passed, 0 failed, 5 optional PostgreSQL skips; exit 0** |
| Development Plan run with isolated PostgreSQL enabled | **33 passed, 0 failed, 0 skipped; exit 0** |
| TypeScript `tsc --noEmit` | PASS |
| Backend `npm run build` | PASS |
| Source preservation/whitespace checks | PASS |

The installed Node `--test-skip-pattern` option explicitly excluded the existing
fixed-port local-browser test; no listener on port 4000 was started/stopped or
contacted. Automated HTTP tests used temporary fixture listeners and mocked
providers/database access, not browser testing or the development Supabase target.

Coverage includes numeric identities/insertion/order, missing/duplicate task and
feature references, dependency closure/cycles/timing, unsupported task fields,
complete title/task differences, extension retention/replacement, saved-proposal
tampering, expiry, conflicts against all five earlier scopes/legacy iteration,
atomic rollback stages, uncertain acknowledgement replay, concurrency/rejection,
last-unit accounting, real router authorization and selective artifact impacts.
Earlier Overview/Architecture/Tech Stack/Database/Design System cases passed with
the additive diff change. Shared provider correction/fallback/cancellation used
mocked SDK transports.

The real SQL check positively pinned the existing isolated local PostgreSQL 17
cluster by loopback endpoint, non-application port, database, data directory and
system identifier. It projected synthetic JSON literals inside READ ONLY
transactions and read no application tables. Actual SQL preserved unrelated
JSONB and exact `9007199254740993` phase/unchanged-task extensions during title
edits, numeric insertion, task replacement and empty-plan projection. The
transaction rolled back and the test-owned cluster was stopped. No migration
or Supabase connection was involved; older optional projection checks were not
repeated.

Current frontend identifier/cache integration, live-provider output quality and
full real-database proposal-lifecycle behavior remain unverified. Lifecycle
transaction/concurrency failures used the existing controlled fixtures; the new
storage expression was verified separately on PostgreSQL. No live AI call or
real allowance consumption occurred.

## Stop point

S4J backend implementation is complete under the checked-in contract. API Contract,
All and JSON remain later backend slices. Existing S4I work, migrations, `.env`,
release gates, history/artifact records and Git HEAD/index were preserved. No
frontend edit, live database write, manual browser test, backend restart,
deployment, commit/push or feature activation occurred. **STOP for review.**
