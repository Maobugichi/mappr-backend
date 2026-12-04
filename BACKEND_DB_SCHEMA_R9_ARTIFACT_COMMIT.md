# DB Schema R9 — atomic artifact Apply/Reject and durable receipts

2026-11-20. **R9 COMPLETE for the authorized offline stage.** Final results:
98 focused tests and 1395 regression tests passed, no failures; two optional
PostgreSQL tests skipped. Native transaction/SQL/concurrency evidence is still
outstanding. Schema editing remains unavailable through the unchanged user gates.
No R10 history-reader or frontend implementation was started.

## Scope and preserved work

Inspected `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`, index,
working changes and applicable instruction locations; no applicable AGENTS.md
was found. The previously fully reviewed frozen contract, decision audit, final
frontend ACK and R6/R7/R8 handoffs remain byte-identical. Rechecked the actual
S4K commit/receipt implementation and B4 handoff, shared dispatch, captured
evidence, R7 validation, S5 publication, revision SQL and transaction fixtures.
No accepted policy was reopened or earlier implementation rebuilt.

The execution request ended mid-bullet. Work stayed within its explicit R9
Apply/Reject/atomicity scope and the existing frozen contract. No missing text
was interpreted as permission for native execution, history endpoints or release.
This report supersedes R8's temporary Apply/Reject-denial statements only.

| Exact file | R9 change |
| --- | --- |
| `src/services/changes/dbSchemaCommit.ts` | New scoped proposal reconstruction, immutable-source checks and fixed JSONB projection for both schema kinds. |
| `src/services/changes/engine.ts` | Schema commit participant inside the existing Apply transaction; removes R8 denials to reuse existing Reject and original-receipt replay. |
| `src/services/artifacts/provenance.ts` | Shares the existing versioned review publication primitive across API and both schemas. Existing API entrypoint and generation CAS remain intact. |
| `src/services/changes/overview.ts` | Exports the existing schema-warning projection for identical Preview/Apply validation. |
| `src/services/changes/errors.ts` | Internal scope hint preserves artifact-neutral schema Apply errors/replays without changing the public envelope or API wording. |
| `tests/changes/overview-preview-apply.test.mjs` | Extends the existing transaction/JSONB/HTTP fixture; adds 98 R9 tests/subtests. Replaces only superseded R8 unsupported-Apply/Reject expectations, retaining Preview no-write assertions. |
| `tests/auth/map-edit-authorization.test.mjs` | Adds the required fail-fast schema publication export to the existing provenance mock; authorization assertions are unchanged. |
| `BACKEND_DB_SCHEMA_R9_ARTIFACT_COMMIT.md` | This handoff. |

No new endpoint, lifecycle, dependency, migration, canonical field, payment or
allowance policy was introduced. R1–R8, S4I/S4J/S4K and unrelated work are preserved.

## Exact wire and transaction behavior

Reuse credentialed JSON requests on the shared endpoints:

```text
POST /maps/:id/changes/:proposalId/apply
{"approved":true,"expectedBaseRevision":8}

POST /maps/:id/changes/:proposalId/reject
{"rejected":true,"expectedBaseRevision":8}
```

The proposal is the Apply identity. No additional key, client operations or
replacement artifact is accepted. Existing session, owner, Origin, CORS, body
validation, no-store and release checks remain. Refresh/retry classifications
are unchanged. Current user gates still block schema Preview and hosted release;
offline HTTP tests inject availability only inside isolated fixtures.

Apply retains the shared READ COMMITTED transaction and lock order: **parent map,
proposal, selected-kind artifact rows across slots**. There is no AI invocation
or new quota settlement. Authorization and original-base matching precede replay.
An already-applied proposal returns its original stored receipt before current
revision, expiry, policy or artifact checks. Wrong base/owner still fails.

New Apply requires ready, unexpired state, matching saved context/policy/timestamps,
coherent current R, unchanged exact canonical text/fingerprint and a valid
R8 private `_schemaArtifact` capture. Revalidate normalized request/digest,
map/version/kind/source/generation/payload fingerprint bindings, exact source
record text and B1 head token. Reconstruct the candidate using R7 operations,
then independently verify the complete saved candidate/delta, operations,
summary, affectedSections, warnings, impact context and candidate fingerprint.
Unknown fields, hidden metadata loss and inconsistent saved evidence fail closed
as `proposal_obsolete`; nothing is repaired or trusted merely because it was ready.

R8 capture rechecks the authoritative S5 tracked head under the selected row
locks. Same-slot/cross-slot replacement, source-binding changes and staleness
conflict. Canonical advancement conflicts even when JSON/input text is unchanged.
Independent counterpart regeneration at unchanged R creates no invented dependency;
a counterpart edit advancing R conflicts. R6's actual publication guard rejects
a generation captured before successful Apply; its existing codes are unchanged.

## Atomic publication and raw JSONB fidelity

One transaction performs all of the following, or rolls back:

1. Project exactly the reviewed candidate and complete delta using server-owned
   SQL. Payload values are parameters; kind/root/path components are fixed constants.
2. Advance current_revision to R+1 and update maps.updated_at. **Never assign
   maps.data.** Verify its returned exact canonical text is unchanged.
3. Insert R+1 history with `INSERT SELECT` from maps.data, original proposal ID,
   operations, policy and complete selected artifact audit evidence.
4. Insert only the selected artifact at version R+1. An occupied slot causes
   whole-transaction rollback; no existing generation/slot is overwritten.
5. Save a new UUID generation with origin review_edit, captured parent UUID,
   sourceRevision R+1, unchanged verified canonical-input fingerprint and compatible
   S5 policy/generator metadata. Preserve original createdAt; use new publication
   and update timestamps and an exact new payload fingerprint.
6. Attach/resolve the generation through the actual S5 verifier, requiring fresh,
   inputs_unchanged, current/source revision R+1 and the newly attached identity.
7. Persist the complete authoritative receipt and applied proposal transition.

The JSONB projection merges extensions by immutable container entityId and raw
column/field name. Link extras survive only for unchanged `[table,column]` or
`[kind,targetEntityId]`; retargeting replaces that link. Full before/after,
container and nested delta snapshots are rebuilt from those exact SQL values.
Stable ordering is explicit WITH ORDINALITY/ORDER BY. New known values come from
strict schemas, not a serialized raw-extension replacement.

Artifact, history and receipt use the projected JSONB text directly. Canonical
receipt data is copied from maps.data. Tests preserve numeric tokens larger than
JavaScript's exact integer range in all three outputs. JSONB object-key reordering
is tolerated by reconstructing from immutable recordText and normalized operations,
not by trusting reserialized saved candidates. No raw metadata is inferred as a
new SQL/Mongo constraint or canonical association.

Publication reuses S4K saveGeneration/attach/resolve and its fresh verifier; no
freshness status is manufactured independently. Inventory remains registered-
dependency-based, so unchanged unrelated artifacts stay fresh. README is not
regenerated. Renderers, fingerprints, generators and current-only exports are
otherwise unchanged.

## Receipt, Reject and replay

HTTP 200 Apply returns the persisted v1 receipt:

```text
contractVersion, mapId, proposalId, status:"applied",
previousRevision:R, revision:R+1, version:R+1, appliedAt,
summary, data:<complete unchanged MapprSystem>, diff:<original complete diff>,
affectedSections:["relationalSchema"] or ["documentSchema"], baseArtifact,
relationalSchema:<committed tracked record> OR documentSchema:<committed tracked record>,
warnings, artifactFreshness,
artifactFreshnessContext:{asOfRevision:R+1,semantics:"transaction_snapshot"}
```

Exactly one selected record field is present, including tables/collections,
mapId/version/timestamps, generation/source metadata and S5 nested freshness,
isCurrent:true, inspectionOnly:false, readMode:tracked. First success and every
authorized replay return the saved receipt. Its freshness describes the original
transaction, even after expiry, later revisions or regeneration; it is never
rebuilt from current artifacts. Same-proposal retry recovers uncertain commits
without another revision, publication, history row, AI call or usage unit.
Frontend revision high-water rules still prevent old receipts overwriting newer
canonical state; no frontend implementation was changed here.

Reject reuses HTTP 200 `{contractVersion:1,mapId,proposalId,status:"rejected",
baseRevision:R,rejectedAt}`. Compare the proposal's original base, retain shared
expiry/terminal rules and replay its original receipt. Reject changes only the
proposal terminal state; no map/artifact or allowance change occurs. Applied
proposals cannot reject and rejected proposals cannot apply. Parent/proposal
locks serialize duplicate Apply, competing proposals and both Apply/Reject
winner orders to one durable outcome.

Established errors remain: revision_conflict/artifact_conflict/artifact_stale are
409/refresh_map; proposal_obsolete and expiry/rejection/base/access errors retain
their existing statuses/retries. Post-write publication failures **throw**, rolling
everything back; pre-write head conflicts may commit only a conflicted proposal.
No raw evidence, private identifier or driver diagnostics enter public errors.
S4K message fixtures remain exact. Scope hints are internal, not response fields.

## Audit persistence; R10 boundary

`map_versions.change_metadata.relationalSchemaEvent` or `documentSchemaEvent`
stores revision, proposalId, original baseArtifact, complete selected delta and
publication `{generationId,parentGenerationId,version,sourceRevision}`. The same
metadata retains the full SystemDiff. These immutable snapshots do not depend
on later regeneration; previous history and generations remain intact.

**R10 is still required to read/expose mixed schema history.** No diff/version
route, history reader, optional schema event response array or net artifact diff
was implemented here. Current schema-only history would still compare as empty
canonical data through the old reader. This is an explicit gated-stage limitation,
not a claim that user-facing history or release is ready.

## Actual offline verification

Focused command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern=R9 tests/changes/overview-preview-apply.test.mjs
```

**98 passed, 0 failed/skipped/cancelled; exit 0.** Initial focused run before the
last Reject-first/R6/HTTP cases also passed all 90 existing R9 cases. No failed
test result or unresolved TypeScript error was hidden or counted as success.

Full regression command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

**1395 passed, 0 failed, 2 skipped, 0 cancelled; 1397 total; exit 0.** Includes
R1–R8, all S4K response/history fixtures, S5/B1/R6 races and export guards, S4I/S4J,
auth, quotas, providers and revisions. Two optional isolated PostgreSQL tests
were skipped, not counted as passes. The fixed-port local-browser-mode fixture
was excluded by name. HTTP tests use ephemeral fixture listeners, not a backend
service/manual browser test; database and AI transports are mocked throughout.

| Check | Result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `git diff --check` | PASS, exit 0; existing LF/CRLF notices only. |

Coverage includes both schema commits, exact reviewed records/deltas, raw numeric
and nested metadata, retargeting, forged evidence/candidate/policy/warnings,
same/cross-slot and revision conflicts, occupied destinations, every write-stage
rollback, concurrent duplicate/competing Apply, both Reject race orders, original
receipt recovery after uncertain commit/expiry/regeneration, actual R6 guard
reuse, HTTP authorization/Origin/base/body errors and 200/replay headers. Tests ran
outside the sandbox with approval for the established Windows tsx limitation.

## Preservation and remaining gates

SHA-256 comparison of 65 pre-existing modified/untracked files: **59 unchanged**,
with only the six deliberate source/test extensions listed above. The commit
helper and this handoff are the only new project files. Branch/HEAD and empty
index remain unchanged. Frozen documents, R1–R8 validators/providers/exporters,
release controls, migrations, credentials/configuration and unrelated work were
preserved. Temporary test output is retained outside the project.

Real PostgreSQL verification remains mandatory: execute the new fixed JSONB
projection against synthetic isolated fixtures; verify exact nested numeric/link
preservation, occupied-slot behavior, real FK/uniqueness/row-count enforcement,
map→proposal→artifact lock ordering/visibility, R6 generation races, rollback,
atomic history/provenance/receipt writes and recovery after uncertain commits.
Mocks and source inspection do not prove SQL parsing or real locking/atomicity.
Native exporter/profile and frontend integration checks also remain outstanding.

No native database, migration, live provider, browser, service restart, commit,
push, deployment or activation occurred. R9 is complete only for this offline
stage. Stop for independent review; do not automatically begin R10. All required
views/verification and explicit release approval remain prerequisites for deployment.
