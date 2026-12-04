# README R7 — Atomic reviewed publication and durable receipts

Date: December 3, 2026. Authority: frozen README contract Sections 16–17.
**R7 COMPLETE for the bounded backend/offline stage.** No production availability,
frontend integration, native verification, activation or deployment is authorized.

## 1. Preflight and preserved baseline

Read the frozen contract and R3–R6 handoffs; inspected the actual shared decision
routes/engine, R5 validators, R6 capture/proposals, R3 evidence resolver, registry,
revision transaction, S5 storage, S4K and DB Schema publication/receipt patterns.
The approved architecture was not reopened. No applicable project AGENTS.md was
found. The original pre-R7 SHA-256 inventory is retained in operator Temp as
`mappr-readme-r7-preservation-baseline.json`: 278 backend and 285 frontend existing
nonignored files, both main branches and empty staged indexes. It was captured
before R7 edits, not reconstructed afterward. Existing dirty work was preserved.

## 2. Exact R7 files

| File | Change |
| --- | --- |
| `src/services/changes/engine.ts` | README decision dispatch inside the existing transaction; one-time exact hydration; constructor-only default-off decision injection. |
| `src/services/changes/readmeCommit.ts` | New independent ready/receipt validation, Apply/Reject participants, current-state CAS, atomic evidence settlement and terminal replay. |
| `src/services/artifacts/readmePublication.ts` | New fixed-kind staged README insert/snapshot/attachment participant. It deliberately does not resolve a partially staged reviewed head. |
| `tests/changes/overview-preview-apply.test.mjs` | Extend the existing transaction/SQL simulator for actual README writes and retained-evidence UNION results; register focused cases. |
| `tests/changes/readme-commit-cases.mjs` | New 93 focused tests and actual mocked HTTP assertions, controlled race barriers and SQL-result evidence construction. |
| `tests/changes/readme-preview-cases.mjs` | Narrow R6 counter-fixture correction: avoid an orphan fake applied signal; actual post-Apply/Reject counting is now verified by R7. |
| `tests/changes/db-schema-bundle-integrity.test.mjs` | Validate the new explicit source-transition chain while retaining every original response/checksum packet. |
| `tests/changes/db-schema-conformance.test.mjs` | Same chain for the shared-engine source pin; existing conformance expectations are retained. |
| `tests/fixtures/readme-r7-source-transition.json` | New version-1 checksum manifest for the R7 implementation and retained R6 assets; nativeEvidence:false. |
| `tests/fixtures/readme-r7-source-transition.mjs` | New strict DB-transfer → R6 → R7 source-pin verifier. |
| This report | Implementation, verification and preservation handoff. |

Only five pre-existing paths differ from the baseline; six paths are new. There
is no change to existing routes, canonical schemas, migrations, R3 protection/
provenance, R4 prompt/versions, R5 pure validators, R6 provider/admission source,
shared hashes, other-domain publishers or availability/release configuration.

## 3. Shared decision API and closed availability

Reuse POST `/maps/:id/changes/:proposalId/apply` with exactly the established
approved:true/expectedBaseRevision body, and the corresponding reject URL with
rejected:true/expectedBaseRevision. No replacement content, operations or source
metadata is accepted. The README branch adds the R5 own-property guard around
the existing body shape so an unexpected own __proto__ cannot be silently stripped.
Other domains' body semantics are unchanged.

The engine owns the existing parent-map transaction and owner/proposal lookup.
README dispatch additionally requires constructor-only `readmeDecisions:true`.
The production factory does not set it or R6's readmePreview flag; even local
browser-mode factories remain closed. No public release flag is introduced.
Existing established-session, owner/Origin and release-interlock checks remain
ahead of decisions/replays. Concealed non-owner 404 behavior is unchanged.

## 4. Independent immutable proposal verification

`verifyReadmeReady` independently reconstructs server truth from exact SQL-text
request/Preview evidence and R5 helpers; it does not treat Preview acceptance or
a provider DTO as authority. It checks map/actor/proposal identity, normalized
request digest, context/intent, original R/G/V/S, raw source/record bindings,
source/payload fingerprints, original and captured current generator/policy,
head/slot/protection tokens and protection nullability.

It reruns content or reaffirmation construction, separately validates the complete
historical delta through `validateReadmeDiffText`, and compares canonical operations,
complete before/after/nested diff, affectedSections, fixed summary/warnings,
response identity, impacts shape/context and original readiness/expiry/lease.
The content processor and deterministic processor must match the saved intent.
Unknown response fields, malformed mappings, redundant operations and fabricated
source reviews are obsolete, not repaired.

A fixed parameterized JSONB projection of the independently reconstructed exact
candidate verifies its semantic value and original candidate fingerprint. It is
not built from an ordinary rounded driver object. Original policy bindings are
retained for version-1 terminal replay; a new Apply also requires current policy
and generator compatibility. No AI executes during validation or decisions.

## 5. Current-state CAS and lock order

New Apply uses parent map → proposal → README rows across slots, through the
existing bounded READ COMMITTED revision transaction. It validates unexpired
ready state, coherent current revision R, exact canonical text, original selected
head/source/generation/slot/protection and current policy using R3/R6 authority.
Revision advances conflict even with identical JSON or A→B→A inputs. A replacement
head or independent current-slot change conflicts; malformed protection fails
closed. No older fresh generation can replace the protected reviewed head.

The target R+1 insertion is no-overwrite, with ON CONFLICT DO NOTHING and checked
row count under the parent lock. An occupied slot fails and rolls back. Before
publication, a revision/head conflict can durably mark the proposal conflicted
without publishing anything. Once publication writes start, every failure throws
and rolls the whole transaction back; a partial publication never commits with
a conflict marker.

## 6. Atomic publication and exact data

One transaction performs:

1. Reconstruct the original complete candidate and exact delta.
2. Advance maps.current_revision R→R+1 and update time, with no assignment to
   maps.data. Verify returned canonical text is identical to captured source.
3. INSERT SELECT the exact canonical R+1 snapshot and versioned README metadata.
4. Insert the complete overview/ordered getting_started at README version R+1.
   Original created_at is projected from raw saved source. Updated_at is copied
   directly from the locked map SQL timestamp, preserving its retained precision
   without a JavaScript Date parameter round trip.
5. Save the exact PostgreSQL row snapshot as a new UUID review_edit generation,
   parent G, sourceRevision/storage version R+1, current full-system fingerprint,
   readme:hybrid-v1 generator and existing artifact policy; attach that generation.
6. Persist the complete immutable receipt and applied proposal transition.
7. Validate the fully staged retained evidence and actual selected head/inventory
   before COMMIT.

Content edits use original sourceIndices and mapped raw step objects. Reordering,
removal/insertion, null/empty commands, Unicode and unknown nested extensions
remain exactly as reviewed. New steps have only the two permitted known fields.
Prototype-sensitive properties remain data. The R3/R5 exact-JSON facilities carry
distinct large positive/negative integers, precise decimals/exponents and nested
arrays as JSON numbers, without Number equality, numeric strings or public BigInt.

Canonical snapshot/receipt data comes from unchanged SQL JSONB, including fixed
receipt projection from maps.data. Candidate/event/receipt JSON parameters contain
validated exact values. There is no unchecked raw interpolation, new full-Markdown
storage, technical-section mutation or modification to another schema artifact.

## 7. Complete staged evidence and sticky head

`stageReadmePublication` returns a staged row/registered freshness calculation,
not current-selection authority. Resolving committed protection before receipt/
proposal staging would falsely report a missing partner, so the participant
deliberately does not do that.

The caller constructs the prospective receipt protection from original verified
protection plus new P/G, and computes other artifacts through their existing
resolvers. The staged README uses the existing freshness function. After the
complete receipt/applied transition is persisted, the unchanged R3
`readmeProtection` resolver validates all original/new generation, parent, source,
proposal, receipt, event, payload and attachment partners. Its actual protection
must equal the proposed first/head binding; its selected generation must be the
new UUID. The ordinary resolver and complete artifactInventory are then rerun
and required to match the receipt. Any discrepancy throws before COMMIT.

Thus the first successful Apply activates protection through the existing real
resolver; there is no separate unverified head authority or trust bypass.
firstReviewedRevision remains the earliest applied P, and the latest reviewed
generation remains selected even when stale. Actual successive Apply/reaffirmation
tests exercise later source reversion with an older fresh generation present.
Committed evidence and original source/parent snapshots must remain retained for
the map lifetime. No migration/retention blocker was found in existing storage;
native retention, roles and atomicity are still mandatory verification gates.

## 8. Source-reaffirmation Apply

The original deterministic processor, exact instruction, singleton operation,
verified stale reason and original sourceReview must agree. Before/after content
and every extension remain equal; all content change lists remain empty.
Publication creates a new reviewed generation/current source binding at R+1,
without changing words or canonical data. The original generation's provenance
is not rebound or rewritten. It does not certify setup execution or architecture.

Apply/Reject never invoke an AI provider or admission recover/reserve/ready/failed,
create attempts/holds/usage, or insert deterministic Preview requests. Real
post-Apply/Reject admission testing verifies that R6's five counted requests stay
counted: decisions neither consume another slot nor refund one. Distinct ready
proposals at the same base remain separate; only one publication can win.

## 9. Event, summary and original receipt

The R+1 change_metadata retains actor/base, canonical operations, full SystemDiff,
validation policy and exactly the frozen readmeEvent v1: eventVersion, revision,
proposalId, baseArtifact, complete README delta and publication generation/parent/
version/sourceRevision. Both intents are distinguishable through sourceReaffirmed
and sourceReview. Their full delta is the reviewed delta, not an inferred net diff.

Every README-only map_versions.summary is exactly **README documentation updated**.
Instructions, private prose/commands/extensions/source review and private summary
never become that public revision summary. R8's defensive /versions reader and
owner-only /diff projection are deliberately not implemented or bypassed here.

First Apply returns the frozen v1 200 receipt: original identity and R, P=R+1,
appliedAt, private fixed summary, unchanged complete data, original diff/base,
affectedSections:[readme], normalized intent, complete committed tracked README,
protection/warnings and transaction-snapshot artifact freshness. README metadata
is fresh/current at that commit, not a perpetual export/cache authorization.

The first response is the exact persisted receipt read from SQL text. Applied
replay validates its original version-1 evidence/declared keys, source/content,
canonical data, identities/protection and freshness consistency, then returns it
with Idempotency-Replayed:true. It does not select today's README, read today's
source, check today's head/expiry, create a revision or re-settle accounting.
Owner authorization and original expected-base matching remain first. Ready
Preview replay also still returns the original ready result after actual Apply.

## 10. Reject and uncertainty

Reject retains shared ready/terminal semantics using failed + proposal_rejected
in the existing terminal_error store. It validates original ready evidence,
persists the original 200 rejection receipt and changes no revision/artifact/
protection/allowance. Replay returns the original bounded rejection shape with
the replay header. Reject cannot undo Apply. Apply of a rejected proposal returns
the established proposal_rejected result. Stored error/rejection details are
allowlisted/validated so corrupt private fields cannot leak through errors.

An uncertain Apply acknowledgment is recovered using the same proposal/body.
Tests simulate both committed-but-unacknowledged and rolled-back outcomes for
both intents. Committed state replays the original receipt without duplicate
publication; uncommitted state remains ready. No automatic new proposal or rebase
is introduced. Transaction connection release and lock cleanup are verified.
These are simulated outcomes, not native PostgreSQL/network evidence.

## 11. Focused coverage and intermediate corrections

The 93 R7 tests use actual engine/routes and retained evidence derived from their
staged mock writes, rather than the old future-R7 synthetic committed constructor.
They cover both intents, empty/old-generator bases, mapped arrays, exact raw HTTP
receipt/replay numbers, current GET/Markdown and stale owner inspection, strict
decision bodies including own __proto__, fixed summaries and zero decision billing.

Controlled cases include duplicate Apply, both Apply/Reject winner orders, distinct
proposals, real captureArtifactSource/publishArtifact versus Apply in both lock
orders, canonical/equal-JSON revision advance, head/slot replacement, source
reversion, old receipts and actual sticky-head/legacy POST409 integration.
Rollback is checked at candidate projection, map update, revision insert, README
insert, generation snapshot, attachment, receipt transition and COMMIT. Missing/
contradictory staged generation/parent/proposal/receipt/event/source/attachment
evidence must roll back. Saved request/diff/policy/processor/hash/timestamp/receipt
tampering and private error-detail leakage fail safely.

Recorded intermediate outcomes are not claimed as passes:

- Initial R7 run: 16 passed, 59 failed. The new engine proposal reader hydrated
  README values before R6's caller hydrated them again. Already-exact raw-number
  nodes are not rounded driver DTOs, so the exact guard correctly refused them.
  Correction: leave the shared proposal reader unchanged and hydrate once at
  README decision dispatch. No exact-value assertion/validator was weakened.
  The corrected initial suite passed all 75; expansion passed 93.
- First combined run: 2,177 passed, 1 failed, 5 skipped (2,183 total).
  R3–R6 subset: 327 passed, 1 failed. An R6 rate-cap fixture set state=applied
  without receipt/generation/event partners. The improved SQL simulator now
  exposes that real protection signal, so R3 correctly failed closed. The isolated
  counter vector now uses valid nonpublication terminal states; all original
  cap/window assertions remain. R7 separately verifies actual committed Apply and
  Reject do not refund admission. No production behavior was changed to hide it.

## 12. Final executed checks

Node v24.14.1. Mocked tests use the established Windows Node/tsx outside-sandbox
startup workaround. No native database, live AI, migrations, browser test or
production service was run. No transferred fixture-writing mode was enabled.

| Command | Actual final result |
| --- | --- |
| `node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='README R7' tests/changes/overview-preview-apply.test.mjs` | 93 passed, 0 failed/skipped; exit 0. |
| `node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern='README R[3456]' tests/changes/readme-changes.test.mjs tests/artifacts/readme-generation.test.mjs tests/artifacts/artifact-safety.test.mjs tests/changes/overview-preview-apply.test.mjs` | 328 passed, 0 failed/skipped; exit 0. |
| `node node_modules/typescript/bin/tsc --noEmit` | Passed, exit 0. |
| `npm.cmd run build` | Passed, exit 0 (production tsc build). |
| Lint | Unavailable: package.json has no configured lint command; not counted as passed. |
| `git -c core.safecrlf=false diff --check` | Passed, exit 0. |
| Explicit R7 whitespace/EOF and report-fence checks | Passed, exit 0. |
| Original-fixture SHA-256 and explicit source-transition integrity | Passed; historical packets unchanged. |

Combined command:

```powershell
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/changes/readme-changes.test.mjs tests/artifacts/readme-generation.test.mjs tests/artifacts/adr-derived.test.mjs tests/artifacts/adr-history.test.mjs tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/db-schema-conformance.test.mjs tests/changes/db-schema-bundle-integrity.test.mjs tests/changes/schema-json.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/changes/architecture-changes.test.mjs tests/changes/tech-stack-changes.test.mjs tests/changes/database-changes.test.mjs tests/changes/daily-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

**2,178 passed, 0 failed, 5 skipped; 2,183 total; exit 0.** Five optional isolated
PostgreSQL projection cases for Architecture, Database, Design System, Development
Plan and Tech Stack are skipped, not passes. Focused counts overlap the combined
suite and must not be added. The established local-browser-mode case is excluded.

This includes shared Apply/Reject/replay/authorization/quota, S5, S4K, Database
Schema R1–R10, ADR, canonical editing and README/Environment Variables/Deployment
regressions. Cleared child flags: MAPPR_S4F/S4G/S4H/S4I/S4J_PG_TEST_CONFIG,
MAPPR_S4K_WRITE_FIXTURES, MAPPR_DB_SCHEMA_WRITE_FIXTURES and
MAPPR_ADR_HISTORY_WRITE_FIXTURES.

Temp logs retain failed and successful evidence under mappr-readme-r7-:
focused-initial.log, focused-second.log, focused-expanded.log, focused-final.log,
r3-r6.log, r3-r6-final.log, combined.log, combined-final.log, typescript.log and
build.log. Checks capture actual command exit codes; historical R6 counts are
not substituted for R7 execution.

## 13. Fixture and Git preservation

The old DB manifest pins the shared engine before R6. R6's packet pins the R6
engine. R7 necessarily extends that source. The new R7 manifest verifies the
retained R6 manifest/verifier bytes, exact R6-before/R7-after engine binding,
unchanged four other R6 implementation pins and all three current R7 source
files. It then resolves the original DB source entry through that explicit chain.
No wildcard exception, historical checksum rewrite or regenerated HTTP capture
is used. The pre-R7 engine hash is checked against the original baseline.
R8's complete owner/history/HTTP fixture handoff is not claimed here.

Final original-baseline comparison, retained in Temp as
`mappr-readme-r7-preservation-final.json`:

- Backend: **273 of 278 original files byte-identical**. Exactly the five existing
  paths in Section 2 differ; six paths are added, no original path is missing.
- All **35 original backend fixture files byte-identical**, including transferred
  S4K/DB Schema/ADR HTTP and numeric captures, reference manifests, R3 evidence and
  both R6 source-transition assets. Frozen contract and R3–R6 reports are unchanged.
- All **285 frontend files byte-identical**, including seven fixtures, with zero
  additions/deletions/changes.
- Backend remains main at `0866be45f221cd5579e1f252f582884538a9a850`; frontend
  remains main at `b6cf06ddc5936566c4bd98fc507d8771d01fd98e`. Both staged indexes
  retain their original empty state. Only command-scoped safe.directory is used.

The inventory covers nonignored project files/staged contents, not ignored build
output or a retrospective byte hash of Git's index. No reset/clean/restore/
checkout/rebase, persistent Git configuration, commit, push, activation or
deployment occurred. Explicit formatting checks include all eleven R7 files.

## 14. Outstanding gates and stop point

No retention/migration or frozen-contract contradiction was found for this bounded
implementation. Existing 010/014/015 storage is reused; no migration is added.
Native PostgreSQL SQL/parameter behavior, JSONB normalization/projection, timestamp
precision, constraints/RLS, retained source/parent/receipt durability, real parent/
proposal/artifact locking, multiworker races, rollback and uncertain COMMIT remain
unverified. Simulated SQL/HTTP tests do not certify those guarantees. Live-provider,
browser/mobile/E2E and operational setup verification also remain outstanding.

R8 must implement owner generation/edit history, strict recorded-event readers,
public /versions defensive redaction, owner-only /diff privacy/visible hasChanges
and the complete fixture handoff before production README decisions can be
considered. R9 frontend review/private state and composite export integration are
separate. Neither starts here. ADR D4, unmounted Database Schema P3, all-view
verification and explicit release authorization remain mandatory.

**Final verdict: R7 COMPLETE for bounded offline backend review.** Stop for
independent review. No frontend, native verification, user enablement or deployment
is authorized by this result.
