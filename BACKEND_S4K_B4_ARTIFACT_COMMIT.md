# S4K B4: atomic API Contract Apply, Reject and history

2026-11-15. **Implemented; offline verification PASS. Not activated or deployed.**

## Inspected state and preserved work

Branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`; existing S4I,
S4J, B1, B2, B3 and unrelated working changes were preserved. Nothing was staged
or committed. No applicable AGENTS.md was found. Read the B3 report and frontend
handoff; the reconciled document was absent, so the accepted conversation
contract supplied the B4 requirements.

B3 already persisted immutable canonical/artifact evidence in proposal JSONB.
B1 supplied parent-map locking, cross-version head resolution and exact
generation/content tokens. B2 supplied complete candidate/delta validation.
Migration 014 proposal/history fields and migration 015 generation lineage are
sufficient: **no migration or parallel lifecycle was introduced**. This report
supersedes B3's stage-specific statement that API Apply/Reject are unsupported.

## Files changed in B4

| File | Change |
| --- | --- |
| `src/services/changes/engine.ts` | Scoped artifact commit participant in shared Apply; enables shared API Reject and original-receipt replay. |
| `src/services/changes/apiContractCommit.ts` | Revalidates private B3 evidence, request identity, B2 candidate/diff and fingerprint; fixed JSONB projection preserves raw extensions. |
| `src/services/artifacts/provenance.ts` | Adds transactional `publishApiContractReview`, reusing generation snapshots, attachment and the actual S5 freshness verifier. B1 generation CAS remains intact. |
| `src/services/changes/overview.ts` | Updates the artifact descriptor comment; canonical handlers and policy are unchanged. |
| `src/services/apiContractHistory.ts` | Validates durable API history evidence and returns ordered public events. |
| `src/routes/diff.ts` | Reads interval events with endpoint snapshots in one query; adds optional API history fields without changing canonical comparison semantics. |
| `tests/changes/overview-preview-apply.test.mjs` | Extends the shared transaction fixture and adds Apply, Reject, replay, failure, history, raw-extension and B1 race coverage. Replaces B3's unsupported-Apply/Reject expectations. |
| `tests/auth/map-edit-authorization.test.mjs` | Updates history-query and provenance-export mocks; authorization assertions remain intact. |
| `tests/revisions/revision-safety.test.mjs` | Updates the history-query matcher; legacy revision assertions remain intact. |
| `BACKEND_S4K_B4_ARTIFACT_COMMIT.md` | This handoff. |

Other pre-existing modifications remain in the working tree and are not new B4
scope. No frontend, MapprSystem schema, dependencies, quota policy, migration,
release flag or local-browser gate changed.

## Apply transaction and S5 publication

`POST /maps/:id/changes/:proposalId/apply`, credentialed JSON:

```json
{"approved":true,"expectedBaseRevision":8}
```

No new idempotency key, client operations or replacement payload is accepted.
Existing authentication, ownership, Origin, request validation and release
interlocks still apply. Lock order is **map, proposal, API artifact rows**. Apply
does not acquire quota locks or charge another unit.

After authorization and matching the proposal's original base, an applied
proposal returns its saved receipt before expiry, current revision, policy or
artifact-head checks. New Apply requires a ready unexpired proposal, coherent
revision R, unchanged exact canonical fingerprint, supported policy and complete
consistent B3 evidence. B2 reconstructs the candidate from the captured raw
record text and validates the full saved delta, operations and summary. This
also tolerates JSONB object-key reordering without weakening content checks.

Under the same parent lock, B3 capture reuses B1's authoritative tracked-head
resolver and exact generation/content token across all artifact slots. It checks
the source-revision binding, current freshness and full captured evidence.
Same-revision regeneration, cross-version replacement and canonical advancement
cannot silently publish an obsolete proposal.

One database transaction then:

1. Projects endpoint changes with fixed SQL, preserving existing raw endpoint,
   field and error extensions by stable ID/name/status.
2. Advances `maps.current_revision` and `updated_at`; **does not assign maps.data**.
3. Inserts R+1 history using the exact canonical JSONB from `maps`, including
   immutable API before/after delta and private generation bindings.
4. Inserts the reviewed API payload at version R+1. An occupied slot fails and
   rolls back; it is never overwritten by this path.
5. Saves a new UUID generation with `origin:"review_edit"`, captured parent UUID,
   sourceRevision R+1, unchanged verified canonical-input fingerprint, current
   compatible policy/generator metadata and a new exact payload fingerprint.
6. Attaches and resolves that generation through S5, requiring verified fresh
   output, then saves the complete receipt and marks the proposal applied.

The artifact retains the captured `createdAt`; `updatedAt` and `publishedAt` are
new. R+1 history exists before the generation's revision reference is inserted.
Exact JSONB text is used for artifact, delta, history and receipt persistence,
avoiding a JavaScript numeric round-trip for unknown extensions. All publication
failures after writes throw and roll back the entire transaction. There is no AI
call, automatic regeneration, external invocation or allowance settlement here.

The response's `currentRevision`, source metadata and freshness come from the
S5 verifier: R+1, fresh/`inputs_unchanged`, `isCurrent:true`,
`inspectionOnly:false`, `readMode:"tracked"`. The complete artifact inventory is
computed under the parent lock. Unchanged canonical inputs do not invalidate
other registered artifacts or automatically regenerate README.

## Receipt, rejection and errors

HTTP 200 Apply returns the persisted envelope:

```ts
{
  contractVersion: 1, mapId, proposalId, status: 'applied',
  previousRevision: R, revision: R + 1, version: R + 1, appliedAt,
  summary, data, // complete unchanged MapprSystem
  diff,         // original reviewed SystemDiff including complete apiContract delta
  affectedSections: ['apiContract'], baseArtifact,
  apiContract,  // committed record, endpoints and tracked S5 metadata
  warnings, artifactFreshness,
  artifactFreshnessContext: {
    asOfRevision: R + 1, semantics: 'transaction_snapshot'
  }
}
```

First success returns the stored receipt, checked against the committed result.
Authorized same-proposal retries return that **original receipt**, including
after expiry, later revisions and regeneration/head replacement. They do not
rebuild it from current state or create history, publication, usage or revisions.
An uncertain commit is recovered with the same proposal and original body.

`POST /maps/:id/changes/:proposalId/reject` retains the shared contract:

```json
{"rejected":true,"expectedBaseRevision":8}
```

HTTP 200: `{contractVersion:1,mapId,proposalId,status:"rejected",baseRevision:8,rejectedAt}`.
Base matching uses the original proposal revision. Repeat Reject returns the
original terminal receipt. Apply/Reject serialize on the same locks; an applied
proposal cannot be rejected and a rejected proposal cannot apply. Reject changes
neither canonical data/revision nor artifacts, and charges/refunds no allowance.
Existing shared expiry and terminal-state rules are retained.

Existing envelopes/retry classifications remain: `revision_conflict`,
`artifact_conflict`, `artifact_stale` are 409/`refresh_map`; malformed saved
evidence is `proposal_obsolete`; expiry/rejection retain shared errors. A
publication-slot conflict is mapped to `artifact_conflict` only in Apply, with
full rollback. B1 generation conflict codes are unchanged. Internal failures are
sanitized; no raw proposal evidence or provider diagnostics reach errors.

## Immutable history and frontend integration

`map_versions.change_metadata.apiContractEvent` retains revision, proposal ID,
baseArtifact, complete ApiDelta and publication generation/parent/version/source
bindings. Generation snapshots and previous history remain intact. Events are
validated against their recorded canonical snapshot and recorded delta, never
today's artifact. `/maps/:id/versions` keeps its response shape.

`GET /maps/:id/diff?from=R&to=N` keeps the existing canonical diff and optionally:

```ts
apiContractEvents: [{ revision, proposalId, baseArtifact, diff: ApiDelta }]
```

Events are map-scoped, ascending and restricted to `(from,to]`. For an adjacent
API edit, `diff.apiContract` contains its reviewed delta. Wider intervals return
events without fabricating a net API snapshot across independent regenerations.
Any interval containing an event has `diff.hasChanges:true`. With no events, both
optional API fields are absent. Existing shared-link read behavior is preserved.
Request ascending ranges for API events; legacy reverse canonical comparisons
remain supported without synthesizing reverse API history.

Frontend must retain `activeView:"api_contract"`, `selectedTarget:null`, original
proposal/base identity and the accepted complete before/after validators. Apply
can advance canonical revision even though `data` is unchanged. Route receipts
through the revision high-water gate: an old/replayed receipt must never replace
newer canonical or artifact state. Refetch the API artifact through its existing
tracked GET after success/recovery; a receipt's freshness is its transaction
snapshot, and same-revision regeneration may already have superseded it. Preserve
S5 inspection/export safeguards. No frontend files were changed here.

## Verification and limits

Final offline commands and actual results:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/changes/api-contract-changes.test.mjs tests/artifacts/artifact-safety.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/provider-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs tests/changes/daily-admission.test.mjs
641 passed, 0 failed, 0 skipped; exit 0

node --experimental-test-module-mocks --import tsx --test --test-reporter=tap tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs
59 passed, 0 failed, 2 skipped; exit 0

node node_modules/typescript/bin/tsc --noEmit
PASS; exit 0

git diff --check
PASS
```

The two skips are existing optional S4I/S4J PostgreSQL-expression checks without
an explicit isolated target. The fixed-port local-browser test was excluded;
route fixtures use ephemeral listeners with mocked database and AI. Initial
legacy fixture mismatches were corrected without weakening their assertions.

B4 coverage includes successful add/update/remove/empty publication; canonical
and extension preservation; provenance/lineage/freshness; tampered evidence;
same/cross-slot conflicts; both B1 race winners; staged rollback and retry;
competing Apply and Apply/Reject; uncertain commit replay after later changes;
HTTP-200 Reject; tracked reads and independent regeneration; adjacent/wider and
legacy historical diffs; foreign/corrupt-event rejection; authorization,
interlocks and allowance regression.

**Mocks do not prove real PostgreSQL SQL execution, row locking, constraint,
permission or commit behavior.** Isolated PostgreSQL concurrency/atomicity and
raw-JSONB verification require separate authorization. Normal decoded JavaScript
wire values retain the platform's numeric precision limits; exact raw evidence
is retained in the SQL persistence path. No database, live provider, hosted
service, migration, deployment or feature activation was used.

**B4 is complete for this offline implementation stage. B5 may begin after
review; it was not started.** Real-database integration remains unverified and
activation/deployment remain unauthorized.
