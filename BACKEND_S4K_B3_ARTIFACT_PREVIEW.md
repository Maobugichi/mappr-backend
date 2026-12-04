# S4K B3: artifact-bound API Contract Preview

2026-11-15. **Implemented and offline verification PASS. Not activated or deployed.**

## Scope and inspected state

Inspected branch `main`, working changes, applicable instructions, frontend S4K
handoff, B1/B2, shared change/provider/admission infrastructure, migration 014,
S5 readers/publication and existing tests. No applicable AGENTS.md was found.
`MAPPR_S4K_RECONCILED_API_CONTRACT.md` was absent; the available
`FRONTEND_S4K_API_CONTRACT_HANDOFF.md` and accepted conversation contract were used.
Existing S4I/S4J/B1/B2 and unrelated changes were preserved.

Existing canonical handlers assume a MapprSystem candidate and SQL projection.
B3 adds a Preview-only artifact descriptor to their dispatch boundary, using the
same ChangeEngine lifecycle, endpoint, reservation, ready transition, recovery
and allowance. No second lifecycle or fake canonical API field was introduced.
Canonical Apply handlers remain unchanged. API Apply/Reject explicitly return
`422 unsupported_scope` in this stage, without changing proposal or artifact state.

## Files changed for B3

| File | Purpose |
| --- | --- |
| `src/services/changes/apiContract.ts` | Context/policy and artifact-bound prompt; B2 validators/candidate/diff behavior retained. |
| `src/services/changes/overview.ts` | Preview-only API descriptor and `resolvePreviewHandler`; canonical commit resolver retained. |
| `src/services/changes/provider.ts` | API operation schema/provider dispatch through existing cancellation, correction, fallback and redaction. |
| `src/services/changes/artifacts.ts` | Locked current-artifact capture/recheck, provenance validation and private evidence types. |
| `src/services/artifacts/provenance.ts` | Exposes existing exact B1 identity token and artifact row lock for reuse; generation logic unchanged. |
| `src/services/changes/engine.ts` | API capture, immutable evidence, generation context, ready checks/response and Preview-only guards. |
| `src/services/changes/errors.ts` | Registers artifact not-ready, stale and conflict errors; B2 invalid-base error retained. |
| `tests/changes/overview-preview-apply.test.mjs` | Extends existing transaction/admission fixtures and adds B3 lifecycle/HTTP coverage. |
| `tests/changes/provider-admission.test.mjs` | Adds mocked shared-provider API cases; exposes Type constants in SDK mock. |
| `tests/auth/map-edit-authorization.test.mjs` | Adds fail-fast mock exports required by the new imports; existing authorization expectations unchanged. |
| `BACKEND_S4K_B3_ARTIFACT_PREVIEW.md` | This implementation and persistence handoff. |

## Request and response contract

`POST /maps/:id/changes/preview`, credentialed JSON with UUID `Idempotency-Key`:

```json
{
  "instruction": "Change the orders endpoint response",
  "context": {"activeView":"api_contract","selectedTarget":null},
  "expectedBaseRevision": 8
}
```

The existing strict request schema, 100 KB JSON body limit and trimmed
1-2000-character instruction limit remain. No new endpoint/string/collection
ceilings were added. No client operations or private evidence are accepted.

Successful/replayed readiness returns HTTP 201 with:

- Existing contract/map/proposal IDs, `status:"ready"`, base revision R, exact
  context, server-issued original `createdAt`/`expiresAt`, summary and operations.
- `affectedSections:["apiContract"]`.
- `baseArtifact:{artifactType:"api_contract",version,generationId,sourceRevision}`.
- Full existing empty canonical SystemDiff sections, `hasChanges:true`, and B2's
  complete `diff.apiContract` before/after endpoint payloads and deltas.
- Scope/freshness-snapshot warnings and registered S5 `artifactImpacts`.
- `artifactImpactsContext:{asOfRevision:R+1,semantics:"proposed_revision_snapshot"}`.

API content remains outside MapprSystem. Proposed after-payloads have endpoints
only: no invented saved timestamps, generation IDs or artifact envelope values.

Policy: `{contract:1,operations:7,prompt:1,artifacts:"s5a-provenance-v1",scope:"api_contract"}`.
Provider ID: `api-contract-operations:shared-ai-v1`; schema: `api_contract_change`.
The optional provider argument carries only the captured artifact payload. The
existing shared structured generation implementation supplies bounded correction,
fallback, cancellation, deadline and sanitized failures.

## Capture, persistence and races

The parent map is owner-locked before coherent revision checking. API rows are
then locked and resolved using S5's current tracked-head selection across version
slots. Require fresh verified payload/input/generator provenance, an actual UUID
generation, valid record/source revisions and a B2-valid endpoint payload.

An older source revision/version can be accepted while its inputs remain current.
A generated empty endpoint list is valid. Missing/unverified, stale and invalid
legacy records fail before admission; no filtering, repair or regeneration occurs.

Existing migration-014 JSONB columns are sufficient. No migration was added.
`request_payload` retains the normalized request fields and a server-only
`_apiContract` evidence member, committed with the proposal and daily reservation
before provider work:

```ts
{
  evidenceVersion: 1,
  canonicalText: string,
  recordText: string,
  headToken: string,
  baseArtifact: { artifactType: 'api_contract', version, generationId, sourceRevision },
  payload: { endpoints: /* validated saved endpoints, with read-only extras */ [] },
  provenance: /* captured S5 metadata */ {}
}
```

`canonicalText` and `recordText` retain exact PostgreSQL source text, including raw
numeric extensions that JavaScript would otherwise round. Request hashing covers
the normalized client request, not the private evidence. The strict incoming
schema rejects `_apiContract`; responses never expose this private member.

All connections and locks are released during AI. B2 computes the candidate,
operations, summary and full diff. Before readiness, reacquire map/proposal/API
locks and verify canonical revision/fingerprint, immutable private evidence,
current B1 generation/content token and complete version/generation/source-revision
binding. Replacement across slots, even at unchanged map revision, conflicts.

`preview_response.diff.apiContract.after` persists the complete candidate;
`preview_response` persists the entire immutable response. `candidate_fingerprint`
for this scope hashes `JSON.stringify` of the validated preview document, not
canonical data or a newly published SQL artifact. B4 must revalidate this evidence
and preserve exact raw SQL extensions during publication; it must not blindly
replace saved JSONB with a JavaScript reserialization.

Ready publication and successful one-unit settlement commit together. API tables,
artifact generations, map data/revision/metadata and history are not written by B3.

## Replay, impacts and errors

Admitted same-key/body requests return the original stored outcome, without
recapture, another provider call or expiry renewal. Changed normalized bodies
conflict. Existing pre-admission validation/access failures remain unpersisted,
as in canonical Preview. Unknown reservation/readiness commit outcomes preserve
durable identity for same-key recovery. Known failures/conflicts release holds;
ready previews retain their successful unit after expiry. Apply/Reject are unavailable.

S5 inventory evaluates the hypothetical unchanged canonical data at R+1. Current
registered fingerprints do not depend on API endpoint content, so unrelated
verified fresh artifacts remain fresh; missing/unverified/stale classifications
are retained according to S5. No dependencies or automatic regeneration are invented.

Shared error envelopes include message, requestId, retry and safe details:

| Case | HTTP / error / retry |
| --- | --- |
| Missing/unverified API base | 409 `artifact_not_ready` / `none` |
| Invalid editing base | 409 `invalid_base_artifact` / `none` |
| Stale API base | 409 `artifact_stale` / `refresh_map` |
| Head/content/source-binding replacement | 409 `artifact_conflict` / `refresh_map` |
| Canonical revision changed | Existing 409 `revision_conflict` / `refresh_map` |

Refresh means both map and API artifact for this scope. B1 generation conflict
codes are unchanged. Global capacity remains 503. Quota responses do not require
Retry-After; existing preview_in_progress behavior is retained.

## Actual verification

Final run: **545 tests passed, 0 failed, 0 skipped; exit 0**.

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=spec --test-skip-pattern=local.browser.mode tests/changes/api-contract-changes.test.mjs tests/artifacts/artifact-safety.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/provider-admission.test.mjs tests/auth/map-edit-authorization.test.mjs
node node_modules/typescript/bin/tsc --noEmit
git diff --check
```

TypeScript and whitespace checks passed. The fixed-port local browser fixture was
excluded; no manual browser test or backend service was started. HTTP tests use
temporary isolated fixture listeners. PostgreSQL and AI transports were mocked.

Coverage includes old-source/empty/invalid bases, private capture before AI,
raw text preservation, complete B2 deltas/extensions, all-fresh impact retention,
same-key/body/replay/expiry/last-unit behavior, source/head/content/cross-slot races,
private-evidence tampering, uncertain commits and rollback, HTTP ownership/Origin/
CORS/body limits/errors, provider correction/fallback/cancellation and prior scopes.

An initial stale-payload fixture was corrected to update its simulated SQL text;
the authorization mock gained required fail-fast exports. The final run includes
both fixes. B1/B2 and previous S4/S5 regression expectations passed unchanged.

## Remaining dependencies and stop

B3 is complete; B4 can begin after review. No blocking contract ambiguity remains.
Actual PostgreSQL proposal round trips/locks and live provider behavior remain
unverified in this mocked stage. Real integration requires separate authorization.

Future work must implement artifact Apply/Reject, exact JSONB publication,
R+1 canonical/history bookkeeping with unchanged MapprSystem, durable receipt
replay and accepted historical API events. None is implemented by B3. Production
interlock and existing local testing allowlist are unchanged; no activation occurred.

No database/service operations, migrations, real AI calls, frontend changes,
commits, pushes, deployments or restarts were performed. Stop for review.
