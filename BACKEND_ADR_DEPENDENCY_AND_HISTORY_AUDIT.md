# ADR dependency and decision-history audit

2026-11-22. **Read-only source investigation; product recommendation only.**
No ADR contract, roadmap, dependency rule, application behavior or release gate
has been changed. This report is the only repository file created by this task.

Labels throughout: **EXISTING IMPLEMENTATION** means inspected working-tree
source, not independently verified deployed behavior; **VERIFIED LIMITATION**
means a concrete source/model gap; **PROPOSAL** is not implemented;
**USER DECISION REQUIRED** marks an unapproved product choice.

## 1. Executive summary

ADRs already explain other views rather than authoring project decisions. They
are a separately generated JSON array based only on canonical Tech Stack and
Architecture. They do not currently consume the canonical Database view, SQL or
MongoDB artifacts, API Contract, approved-change history or earlier ADRs.

The current output is not a reliable decision ledger. Individual records have
no decision UUID, approval status, decision date, supersession link or supporting
change reference. Markdown nevertheless prints **Status: Accepted** for every
record. The prompt asks AI to supply plausible rejected alternatives and their
reasons without receiving evidence that those alternatives were considered.
Grounding checks subjects, not the truth of the explanations.

S5 substantially reduces data loss: generated sets have retained payload
snapshots, generation UUIDs and source revisions. Regeneration still replaces
the current set for the same input hash, and no public ADR generation-history
reader exists. Archived documents and canonical history are useful evidence;
they do not establish historical human approval or individual supersession.

**PROPOSAL:** choose Option B first: derived explanations of authoritative
project state, explicitly identified as generated explanations, with preserved
generation history and on-demand regeneration. Include canonical Database
inputs only after agreeing their precise scope. Do not add an independent ADR
Describe a Change editor. Defer Option C's formal decision ledger unless the
product requires individual accepted/superseded decisions. B is the smallest
honest implementation using the existing model; it preserves document history,
not a fictional history of why people made decisions.

**USER DECISION REQUIRED:** this recommendation does not reclassify ADR in the
14-view roadmap or declare it complete. Formal decision-level approval and
supersession would require an additional approved model and implementation.

## 2. Inspection and source inventory

Branch `main`; HEAD `0866be45f221cd5579e1f252f582884538a9a850`; index empty.
The existing working tree contains 18 modified tracked files and substantial
untracked S4I/S4J/S4K/DB Schema implementation, fixtures and documentation. These
were inspected and preserved. No applicable `AGENTS.md` was found in the
repository, including hidden paths outside `.git`/dependencies, or the checked
ancestors `C:\`, `C:\Users`, `C:\Users\HomePC`.

Important inspected sources:

| Area | Exact source and relevant entry points |
| --- | --- |
| ADR model | `src/schema/adr.ts:8-53`: `SUBJECT_TYPES`, `AdrSchema`, `GeneratedAdrSchema`, `AdrSetRecordSchema`; Gemini response definition at lines 64-84. |
| ADR AI | `src/services/adr.ts:7-34`: `SYSTEM_INSTRUCTIONS`, `buildPrompt`; `techArchHash` at 51; `groundAdrs` at 60; `generateAdrs` at 85. |
| ADR Markdown | `src/services/adrRender.ts:7-47`: `renderAdr`, `renderAdrs`. |
| ADR HTTP/storage | `src/routes/adr.ts:14-168`: `toRecord`, `loadSystem`, GET JSON/Markdown and POST generation; `src/db/migrations/009_adrs.sql`. |
| Actual HTTP precedence | `src/app.ts:29-63`: Origin/session/owner middleware, then `artifactReadMiddleware`, then legacy artifact routers. |
| Guarded ADR reads/exports | `src/middleware/artifactReads.ts:28-108`: `trackedMetadata`, `artifactReadMiddleware`, ADR Markdown branch. |
| Dependency registry | `src/services/artifacts/registry.ts:5-41`: `ARTIFACTS`, `storageKey`, `inputExpression`, `inputFingerprint`, `serializeArtifact`, renderer/generator versions. |
| S5 capture/publication | `src/services/artifacts/provenance.ts`: `artifactReadTransaction`, `storedArtifacts`, `freshness`, `resolveArtifact`, `captureArtifactSource`, `lockOwner`, `saveGeneration`, `archiveUnverified`, `publishArtifact`, `artifactInventory`. |
| Provenance persistence | `src/db/migrations/015_artifact_provenance.sql`: generation payload/source FK, origin, parent ID, RLS and current-row generation pointers. Read only; not executed. |
| Canonical schema/revisions | `src/schema/mapprSystem.ts`; `src/services/canonicalRevision.ts`: `readRevisionedMap`, `createRevisionedMap`, `commitArchitectureRevision`; `src/db/revisionTransaction.ts`. |
| Shared editing | `src/routes/changes.ts`; `src/schema/changeProposal.ts`; `src/services/changes/overview.ts:60-145`; `src/services/changes/engine.ts:253-479`; `src/services/changes/artifacts.ts`. |
| Technical handlers | `src/services/changes/architecture.ts`, `techStack.ts`, `database.ts`; canonical-only storage projections and scope warnings. |
| History | `src/routes/iterate.ts:172-192`; `src/routes/diff.ts:21-81`; `src/services/apiContractHistory.ts`; `src/services/schemaHistory.ts:38-95`; migration 014 proposal/history fields. |
| Auth/accounting/gates | `src/middleware/mapEditAuthorization.ts`, `mutationOrigin.ts`; `src/services/dailyAdmission.ts`; `src/services/changes/availability.ts`; `src/services/localBrowserTesting.ts`. |
| AI infrastructure | `src/services/aiClient.ts`: `generateStructured`, schema validation/retry and configured Gemini/Groq fallback. No provider was initialized or called for this audit. |
| Composite outputs | `src/routes/readme.ts`; `src/services/readme.ts`, `readmeRender.ts`; guarded README/deployment branches in `artifactReads.ts`. |

Documentation consulted includes `BACKEND_CHANGE_CONTRACT.md` (historical
proposal, not current implementation proof), `BACKEND_S5A_ARTIFACT_SAFETY.md`,
the S4K B4/B5 and DB Schema R6/R10 reports, and the numeric-remediation report.
Existing offline test source was inspected, particularly
`tests/artifacts/artifact-safety.test.mjs:275-345,398-435,499-530`.
No tests, build, application imports, providers or database operations were run.
Frontend source was not inspected. The stated frontend P1-P5 progress and
withheld P3 composer mounting are current user-provided status, not independently
verified by this backend audit; older reports' frontend-pending text is historical.

## 3. What ADRs currently are: answers A-H

| Question | EXISTING IMPLEMENTATION / VERIFIED LIMITATION |
| --- | --- |
| A. Canonical or artifact? | Separate artifact: `adrs` table, UUID row ID, `map_id`, `tech_arch_hash`, JSONB `adrs`, timestamps; migration 015 adds `generation_id`. Unique `(map_id,tech_arch_hash)`. `MapprSystemSchema` has no ADR field. The row UUID identifies a stored set, not an individual decision. |
| B. Information source? | `buildPrompt` sends exactly `{techStack,architecture}` from the captured, schema-parsed canonical map. Stack items include category, choice, rationale; graph nodes include id/label/type/description; edges include from/to/optional label. No original project instruction, change request, before/after history, approval evidence or previous ADR set is passed. |
| C. One or many/format? | One generated response `{adrs:[...]}`, persisted as one set with multiple structured records. JSON GET returns that set. Markdown export assembles one document grouped into Tech Stack and Architecture; numbering restarts within each group. It is not stored Markdown. |
| D. Stable identity and fields? | Each record has `subjectType`, `subjectId`, `title`, `context`, `decision`, `alternatives:[{option,reasonRejected}]`, `consequences:string[]`. Subjects are `tech_stack`, `architecture_node`, `architecture_edge`. Natural subject keys are exact category, node ID, or `from:to`. No record UUID, stored status, approval, date or supersession fields. A title is not an identity. |
| E. Independent regeneration? | Yes: owner POST `/maps/:id/adrs` generates from the captured current canonical inputs. It does not use the shared editing instruction body or Preview/Apply; there is no ADR edit handler. |
| F. Existing set on regeneration? | Same hash: upsert replaces the entire array, preserving row creation time and updating modification time. Different hash: an additional set row; old hash rows remain. S5 saves new exact generation payloads and archives a replaced unverified same-slot payload with unknown source. A valid previous generation already has its own retained snapshot. |
| G. Superseded decisions? | None. Generated ADR publications have `origin='generated'` and no parent link supplied. A general provenance `parent_id` exists but this route does not use it; it is not a decision-supersession relation. Markdown's hardcoded Accepted text is not persisted acceptance. |
| H. Recoverable through versions/history? | Canonical snapshots in `map_versions` preserve source state, not ADR arrays. `/versions` lists revision/summary/time; `/diff` supports canonical plus API/relational/document edit events only. ADR generation creates no map revision or ADR history event. S5 generation payloads and old hash rows can retain prior documents internally, but there is no ADR history/read-by-generation/restore HTTP API. Contents already overwritten before S5 preservation cannot be reconstructed from code/history with certainty. |

The prompt says exactly one record per stack category, but `groundAdrs` only
filters unknown and duplicate subjects. It does not enforce coverage, nonempty
prose, evidence-backed alternatives or even a nonempty resulting set. An empty
generated set is representable. Subject grounding must not be described as
semantic verification of decisions.

Subject keys are also not durable decision identities: replacing MongoDB with
PostgreSQL under the same stack category retains the same subject key; category
renames and node removals break matching. Edge `from:to` ignores label and has no
escaping for delimiter-containing IDs. Neither array index nor renderer numbering
can safely serve as a cross-generation decision ID.

## 4. Actual HTTP contract and access behavior

**EXISTING IMPLEMENTATION:**

| Route | Current behavior |
| --- | --- |
| `POST /maps/:id/adrs` | Authenticated owner mutation, browser Origin rules, shared generation allowance/admission. No client-supplied ADR edits or instruction are read. Successful generation returns HTTP 201 `{mapId,techArchHash,adrs,createdAt,updatedAt}`; this route's response does not add the tracked GET metadata. |
| `GET /maps/:id/adrs` | Middleware handles it before the legacy route. Legacy mode filters the current storage hash; returns existing set fields plus S5 metadata and `readMode:"legacy"`. Legacy unverified output may remain readable. |
| `GET /maps/:id/adrs?freshness=tracked` | Shared/public fresh-current read. Returns existing fields plus `sourceRevision,currentRevision,generationId,sourceFingerprint,generatorVersion,publishedAt,freshness,isCurrent,inspectionOnly,readMode:"tracked"`. A missing row is 404; a retained stale row is 409 `artifact_stale`. |
| `GET /maps/:id/adrs?freshness=tracked&includeStale=true` | Established owner session required; permits stale inspection. This resolves a retained current-table row, not any arbitrary archived generation. |
| `GET /maps/:id/adrs/markdown` | Current-only guarded export, including when no tracked query is supplied. Renders stored ADRs plus current product name from one coherent read snapshot. Stale output is blocked; no unsafe fall-through to the legacy exporter. |

Artifact responses use no-store/Vary Cookie. Headers include observed revision
and generation UUID; successful Markdown also has a render fingerprint and
Markdown content type. The render fingerprint includes generation, current
revision and renderer version; a product-name-only change can alter rendered
Markdown without changing ADR input freshness. This is expected separation of
rendering from generation inputs, not a historical decision change.

The ADR generation route reports source conflicts as 409 `artifact_source_changed`
and same-slot publication conflicts as 409 `artifact_publication_conflict`.
Existing global-capacity/daily errors, 502 `adr_failed` for exhausted schema
validation, and sanitized artifact-route failures remain separate from the S4
change error envelope. No new error contract is proposed here.

An HTTP retry of ADR POST is a new generation request: no client idempotency key
or durable ADR Apply receipt exists. The shared S5 publisher can recognize its
same internal work UUID after an uncertain commit while still current; that is
not cross-request idempotency. Refetching tracked state is different from
blindly regenerating and consuming another allowance.

## 5. Dependencies and authoritative views

| View/data | Actual input to ADR AI? | Registered ADR freshness dependency? | Authority and implication |
| --- | --- | --- | --- |
| Architecture | Yes, canonical graph. | Yes, complete canonical `architecture`. | Authoritative for the stored graph; approved edits/iteration affect inputs. No graph change automatically writes or regenerates ADR prose. |
| Tech Stack | Yes, canonical choices and rationale. | Yes, complete canonical `techStack`. | Authoritative for recorded technology choices. A choice/rationale/category change affects ADR freshness. |
| Canonical Database | No. | No. | Authoritative for conceptual entities, fields and relations. It has no explicit database-engine choice field. A Database-only Apply leaves ADRs fresh under today's declared policy. |
| Generated SQL/MongoDB schemas | No. | No. | Separately authoritative for their own reviewed/generated payloads, not canonical `dataModel`. Artifact-only R+1 does not influence ADR AI/freshness. SQL exports support multiple dialects; the existence of a SQL/Mongo schema is not proof of an approved engine switch. |
| API Contract | No. | No. | Separately tracked endpoints; its artifact-only edits do not influence ADRs. |
| Features/Overview/Design System/Development Plan | No. | No. | Logical constraints may matter to a decision, but are not passed to ADR generation. Do not invent corresponding implemented links. |
| Earlier ADRs/change history | No. | No. | Neither old reasoning nor approved before/after changes inform generation. |

Evidence: registry `ARTIFACTS.adrs.inputs='techArch'`, `inputExpression`, and
`buildPrompt`. The storage hash is SHA-256 of JSON-stringified Tech Stack and
Architecture; the provenance fingerprint is separately computed from selected
PostgreSQL JSONB text, policy and generator version. Neither hash is a decision
ID, approval record or timestamp.

Shared Preview uses `artifactInventory` against the hypothetical candidate and
R+1; Apply reports commit-time freshness. These are computed snapshots: they do
not delete ADRs, persist a stale flag, invoke AI, or synchronize other views.
Freshness can become `source_changed` after a relevant edit. A subsequent explicit
ADR regeneration captures the newly committed canonical state. Merely creating
or rejecting a proposal has no canonical effect.

**VERIFIED LIMITATION:** "fresh" means the declared inputs and saved payload
verify; it does not mean all technical views agree, the reasoning is true, or a
human accepted the ADR. Initial canonical generation and older history also do
not necessarily establish a human-approved decision. An applied proposal records
approval of its reviewed content; it does not retrospectively approve AI-inferred
alternatives that were never in that proposal.

README is a downstream assembled-output consideration, not an ADR AI input.
The guarded README Markdown branch resolves API/schema/ADR freshness and uses
their availability flags. It only links to the ADR tab; it does not embed ADR
reasoning. Its render fingerprint includes those dependency generations/statuses.
README AI freshness still uses canonical input fingerprints, so an ADR-only
regeneration need not invalidate README AI prose. A frontend assembled-output
cache must respect render identity rather than assume that source revision alone
captures changes. Frontend caching was not inspected or certified here.

## 6. Regeneration safety and exact provenance

**EXISTING IMPLEMENTATION:** `captureArtifactSource` obtains a repeatable-read,
read-only canonical/source snapshot, verifies owner and revision coherence, and
captures generation UUID, source revision, relevant input fingerprint, hash slot
and exact generation/content slot token. The connection is released before AI.
`publishArtifact` uses `revisionTransaction`: parent map lock, fresh owner/history
read, dependency-fingerprint check, selected artifact row locks and slot-token
comparison; then upsert, successful usage accounting, exact database payload
snapshot, generation attachment and commit. Failures roll back that transaction;
daily hold cleanup preserves uncertainty rather than falsely releasing a success.

Migration 015 generations retain `artifact_type`, `storage_key`, `origin`,
`source_revision`, input/payload fingerprints, generator/policy versions, complete
payload, optional parent and publication time. Source revision references the
map's canonical history. Existing generated snapshots are application-append-only;
this is not a database immutability guarantee against privileged SQL, and map
deletion cascades. Legacy archives deliberately have unknown source. Actual
fallback provider/model and prompts are not recorded as generation metadata;
the static generator marker is not proof of the exact provider execution.

**VERIFIED LIMITATION:** B1/R6's strict revision plus authoritative cross-slot
head CAS is enabled only for API Contract and both schema artifacts
(`revisionHeadCas`, provenance.ts:52). ADRs retain the older selective-input and
same-hash-slot guard. Thus:

- Two captures for the same ADR slot conflict after one publishes.
- A relevant canonical input change blocks the old ADR publication.
- An unrelated revision advance can still allow publication from the captured
  older source revision if declared inputs and slot remain unchanged. This is
  existing selective-generation semantics, not proof of current decision approval.
- Returning to the same inputs can make an earlier hash set current/fresh again.
  Different hash slots are not one decision chronology; input equality/reversion
  cannot establish a new decision date or supersession chain.
- An API/schema-only edit leaves the ADR inputs unchanged. No cross-artifact
  dependency or decision-event guard is implied by sharing a parent map lock.

Existing offline test source covers all-kind legacy preservation, ADR input
changes and owner recheck, general publication rollback, same-slot protection,
tracked exports and selective freshness. It does not establish real PostgreSQL
ADR concurrency or evidence-grounded decision semantics. No tests were rerun in
this read-only task, and no live database schema/state was inspected.

## 7. MongoDB to PostgreSQL: what history can honestly say

**EXISTING IMPLEMENTATION:** suppose revision R records MongoDB in a stack
category and an ADR generation explains it. A Tech Stack Apply at R+1 can record
PostgreSQL and a reviewed rationale in that category. Canonical snapshots/diff
show the old and new choices; proposal/history metadata identifies the applied
change. The old ADR hash row and S5 snapshot remain, and current tracked ADRs
will be stale until matching verified output exists. Regeneration can explain
PostgreSQL, but does not receive MongoDB, the approved transition or the old ADR.
It may use the same natural subject key for entirely different reasoning.

A canonical Database edit only changes entities/relations, not an explicit
MongoDB/PostgreSQL selection. It cannot be treated as such a switch unless actual
approved Tech Stack/Architecture evidence also records that fact. Likewise,
regenerating/editing a document or relational schema alone is not a product
decision to change engines.

**PROPOSAL — smallest honest preservation policy:**

1. Keep exact existing sets and generation snapshots; expose only a separately
   reviewed, authorized historical projection, retaining generation UUID, source
   revision/fingerprint and publication time. Do not relabel old source revisions.
2. Show old generated explanations as historical documents from older inputs,
   not as currently applicable or implicitly accepted decisions. Do not rewrite
   them when a later explanation is generated.
3. Derive a "technology choice changed" fact only from actual recorded canonical
   before/after state. Preserve an approved rationale verbatim where it exists;
   label any additional AI tradeoff discussion as suggestions/unknown evidence.
4. Do not infer `supersededBy` from category equality, timestamps, array index or
   a generation parent. A user-confirmed decision relation would require the
   separately approved decision identity/status/link model described below.
5. If no old ADR, old canonical snapshot or explicit rationale exists, state what
   is missing. Do not regenerate the past and present it as an original record.

The internal archive supports generation-level document history without a new
ledger table. It does not supply decision-level acceptance, predecessor links
or an approved history API; those are additional implementation/product choices.

## 8. Options A, B and C

All three options would require later explicit implementation authorization.

| Criterion | A: independent ADR AI editing | B: derived generation | C: decision-aware suggestions |
| --- | --- | --- | --- |
| Canonical consistency | Can make prose disagree with its source unless every edit remains strictly grounded; unrestricted editing is unsafe. | Source views retain authority; no ADR command changes project design. Input consistency still needs validation and honest labels. | Suggestions can be based on committed changes, but must distinguish current facts from proposed explanations. |
| Historical accuracy | Text editing is not evidence that a historical choice/rejection occurred. | Faithfully dates generated explanations to their sources; does not claim a formal decision chronology. | Can record reviewed reasoning at the time it is finalized if explicit identities/evidence are persisted. |
| Overwrite risk | Requires immutable before/after artifact edits and archival semantics. | Existing generation snapshots can preserve sets; historical browsing and labeling are missing. | Append new decisions and explicit reviewed supersession; must not auto-rewrite predecessors. |
| Schema/persistence | New ADR operations/validators and scoped hash-artifact commit/receipt/history path. Current S4K/schema versioned publisher does not accept ADRs. Independent decision states still need a model. | No canonical schema change or new table is inherently required for derived sets plus archive reads. Database subjects and tracked historical envelopes need explicit schema/API design; real approval states need persistence. | Stable decision IDs, source/change evidence, immutable content/review records and explicit status/link transitions need a new persistence design, likely additive migration. Existing subject tuples are insufficient. |
| Infrastructure reuse | Shared auth/admission/proposal/replay/lock patterns reusable, not automatic; no ADR handler exists. | Existing ADR generator, S5 snapshots/reads/freshness, map locks, quota and provider wrapper are directly reusable. | Can reuse canonical Apply evidence, proposal review and S5 patterns, but no existing automatic change-to-ADR or per-decision workflow exists. |
| Generation safety | Must extend CAS and revalidate reviewed source/head before commit. | Retain S5; if source-revision binding is strengthened, add strict ADR revision/head CAS and tests as a bounded change. | Requires exact source-event/generation binding and atomic finalization; no AI inside a locked transaction. |
| Cost and UX | Familiar editor, but creates another authority surface and difficult conflict resolution. | Lowest implementation/maintenance cost; explicit Generate/Regenerate, freshness, source and historical views. | More review steps and state, useful only if users need a real decision ledger. Automatic generation would also create allowance/latency side effects. |
| Contradictions | Highest risk of changing narrative while leaving decisions unchanged. | Generated reasoning can still be unsupported; constrain claims and surface uncertainty. | Human review helps but cannot retroactively certify AI speculation or fabricate missing old evidence. |

**PROPOSAL — recommendation:** B for the first approved scope, with explicit
history preservation and honest generated-document semantics. It fits what ADRs
already are and avoids rebuilding the editing engine around a second authority.
Do not claim that B implements individual accepted/superseded decisions. If that
is a required near-term product outcome, choose C explicitly and design its
ledger before implementation; B alone cannot satisfy that stronger requirement.
Independent prose editing (A) offers little benefit for the proposed purpose and
does not solve the missing evidence/status model.

## 9. Minimal proposed implementation sequence

These are reviewable proposals, not approved work or frozen wire shapes.

| Stage | Smallest proposed change and dependencies |
| --- | --- |
| D0: product/interface agreement | Decide B versus a true C ledger; whether canonical Database is an input/subject; generated-versus-approved labeling; history visibility; roadmap acceptance criteria. Do not reuse `adrs` or invent a new activeView contract without agreement. |
| D1: truthful derived generation | Amend ADR prompt/validation/rendering so source facts and unknown/suggested reasoning are distinguished and Accepted is not manufactured. Preserve old arrays and legacy read behavior. Require strict subject/coverage validation for new output, not silent filtering. Exact output/compatibility policy must be agreed first (`schema/adr.ts`, `services/adr.ts`, `adrRender.ts`). No auto-generation after Apply. |
| D2: coherent sources/publication | If Database is included, use an ADR-specific canonical dependency selection and matching prompt/grounding. Coordinate its storage key, policy/generator versions, legacy inspection and freshness. Do not globally alter shared `techArchHash`/`legacyTechArchHash`: env-vars/deployment use them too. Add ADR-specific strict revision/authoritative-head capture and publication recheck if binding explanations to the exact reviewed source is required. Reuse existing S5 helpers/parent lock; no AI-time locks. |
| D3: generation history and frontend | Design a minimal authorized read-by-generation/history projection from retained S5 payloads, with exact source and payload evidence. Distinguish generated document history from map revision history and individual decisions. Preserve existing public/shared reads; define archive privacy explicitly. Frontend displays derived status, source/current revision, staleness, historical inspection and explicit regeneration; no independent ADR editor. Respect render fingerprints and do not auto-export stale history. |
| D4: verification and acceptance | Offline prompt/schema/render/history/auth/quota/CAS regressions, then separately authorized isolated PostgreSQL verification and coordinated frontend/browser checks. ADR remains incomplete until its approved functionality and required verification pass. No activation is authorized here. |
| Optional C, only if selected | Design stable decision identity, approved reasoning evidence, append-only content and explicit reviewed predecessor/supersession links before any migration or UI. Use a scoped atomic participant and durable review receipts; current versioned API/schema publishers cannot simply be applied to hash-based ADR sets. Do not backfill human acceptance from generated prose. |

Canonical Database inclusion can use existing JSONB set storage for additional
record types after a schema/contract update; that does not mean today's enum,
grounding or renderer supports them. Conversely, a formal decision ledger needs
more than adding arbitrary JSON properties: current Zod parsing does not preserve
new undeclared decision fields as an approved interface. Migration need is a
design output for C, not assumed necessary for every B enhancement.

Generated SQL/MongoDB/API inputs should remain excluded initially. If later
included, capture exact generation, payload and input identities alongside the
canonical revision and recheck them under the parent lock. `sourceRevision`
alone cannot identify artifacts that regenerate without a canonical revision.
The existing ADR registry does not encode such dependencies today.

## 10. Impact on the 14-view roadmap

**USER DECISION REQUIRED:** classify ADR as a derived/history view instead of an
independent editing scope only through an explicit roadmap agreement. No count,
completion marker or release criterion was changed by this report.

| View group | Effect of the recommendation |
| --- | --- |
| Seven earlier views: Overview, Architecture, Tech Stack, canonical Database, Design System, Development Plan, API Contract | Preserve their completed authorized offline work. No ADR edit is added to their operations. Relevant approved canonical changes may make ADRs stale, with explicit regeneration/review later. |
| DB Schema (one roadmap view, two artifact modes) | Preserve backend R1-R10 and user-reported frontend P1-P5 progress; P3 production mounting remains withheld. Native/browser verification and existing enablement gates remain open. These artifacts do not acquire ADR dependencies by implication. |
| ADR | Under B, replace a proposed editor requirement with approved criteria for derived generation, provenance, truthful labeling and history/inspection. This is a proposed change, not ADR completion. Under C add explicit decision finalization/supersession acceptance criteria. |
| README | Remains its own unresolved scope. It already assembles canonical sections and fresh artifact availability; ADR rationale is not embedded. Do not infer that README should automatically share ADR's product classification. |
| Environment Variables and Deployment | Separate generated artifacts currently sharing the Tech Stack/Architecture hash; protect their behavior when changing ADR dependencies. Their editing/derived classification needs its own later task. |
| All and JSON | Remain unresolved aggregate/canonical scopes. A derived ADR artifact should not silently become part of canonical JSON or an All mutation. Any aggregate approval must enumerate supported targets; no root schema expansion is implied. |

Generation itself remains an explicit allowance-consuming operation. Under B,
users approve source changes through their existing Apply flows; reading derived
explanations is not a second recorded approval. A separate "Finalize/Accepted"
action would select C-like persistence and require a new reviewed contract.
Neither path removes all-view verification or explicit release authorization.

## 11. Confirmed risks versus product choices

| Finding | Classification | Required handling before a later implementation |
| --- | --- | --- |
| Whole-set same-hash replacement; old frontend set disappears | VERIFIED LIMITATION | Preserve S5 archives, expose agreed historical inspection, avoid replacing history with regenerated text. |
| No stable individual decision/status/supersession identity | VERIFIED LIMITATION | Use generation-level history under B; design explicit records before C. |
| Hardcoded Accepted and invented rejection reasons | VERIFIED LIMITATION | Correct labeling/evidence policy before claiming trustworthy decisions. Legacy output must not be automatically promoted to accepted. |
| No canonical Database dependency/subject | VERIFIED LIMITATION; inclusion is USER DECISION REQUIRED | Agree exact input/subjects, version/policy/key compatibility and validation. |
| No generated-artifact input dependency | EXISTING IMPLEMENTATION; inclusion is USER DECISION REQUIRED | Do not invalidate ADRs for artifact edits until an actual input contract exists. Later inclusion needs immutable generation bindings/CAS. |
| ADR has no strict revision/cross-hash-head CAS | VERIFIED LIMITATION | Existing selective-input behavior is not a broken B1 guarantee; any stronger decision-bound workflow must implement/test the missing guard explicitly. |
| No public generation-history reader or ADR events | VERIFIED LIMITATION | Small authorized archive projection for B; deliberate event/ledger contract for C. Do not add fictitious map revisions on historical reads. |
| Source state does not prove historic human rationale | VERIFIED LIMITATION | Restrict claims, retain explicit evidence, distinguish generated/unknown/approved. |
| Raw archive payload exposes internal row/source metadata | VERIFIED LIMITATION for directly exposing storage | Project only approved fields; preserve owner/shared-read boundaries; do not expose private proposal instructions/prompts or unrestricted provenance tables. |
| Hash shared by env-vars/deployment; old consumers expect current array | Compatibility risk | Use ADR-specific changes, additive/negotiated envelopes and fixtures; preserve inspection of legacy sets. |
| Repeated POST can regenerate and consume another unit | EXISTING IMPLEMENTATION | Preserve explicit action/refetch semantics; durable new-request recovery would require a separate agreed extension. |
| Older content may already have been lost pre-S5 | VERIFIED LIMITATION | No inferred restore, invented provenance or retrospective status backfill. |

## 12. Decisions requiring explicit user approval

1. B as a derived generated-document view, or C as a formal decision ledger?
   These are different completion criteria; A is not recommended.
2. Include canonical `dataModel` as an ADR input and add supported entity/relation
   subjects? If so, agree the boundaries: a conceptual model is not an engine choice.
3. How should generated context/alternatives be displayed when no approved
   rationale exists? Recommended: never claim historical rejection/acceptance;
   show uncertainty or suggested tradeoffs, with no automatic finalization.
4. Is generation-level history sufficient initially, with individual supersession
   deferred? If not, approve the identity/status/link design task before code.
5. Should historical ADR documents be owner-only or intentionally shareable?
   Current stale inspection is owner-only; no broader archive access is assumed.
6. Approve revised ADR roadmap criteria and frontend contract before implementing
   the selected stages. No implementation/activation approval is inferred here.

## 13. Future tests, not executed in this audit

- Prompt capture proves only agreed canonical inputs are sent; approved facts,
  explicit rationale and suggested tradeoffs are distinguished. No invented
  historical alternatives or approval state; exact subject coverage/ambiguity
  tests replace silent acceptance of incomplete new output.
- Canonical Architecture/Tech Stack changes versus Database-only and unrelated
  edits; before/after freshness and no automatic generation/usage side effects.
  If Database becomes a dependency, both prompt and fingerprint tests must change
  together. API/SQL/Mongo artifact edits remain unrelated unless explicitly added.
- MongoDB to PostgreSQL across approved canonical revisions, missing prior ADRs,
  unknown legacy source, same category/different choice, renames, removals, edge
  key ambiguity and A-to-B-to-A reversion. Do not infer decision lineage from keys.
- Same-slot and cross-hash generations, source changes/reverts, concurrent owner
  changes, unchanged-input revision advances under the selected policy, lost
  acknowledgements, retry/usage recovery, failed archive/attach/commit rollback.
  Use controlled offline barriers; native PostgreSQL locks/atomicity need separate
  authorization and execution.
- Full archived payload/ordering/unknown metadata preservation, exact JSONB source
  and wire values where extensions are retained, immutable generation IDs and
  real source revision FK. Do not assume the DB-schema-only numeric remediation
  globally changed ADR parsing or promise new raw-extension DTO behavior.
- Shared fresh reads, owner stale/archive inspection, privacy/error sanitization,
  current-only exports, Markdown status truth, legacy array compatibility and
  render-fingerprint changes. No archive HTTP read may consume quota or mutate state.
- README assembled output sees fresh ADR availability changes without inventing
  AI dependency invalidation; env-vars/deployment keys/behavior remain unchanged.
- S4/S4K/DB Schema replay, quota, history and release-gate regressions. If C is
  selected, add explicit append/finalize/supersede race and immutable-receipt tests;
  none of those capabilities is claimed present now.

## 14. Git preservation and review boundary

Before interruption, the substantive investigation and this 417-line report were
complete. The last successful mutation created this document; final preservation
verification and the user-facing report remained unfinished. Recovery read the
saved report completely, checked the requested 15 topics and rechecked only its
key ADR/model/dependency/publication statements. No analysis was regenerated and
no product recommendation was changed.

The previous execution captured a SHA-256 baseline for **252 nonignored
tracked/untracked repository files**, but retained its hash map only in tool
memory. That map is unavailable after interruption. The earlier output proves
the capture occurred, not a completed final comparison. No retrospective
byte-for-byte preservation claim is made from that lost baseline.

Recovery captured a new baseline of **253 files**, including this report. Its
final comparison checks that the other 252 files remain byte-identical during
recovery; this does not prove their state across the interruption. The current
18 modified tracked paths match the earlier Git output, and the only additional
untracked path is this audit. The pre-existing source/test changes and untracked
S4I/S4J/S4K/DB Schema files remain separate from this documentation-only task.
HEAD remains `0866be45f221cd5579e1f252f582884538a9a850`, branch `main`, index empty.
Ignored private configuration/recovery files were not read or modified.

No application/test/schema/prompt/migration/dependency/roadmap file was changed.
No tests/builds, database/native engine, live provider, application service,
browser, commit, push, deployment, feature activation or service restart was run.
Existing test source is evidence of coverage only; no new passing test count or
native verification is claimed. `git diff --check` passed with exit 0; existing
LF/CRLF notices are warnings. Because this report is untracked, it also receives
a separate whitespace check rather than relying on the tracked diff check.
Final recovery verification passed (exit 0): **252 non-report files unchanged**,
only this report modified, zero missing/additional paths relative to the recovery
baseline, zero report trailing-whitespace errors, and unchanged HEAD/branch/index.
The exact tracked changed-file list still consists of the same 18 pre-existing
paths. This audit is the only file added by the investigation and the only file
edited during recovery. The lost original baseline limitation remains as stated.
Database Schema P3 mounting restrictions, native/browser verification requirements
and the deployment prohibition are unchanged.

**Verdict: investigation complete; product contract remains undecided.** The
recommended next step is review and explicit agreement on D0, especially derived
document history versus a formal decision ledger. Do not begin implementation
automatically. Deployment remains prohibited until all required views satisfy
their approved functionality/verification and explicit release approval is given.
