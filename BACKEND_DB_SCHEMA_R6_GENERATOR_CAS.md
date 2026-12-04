# DB Schema R6 — revision and authoritative-head generation CAS

2026-11-17. **R6 COMPLETE for the bounded offline implementation stage.**
Final regression result: **924 passed, 0 failed/skipped/cancelled**. TypeScript,
build and diff checks pass. Real PostgreSQL locking/concurrency remains unverified;
schema editing is not enabled and R7 has not begun.

## Starting state and exact files

Inspected branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`,
working changes/index and applicable instruction locations. No applicable
AGENTS.md or partially implemented R6 file was found after the interrupted user
turns. Reviewed the frozen contract, decision audit, final frontend ACK and R5
report, relevant S5/S4K handoffs and current generators, revision reads, locks,
publication/replay, daily accounting, registry and tests. Previously fully read
frozen policies remain unchanged; no architectural decision was reopened.

| Exact file | R6 change |
| --- | --- |
| `src/services/artifacts/provenance.ts` | Extends B1's private revision/head-CAS predicate to relational_schema and document_schema; reuses capture, resolver, raw identity tokens, map/row locks, publication and replay. |
| `tests/artifacts/artifact-safety.test.mjs` | Adds 52 R6 cases using the existing SQL/provider/HTTP fixture and controlled barriers. Updates one superseded pending-generation characterization while retaining selective saved-artifact freshness assertions. |
| `BACKEND_DB_SCHEMA_R6_GENERATOR_CAS.md` | This handoff. |

Both actual routes already call captureArtifactSource before generation and
publishArtifact for their final upsert; neither route needed editing:
`src/routes/relationalSchema.ts` and `src/routes/documentSchema.ts`. Their existing
generators in `src/services/relationalSchema.ts` / `documentSchema.ts`, successful
201 records, grounding/synthesis and admission/error cleanup remain unchanged.

## Existing B1 protocol reused

One private predicate now selects api_contract, relational_schema and
document_schema for the existing B1 checks. API behavior is unchanged. No new
concurrency service, advisory frontend lock, migration, dependency, route, release
flag or renderer lifecycle was introduced.

Capture uses the existing REPEATABLE READ READ ONLY snapshot and server-owned
revision validation/owner checks. It retains:

- Authoritative canonical revision R and the existing canonical system snapshot.
- Selected artifact kind, storage slot/key, actor/map and random generation UUID.
- Registry-derived input fingerprint (dataModel for both schema modes).
- Exact target-slot token and authoritative tracked-head token across all slots.

The tracked-head resolver is the same one used by S5 reads: first verified fresh
row in the established publication ordering, otherwise the established fallback
row. It is not MAX(version), UUID ordering as authority, or payload-array truthiness.
A fresh head can have sourceRevision less than R and still be regenerated normally.

Both tokens hash the existing exact tuple `[generation_id,payload_text]`, where
payload_text comes from PostgreSQL's complete stored JSONB row projection. Content,
unknown raw extensions and generation-only replacement affect identity without
lossy schema parsing. Input equality is a separate check, not artifact identity.

Missing head is explicitly null. A generated empty tables/collections array is
still a real generation-bound head; an unverified legacy row is a distinct fallback
identity, not an absent artifact. Regeneration remains allowed for legacy/stale
output under existing preservation behavior. This is not R7's strict editing-base
eligibility. Missing required head-capture metadata fails publication closed.
The capture transaction ends before external provider work; no map/quota lock or
database lease is held during AI generation.

## Publication and transaction boundary

The existing revisionTransaction and publication flow now apply B1 checks to both
schema kinds:

1. Begin the existing transaction and local timeouts. Set READ COMMITTED, lock the
   parent map FOR UPDATE, verify owner, then re-read coherent map/revision/history
   **after obtaining the lock**.
2. Require current revision equals captured R, even if all canonical JSON or only
   the relevant dataModel input text is unchanged.
3. Recompute and compare the existing registry input fingerprint.
4. Lock selected-kind artifact rows in ID order across all slots; reload rows and
   resolve the authoritative tracked head with the existing rules.
5. Permit existing same-work replay only if the captured generation is already
   the verified committed target and still the authoritative head. Otherwise
   compare exact head token and target-slot token before any archive or write.
6. Retain the existing legacy archival, selected-slot upsert, daily usage
   settlement, immutable generation snapshot and attachment in one transaction.
   Commit once; errors roll back and release the connection.

This is a publication-time check under database row locks, not an unlocked
preflight check. Lock order remains parent map, selected-kind artifact rows, then
quota locks as applicable. No other schema mode's artifact lock is added. All
application publishers must continue to obey the common parent-map protocol;
these tests do not certify arbitrary external writers or real PostgreSQL behavior.

## Cross-mode and conflict semantics

| Race | Result |
| --- | --- |
| Same revision, own head/slot/input unchanged | Normal generation succeeds. |
| Revision advances while generation is pending, including unchanged canonical JSON | 409 artifact_source_changed; no artifact publication. |
| Own authoritative head changes, including outside the captured slot | 409 artifact_publication_conflict. |
| Same target slot changes while an older fresh head remains unchanged | Existing slot CAS still rejects with artifact_publication_conflict. |
| Two same-kind requests overlap | One publication wins under the map lock; the stale loser conflicts and releases its hold. |
| Relational/document regenerations overlap at unchanged R | Both may succeed, serialized by the parent map lock, if each own head/input still matches. |
| Other-mode artifact edit advances R to R+1 | Pending generation conflicts even when its own head/input is otherwise unchanged. |

Each mode guards **its own** relevant artifact head. The registry has no dependency
from one generated schema payload to the other. Comparing both heads or making
ordinary counterpart regeneration stale would invent a dependency; neither was
added. Synthetic R+1 edit fixtures test the revision outcome without implementing
schema Apply or history. README/API/counterpart freshness remains registry-driven.

Existing generation error names/statuses remain distinct from proposal errors:
artifact_source_changed / artifact_publication_conflict are unchanged HTTP 409
responses. R5 typed **export** errors and renderer markers are untouched. Renderer
versions are not source fingerprints or generation IDs, so serialization fixes
cannot create artificial generator conflicts.

## Failure, accounting and recovery

Rejected generations cannot enter their archive/upsert/usage writer. Tests compare
complete map/history/artifact/generation/usage state with the pre-publication
baseline. Losing real-route holds become failed through existing cleanup and do
not consume successful allowance. Staged publication failures roll back artifact,
provenance, attachment and accounting together in the mock transaction.

Existing daily-accounting failure mapping remains 503 daily_admission_not_ready;
other injected unexpected publication failures remain 500 internal_error. No new
retry/receipt API was added. Lost commit acknowledgment may still return a 500
despite a successful durable publication; existing cleanup/recovery preserves its
successful allowance and saved artifact rather than refunding/republishing it.
The low-level same-generation work replay remains guarded by current revision,
input and authoritative publication identity. A new HTTP POST is not newly made
idempotent: after uncertainty, inspect saved tracked state before explicitly
starting another generation. This differs from durable proposal Apply replay.

Generation does not allocate a canonical revision or rewrite maps.data/history.
Normal regeneration still updates only its selected slot and existing metadata
according to the unchanged route. Previous slots, ownership and unrelated
artifact state remain intact.

## Automated verification

Final command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs
```

**Exit 0: 924 passed, 0 failed, 0 skipped, 0 cancelled.**

| Coverage | Passed |
| --- | ---: |
| New R6 cases | 52 |
| Existing artifact safety, including B1 | 69 |
| R5 export boundary | 75 |
| R4 Mongo renderer | 119 |
| R3 SQL enum/profile | 79 |
| R2 relationships | 54 |
| R1 SQL names | 36 |
| API editing validator + shared Preview/Apply/Reject suites | 440 |

| Other command | Actual result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `git diff --check` | PASS, exit 0. |

R6 coverage includes coherent capture and older fresh heads; missing/unverified/
verified-empty identities; missing head metadata; identical/unrelated/relevant
revision advancement; content/generation/raw-extension identity changes;
same-slot protection; lower-version authoritative replacement; map-lock waits;
simultaneous writers; out-of-order provider completion; both actual schema POSTs;
cross-mode success and R+1 invalidation; UUID/provenance/response shape; staged
artifact/usage/provenance/attach/commit rollback; and uncertain acknowledgment.
Interleavings use explicit barriers, not timing sleeps.

Initial focused command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=spec --test-name-pattern="R6|S4K B1" tests/artifacts/artifact-safety.test.mjs
```

It ran 65 tests (52 R6 + 13 B1 tests/subtests), with 63 passing and two incorrect
new expectations failing: usage errors correctly returned the established 503,
not the test's expected 500. Only those assertions were corrected. The first
expanded run then passed 923/924: one pre-existing characterization expected a
pending schema generation to publish after an unrelated revision advance. It was
updated to assert the newly required conflict **and** retain the original rule
that an already published unchanged-input schema stays fresh. Its remaining
freshness/drift assertions were preserved. The final complete run passes all 924;
there is no unresolved failure or skipped native test represented as success.

The test command ran outside the sandbox with approval because earlier stages
established the sandbox-only tsx Windows profile lookup issue. Module-mocking and
existing LF/CRLF notices are warnings. Providers/database transactions are mocked;
ephemeral local HTTP fixtures exercise actual routes, not a running application
service. No native SQL, provider request or manual browser test was performed.

## Preservation and remaining native verification

Captured hashes for 58 pre-existing modified/untracked files. **56 remain
byte-for-byte unchanged**; the only intentional extensions are provenance.ts and
artifact-safety.test.mjs described above. Existing B1 logic/test cases remain;
their guard predicate now also selects schemas. The report is the only new file.
R1–R5 sources/fixtures, frozen documents, all other S4/S5/S4K work, configuration
and the empty index are preserved. Nothing was staged, committed or pushed.

Separately authorized isolated PostgreSQL tests must still establish real
READ COMMITTED/RR visibility, parent/row lock waits and ordering, both schema
same/cross-slot winners, cross-mode R+1 invalidation, same-work recovery, rollback
and atomic JSONB/provenance/usage persistence. Use multiple real connections and
committed fixtures; confirm constraints, UUID/FK attachment and no deadlock/phantom
claim beyond the participating-writer protocol. A SQL-boundary mock proves none
of those engine behaviors. R1–R5 native exporter and frontend integration checks
also remain outstanding.

R6 is complete only for this offline stage. Its required native verification and
later editing stages must precede schema Preview/Apply enablement. No R7 validation,
R8 Preview, R9 Apply/Reject, R10 history, frontend work, migration, database access,
service restart, release-gate change, deployment or activation occurred. All-view
completion/verification and explicit release authorization remain required.
Stop for independent R6 review; do not automatically begin R7.
