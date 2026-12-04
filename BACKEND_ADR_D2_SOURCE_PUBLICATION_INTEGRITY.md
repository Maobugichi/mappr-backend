# ADR D2 — source and publication integrity

2026-11-27. **D2 COMPLETE for the bounded offline integrity review.**
Selective-input publication is retained. No application defect was demonstrated
and no application source, dependency, public contract or release gate was changed.
Final verification: **75 focused passes; 1,664 combined passes, zero failures,
five optional PostgreSQL skips**. TypeScript and production build passed.
These overlapping runs are not additive. Native PostgreSQL behavior is unverified.

## 1. Recovery and scope

Before interruption, source inspection had established the existing publication
protocol, captured a persistent SHA-256 baseline for 255 nonignored project files,
and appended 21 D2 cases to `tests/artifacts/artifact-safety.test.mjs` (the
approximately 159-line block beginning at line 906). No successful D2 test log
or D2 handoff existed at recovery. The patch survived; it was not recreated.

After resuming, inspected that block, the existing dirty tree, D1/audit reports,
publication source and baseline. Ran the tests, corrected one new test's query
matching predicate, completed compatibility checks and created this report.
No additional D2 application changes were found relative to the saved baseline.

Read the D1 and completed ADR audit reports; their historical proposals are not
new authority to change D0. The approved inputs remain **canonical Architecture
and Tech Stack only**. Database, generated schemas, API Contract, prior ADRs and
change history are excluded as generation inputs. No independent ADR editing,
approval, rejection-history or supersession lifecycle is introduced.

`MAPPR_CROSS_ACCOUNT_HANDOFF_2026-11-23.md` remains absent from this checkout.
Its contents were not invented. D0/D2's explicit instructions and current source
provide the basis for this review; any additional untransferred requirements
cannot be certified. No applicable repository or ancestor AGENTS.md was found.

## 2. Exact files changed by D2

| File | D2 change |
| --- | --- |
| `tests/artifacts/artifact-safety.test.mjs:906` | 21 characterization/regression cases using existing SQL-boundary mocks, real router handlers and mocked AI. Includes the interrupted test block and its one corrected assertion predicate. |
| `BACKEND_ADR_D2_SOURCE_PUBLICATION_INTEGRITY.md` | New review/test handoff. |

All other source/test changes visible in Git predate D2 and are preserved.
In particular, D1's six application files, S4K, DB Schema R1–R10 and numeric
transport implementation were not modified. No fixture recapture was required.

## 3. Actual publication lifecycle — existing implementation

| Step | Source evidence and behavior |
| --- | --- |
| Canonical capture | `captureArtifactSource` / `withArtifactSnapshot` / `artifactReadTransaction`, `src/services/artifacts/provenance.ts:21,82,88`: bounded REPEATABLE READ READ ONLY snapshot; verifies owner and coherent canonical revision/history through `readRevisionedMap` in `src/services/canonicalRevision.ts:54`. Captures parsed source system, revision, server UUID, hash slot and exact slot token. |
| Hash and fingerprint | `techArchHash`, `src/services/adr.ts:51`, and `legacyTechArchHash` / `inputExpression` / `inputFingerprint`, `src/services/artifacts/registry.ts:25,30,36`. Hash slot is SHA-256 of serialized canonical Tech Stack/Architecture. Provenance fingerprint separately hashes policy, generator version and PostgreSQL-selected JSONB input text. It is not the storage hash. |
| Generation/version validation | `generateAdrs`, `src/services/adr.ts:56`, uses D1's `createAdrGenerationSchema` and revalidates provider output. Generator marker remains `adrs:derived-d1-v1`; renderer remains `adrs-render:v2`; policy remains `s5a-provenance-v1`. No shared hash, Environment Variables or Deployment marker changes. |
| External work | `src/routes/adr.ts:130–135`: capture, reserve existing daily attempt, then AI generation, then publication. Capture connection has been released; neither map locks nor a transaction are held during the mocked provider barriers. |
| Publication lock | `publishArtifact` / `lockOwner`, `provenance.ts:99,172`, inside `revisionTransaction`, `src/db/revisionTransaction.ts:6`: BEGIN, local lock/statement timeouts, READ COMMITTED, parent map FOR UPDATE, then a fresh coherent history/source read and ownership check. |
| Source recheck | Recomputes exact declared-input fingerprint after the parent lock. A mismatch returns 409 `artifact_source_changed`. ADR does not require current revision equal captured revision. |
| Same-slot guard | Locks existing ADR rows in id order, rereads them, compares target slot's generation/payload token. A changed token returns 409 `artifact_publication_conflict`, even for equal-input concurrent generation. ADR does not capture or compare a cross-slot head token. |
| Snapshot preservation | `archiveUnverified` / `saveGeneration` / `attach`, `provenance.ts:105,117,128`: archive unverified prior payload with unknown source; existing verified snapshots already retain prior payloads. Upsert result is snapshotted directly from PostgreSQL JSONB; attach generation pointer in the same transaction. |
| Usage/commit | Original route callback upserts `(map_id,tech_arch_hash)` and calls `recordSuccessfulGeneration` in that transaction. Daily settlement/usage, artifact, archive, new provenance and pointer commit together, or roll back together according to source and mocks. Cleanup releases failed holds while preserving committed success after an uncertain acknowledgment. |
| Reads | `resolveArtifact` / `freshness` / `artifactHead`, `provenance.ts:59,72,74`, choose a verified fresh row across hash slots when available, otherwise the most recently ordered saved row. Freshness verifies source/payload/policy/generator fingerprints. Existing `artifactReads.ts` authorization, owner stale inspection and current-only Markdown restrictions remain unchanged. |

`revisionHeadCas` (`provenance.ts:52`) selects API Contract and both generated
schema kinds, **not ADR**. D2 did not change that predicate. The parent lock is
shared synchronization, not an implicit cross-artifact dependency.

Normal ADR generation does not update `maps.data`, advance the canonical revision,
insert canonical history, or mutate earlier generation snapshots. Replacement
retains the current slot row identity and `created_at`, changes `updated_at`,
and assigns a new generation UUID. Generated origin has no decision-parent link;
`parent_id:null` is not a supersession assertion.

Migration 015 source confirms generation/source revision and map foreign keys,
payload/provenance storage and attached generation pointers. It was inspected,
not executed. Snapshots are application-append-only, not protected against all
privileged SQL mutation; deleting the map cascades. No public ADR history API,
stable decision identity, approval date or decision-level supersession is added.

## 4. Verified offline interleavings and limitations

| Scenario | Existing behavior exercised |
| --- | --- |
| Same hash, overlapping work | Existing D1 actual-route barrier test has one 201 and one 409 publication conflict, one successful usage, one failed hold. The losing capture cannot overwrite the winning generation. |
| Different hashes A/B | Pending A cannot publish while B inputs are current, even when B has published in its own slot. B state/usage remain intact. |
| Architecture or Tech Stack changes during AI | Publication rejects with 409 source changed; artifact/provenance/usage untouched and losing hold failed. |
| Owner changes during AI | Rechecked ownership returns existing 404; no publication or successful usage. |
| Unrelated Overview/Database/R+1 artifact-only revision | Publication succeeds if selected inputs and target slot are unchanged. Source revision remains captured R, current revision can be R+1; tracked metadata is fresh/inputs_unchanged. Artifact-only advance is an isolated committed fixture, not a new Apply implementation. |
| A → B → A, no new A publication | Old saved A may become fresh again, or pending A may publish if its captured A slot is unchanged. It retains original source R, not reversion revision. B snapshots remain. |
| A → B → A, newer A already published | Old pending A fails same-slot CAS; generation identity is not replaced merely because input fingerprints agree. |
| Legacy or verified current-set replacement | Row id/createdAt retained; exact old snapshot retained. Legacy archive has unknown source, never backfilled acceptance/source evidence. Verified prior generation is unchanged. |
| Internal same-work uncertain commit | Retry with the same captured generation UUID returns the already committed matching projection without another writer/usage. It still requires unchanged current selected inputs and matching publication. This is conditional recovery, not a historical receipt API. |
| Lost public POST acknowledgment | Tested 500 with committed artifact/provenance/usage and succeeded attempt. Tracked GET exposes that generation. Repeating POST is a new AI attempt/new UUID and can consume another unit; quota still rejects excess work. |
| Artifact/usage/provenance/attach/commit failure | Actual-route mock injections roll back replacement, legacy archive, new snapshot, pointer and usage; failed holds clean up. Daily infrastructure failures retain existing safe 503 behavior; other simulated internal failures return existing 500. |

Explicit barriers control provider interleavings; no timing sleeps establish race
ordering. Query-order assertions exercise parent lock → coherent read → inputs
→ artifact row locks/reread → artifact/usage writes → snapshot → attach → COMMIT.
They characterize the actual publisher and routes over a simulator. They do not
prove PostgreSQL lock visibility, constraints, crash durability or atomicity.

## 5. Selective input versus strict revision/head CAS

**Recommendation: retain A, the existing selective-input policy for derived
ADRs.** D0 requires explanations of captured canonical Architecture/Tech Stack,
not a reviewed artifact edit bound to the latest global revision. D1 validates
output against that captured context. Current fingerprints and target-slot CAS
already prevent publishing for different present inputs or overwriting a newer
same-slot generation under the participating-writer protocol.

| Consideration | A: current selective semantics | B: strict revision and authoritative ADR-head CAS |
| --- | --- | --- |
| Relevant input drift | Reject while inputs differ. | Also rejects. |
| Unrelated canonical/artifact revision | Allows valid captured-input output; retains original source revision. | Rejects otherwise-valid work solely because global revision changed. |
| Input reversion | Allows equal current inputs if original slot is unchanged. | Revision rule rejects a pending generation across any intervening committed revisions. |
| Head identity | Same-slot exact generation/content CAS. Other hash slots preserved. | Also binds authoritative cross-slot head; may reject a replacement outside captured slot. Head equality alone does not establish that inputs never changed and reverted. |
| Source correctness | Captured sourceRevision/fingerprint and generation UUID remain truthful. | Same metadata plus stricter eligibility; does not create historical reasoning evidence. |
| Client behavior | Existing selective conflicts and explicit regeneration retained. | More conflicts/discarded provider work; changes accepted publication eligibility and retry expectations. |
| Decision chronology | No accepted/superseded decision chronology is claimed. | Still cannot establish approval, rejection history or supersession. |

Strict CAS would prevent the deliberately allowed late A publication following
an A→B→A transition and protect a newly defined authoritative ADR-head binding.
Neither is a demonstrated correctness defect for the approved derived-document
model. S4K/R6 need stronger binding to reviewed R+1 artifact edits; ADR has no
such independent editing contract. Do not silently transfer that policy here.

**USER DECISION REQUIRED only if B is desired:** explicitly require newest global
revision/head eligibility even for unchanged ADR inputs, acknowledge new conflicts,
then separately authorize the bounded guard/test change. Existing capture and
storage can express revision/head tokens; no new migration appears inherently
necessary from source inspection. That is not authorization or database
compatibility certification. This optional policy is unimplemented and does not
block completion of D2 under A.

Neither model turns publication time, input equality, a subject ID or generation
UUID into evidence of when a person chose MongoDB/PostgreSQL or rejected an
alternative. Source revision and publication time must retain their distinct
meanings. No historical rationale is generated or backfilled.

## 6. Test correction and exact verification

The recovered tests were initially unverified. First sandbox command could not
start tests (`tsx` Windows `uv_os_get_passwd ENOMEM`, Node 24.14.1); outside-sandbox
reruns were authorized and still used mocked providers/SQL. Initial D2-only run:
**20 passed, 1 failed**. Its SQL ordering helper matched substring `COMMIT` inside
`SET TRANSACTION ISOLATION LEVEL READ COMMITTED`. Corrected only that new test to
match the final COMMIT statement exactly. No production behavior was changed.

D2-only initial command (exit 1, above test defect):

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern="ADR D2" tests/artifacts/artifact-safety.test.mjs
```

Final focused command (exit 0): **75 passed, 0 failed, 0 skipped**. Includes 21 D2
cases plus the 54 D1/marker regressions.

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern="ADR D[12]" tests/artifacts/adr-derived.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs
```

Final combined command (exit 0): **1,669 tests total, 1,664 passed, 0 failed,
5 skipped, 0 cancelled**. Optional PostgreSQL Architecture/Tech Stack/Database/
Design System/Development Plan tests are skipped, not passes. Their five
`MAPPR_S4F/S4G/S4H/S4I/S4J_PG_TEST_CONFIG` opt-ins and both fixture-write flags were
unset for this child. Fixed-port local-browser-mode test excluded by name.

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/artifacts/adr-derived.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/schema-json.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/changes/architecture-changes.test.mjs tests/changes/tech-stack-changes.test.mjs tests/changes/database-changes.test.mjs tests/changes/daily-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

Coverage includes S5 publication/provenance/exports, all 52 R6 cases, S4K B1–B5,
DB Schema R1–R10/numeric transport, immutable fixtures, shared editing/replay,
authorization/Origin, quota/recovery and README/Environment Variables/Deployment.
D1's strict generated-only validation, truthful labels and legacy inspection
remain tested; subject matching is still not a proof of historical reasoning.

| Check | Result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0; ignored dist output refreshed. |
| Lint | Not run: package.json provides no configured lint command; no tooling installed. |
| `git diff --check` | PASS, exit 0; existing LF/CRLF notices only. |

Logs retained outside the project in operator Temp:
`mappr-adr-d2-focused.log`, `mappr-adr-d2-focused-final.log`,
`mappr-adr-d2-regression.log`. No fixture-writing option was enabled.

## 7. Preservation, remaining verification and stop point

The recovered `mappr-adr-d2-preservation-baseline.json` covers 255 pre-existing
nonignored files. Final SHA-256 verification passed: only the intended
test file changed and this report was added; all other 254 files, including
fixture bundles/raw captures/checksum manifest and every application file, remain
byte-identical. Branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`
and empty index are preserved. The final verification result is retained in
Temp as `mappr-adr-d2-preservation-result.json`.

Separately authorized native PostgreSQL work must still verify real concurrent
connections, parent/artifact/usage lock order and waits, READ COMMITTED rechecks,
repeatable-read snapshots, same-slot winners, A/B/reversion cases, foreign keys,
rollback and uncertain commit settlement. SQL inspection and controlled mocks
do not establish those engine guarantees or protection against arbitrary writers
that ignore the application parent-lock protocol. No native database was run.

No new product approval is needed to retain A. Formal decision history, D3
historical routes/frontend and D4 verification remain separately scoped work.
No schema/prompt/hash/version/provenance/authorization/quota changes, migration,
live provider, browser test, service restart, commit, push, feature activation or
deployment occurred. Database Schema P3 mounting and all native/browser/release
restrictions remain unchanged. **Stop for independent D2 review.**
