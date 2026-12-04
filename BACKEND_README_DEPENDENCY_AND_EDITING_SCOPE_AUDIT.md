# README R0 — dependency, generation and editing-scope audit

2026-11-27. **AUDIT COMPLETE. Read-only investigation and product recommendation.**
No README editing scope, dependency policy, roadmap change or implementation is
approved by this report. No application code, tests, fixtures or frontend changed.

Labels: **EXISTING** = verified existing implementation from inspected working-tree
source, not deployed/runtime certification; **LIMITATION** = verified source-backed
gap, not necessarily a deployed incident; **PROPOSAL** = proposed product direction,
unimplemented; **DECISION** = user decisions requiring explicit product/contract approval.

## 1. Executive summary

README is already a composed document. AI writes only an introduction (`overview`)
and ordered setup steps (`gettingStarted`). Backend code builds Features, Tech
Stack, Architecture and Roadmap from canonical project data. It adds links to
fresh API Contract, generated schemas and ADRs; it does not embed their content.
The complete Markdown is rendered on demand, not stored as an editable file.

**PROPOSAL: a narrow Option C hybrid**, if the user approves documentation editing:
keep technical facts derived, and allow reviewed changes only to the two existing
stored prose/setup fields. There is a concrete reason for this control: package
installation, environment setup and run commands are not fully specified anywhere
in the current canonical model or supplied as repository evidence. A user cannot
reliably correct these documentation details through Architecture/Tech Stack
editing alone. This differs from ADR's purpose of explaining source decisions.

This is **not** a recommendation for unrestricted Markdown editing or another
source of architectural truth. The current rendering is mixed generated/derived;
independent editing is not implemented. Preserve existing generated behavior
until the product boundary and regeneration policy are approved. If editable
documentation is not wanted, Option B is the smaller alternative.

Important findings before any later implementation:

- The README prompt omits canonical `product.summary` and `dataModel`, despite a
  conservative fingerprint covering the entire canonical system. An Overview
  change makes README stale but regeneration does not directly receive that new
  summary. A prior contract called adding summary an enhancement; it is still
  not implemented or authorized here.
- Generation dependencies differ from assembled-output dependencies. Supporting
  artifact regeneration can change the Markdown/render fingerprint without
  making README AI prose stale or requiring another AI charge.
- Frontend same-workspace publication invalidation exists. Composite render
  identity is nevertheless discarded by its text adapter; some same-revision
  support races are checked only through primary README identity/content.
- S5 retains old generated prose and source provenance. It does **not** retain an
  exact historical full Markdown render, its optional support selection or export
  moment. No public README generation-history reader exists.
- A future reviewed README edit needs cross-version generation protection and
  a server-enforced regeneration policy. Today's same-slot guard is insufficient
  to protect an R+1 edited artifact from pending older-slot generation.

No such corrections were implemented in R0. README is not declared complete;
ADR D4, DB Schema P3/native/browser and all release restrictions remain unchanged.

## 2. Context, evidence and exact source inventory

Backend: `C:\Users\HomePC\mappr-backend`, main,
HEAD `0866be45f221cd5579e1f252f582884538a9a850`, empty index. Existing dirty/untracked
D1–D3B/S4I/S4J/S4K/DB Schema work was preserved. Frontend is accessible at
`C:\Users\HomePC\mappr-client\frontend` (abbreviated **F/** below).

No current master/cross-account handoff was found in either repository, including
the named `MAPPR_CROSS_ACCOUNT_HANDOFF_2026-11-23.md`. Its content is not inferred.
Used current source and available stage reports instead: backend ADR D2/D3B,
DB Schema R6/R10 and S4K B5/S5; frontend ADR D3C and S5-related source/tests.
These reports describe bounded offline work, not native/deployed verification.
The user-provided current status takes precedence over older “not started” text.
No applicable backend AGENTS.md was found. Read frontend AGENTS; its Next.js code
writing requirement is not invoked because no frontend code is being written.

| Inspected file(s) | Relevant functions/evidence |
| --- | --- |
| `src/schema/readme.ts` | GettingStartedStepSchema, GeneratedReadmeSchema, ReadmeRecordSchema and Gemini response schema. |
| `src/services/readme.ts` | SYSTEM_INSTRUCTIONS, buildPrompt (line 16), generateReadme (46), ReadmeValidationError. |
| `src/services/readmeRender.ts` | renderFeatures (16), renderTechStack (24), renderArchitecture (32), renderGettingStarted (52), renderRoadmap (63), renderOtherArtifacts (80), renderReadme (92). |
| `src/routes/readme.ts` | toRecord (15), currentVersion (34), loadSystem, loadArtifactFlags (60); JSON GET (80), Markdown GET (105), POST generation (143). |
| `src/db/migrations/010_readmes.sql`, `015_artifact_provenance.sql` | Storage/uniqueness, retained snapshots, source FK, origin/parent and map deletion behavior. Read only. |
| `src/services/artifacts/registry.ts` | ARTIFACTS.readme, inputExpression, inputFingerprint, storageKey, generatorVersion, rendererVersion and serializeArtifact. |
| `src/services/artifacts/provenance.ts` | captureArtifactSource, artifactReadTransaction, lockOwner, publishArtifact, revisionHeadCas, saveGeneration, archiveUnverified, freshness, resolveArtifact, artifactInventory and scoped review publishers. |
| `src/middleware/artifactReads.ts` | Actual structured read/export interception, optional artifact resolver, README assembly and renderFingerprint. |
| `src/app.ts`, `middleware/anonSession.ts`, `mapEditAuthorization.ts`, `mutationOrigin.ts` | Route precedence, established owner mutations, public reads, explicit owner inspection, Origin/CORS. |
| `src/services/dailyAdmission.ts`, `rateLimit.ts` | Shared configured allowance, holds/settlement/cleanup and legacy admission-off counters. |
| `src/schema/mapprSystem.ts`, `changeProposal.ts`, `services/changes/overview.ts`, `provider.ts`, `artifacts.ts`, `apiContractCommit.ts`, `dbSchemaCommit.ts` | Canonical versus artifact boundaries; existing supported editing dispatch/commit infrastructure excludes README. |
| `src/routes/iterate.ts`, `diff.ts`, `services/adrHistory.ts` | Canonical revision/history and scoped artifact events; ADR generation history is ADR-specific, not a generic README reader. |
| `BACKEND_CHANGE_CONTRACT.md:298–310,344` | Historical proposed README summary-input enhancement; source confirms it remains unimplemented. Not treated as current policy. |
| **F/**`src/components/ReadmeView.tsx`, `ReadmeView.module.css` | loadReadmePreview, generateReadmePreview, ReadmeContent, ReadmeOutline; file-style reader and controls. |
| **F/**`src/components/ReadmeMarkdown.tsx`, `src/lib/readme-markdown.ts` | ReactMarkdown, guarded code copy, prepareReadmeDocument, original Markdown/AST, tables and heading IDs. |
| **F/**`src/lib/api.ts` | ReadmeRecord/GettingStartedStep, getReadme (919), runReadme (923), getReadmeMarkdown (931), trackedArtifact, mutateArtifact, requestText. |
| **F/**`src/lib/artifact-document.ts`, `artifact-output.ts`, `artifact-safety.ts` | artifactDocument/generateArtifactDocument; checkedArtifactDownload/Copy, sameArtifact, exportExpectation. |
| **F/**`src/lib/use-generated-artifact.ts`, `generated-artifact-cache.ts`, `tracked-artifact-cache.ts`, `artifact-workspace.tsx` | Entry epochs, scope/high-water authority, generated/inspection state, dependency invalidation, focus/pageshow retirement. |
| **F/**`src/components/ArtifactActions.tsx`, `ArtifactSafety.tsx`, `MapWorkSpace.tsx`, `AllView.tsx`; `src/lib/api-contract-change.ts`, `overview-change.ts` | Existing owner/server authority, active tab wiring, canonical artifact refresh and remaining scope boundaries. |
| **F/**`mappr-readme-redesign.md` | Existing repository-file-preview brief; inspected and preserved, not implemented again. |
| `tests/artifacts/artifact-safety.test.mjs`; **F/**`src/lib/artifact-safety.test.mjs`, `generated-artifact-cache.test.mjs`, `readme-markdown.test.mjs` | Existing coverage source for publication, composite rendering, invalidation, inspection, copy/export and Markdown fidelity. Tests were not executed in R0. |

## 3. Actual data model, generation and storage

**EXISTING:** README is outside MapprSystem. Stored/public generated data is:

```text
{mapId, version, overview: string,
 gettingStarted: [{description: string, command: string|null}],
 createdAt, updatedAt}
```

`readmes` stores UUID row ID, map FK, integer version, overview text,
getting_started JSONB and timestamps, unique `(map_id,version)`. Migration 015
adds a generation pointer. There is no stored complete Markdown, README canonical
section, user-customization flag, separate notes/license fields or stable setup-step
ID. Command null means no literal command; empty strings/arrays are currently
representable. New generated structured validation checks shape, not whether
commands exist in a repository or the prose is semantically true.

**Generation source** (`buildPrompt`) is exactly:
`{meta, features, techStack, architecture, developmentPlan}`. It is not the entire
system despite full-system freshness. The instructions ask for a cohesive short
overview and practical stack-specific setup/run steps. `product.summary`, users,
concepts, dataModel, designSystem, original repository contents, package scripts,
actual environment-variable artifact, deployment runbook and earlier README are
not sent. Provider integration uses existing generateStructured/schema retries
and configured fallback; no live provider was inspected or called.

The comment explicitly delegates grounding to the prompt because these fields
are prose. No deterministic source-fact equality, command existence/execution
check, nonblank coverage guarantee or “2–4 sentences” enforcement exists. Ordinary
Zod objects are not a strict unsupported-field editing validator. Prompt guidance
must not be described as proof that the README is operationally accurate.

POST captures the server-owned canonical source/revision, reserves the existing
daily attempt, runs AI outside locks, then uses S5 publication with the original
upsert and successful usage in the transaction. Same-version regeneration
replaces **both** stored fields, preserving row createdAt and updating updatedAt;
different captured revisions use different rows. No canonical revision is created
just to regenerate README. The request accepts no supported editing instruction
or client-provided replacement content; there is no README Preview/Apply/Reject.

## 4. Source and dependency matrix

| Source/view | AI prompt | Deterministic Markdown | Current README AI freshness |
| --- | --- | --- | --- |
| Canonical meta | Yes | Product name heading | Included in full-system fingerprint. |
| Canonical Overview/product.summary, concepts, users | **No direct fields** | Not separately rendered | Included conservatively; change can stale prose without new summary being supplied to regeneration. Meta tagline/features are not a substitute for the actual summary field. |
| Features | Yes | Names/descriptions | Included. |
| Tech Stack | Yes | Category/choice/rationale | Included. |
| Architecture | Yes | Nodes, descriptions and label-resolved connections | Included. |
| Canonical Database/dataModel | No | No entity/field/relation section | Included conservatively. No new Database dependency is proposed by implication. |
| Design System | No | No | Included conservatively. |
| Development Plan | Yes | Phases, item descriptions and feature-name associations | Included. |
| Saved README AI fields | Generated output, **not prior-output input** | Overview and Getting Started | Payload integrity and source provenance verified. |
| API Contract | No | Availability/link only; no endpoints embedded | Artifact generation/content not an AI input; export separately resolves fresh availability. |
| Generated relational/document schemas | No | Two availability/links, no DDL/collections embedded | Same separation; canonical dataModel inclusion does not mean generated schema contents feed the prompt. |
| Current ADR set | No | Availability/link only, no ADR reasoning embedded | Same separation. Historical ADR inspection does not affect README inputs. |
| Environment Variables | No | No README availability flag or embedded variables | Not a registered README artifact/render input. A suggested env command is AI inference from stack context, not this artifact. |
| Deployment | No | No README availability flag or runbook embedding | Not a registered README artifact/render input. Deployment has its own env-vars render dependency. |

**Three identities must remain distinct:**

1. Version slot: captured canonical revision stored on the README row.
2. S5 generation/input identity: generator/policy plus exact full canonical JSONB
   text and saved payload. Current markers: `readme:s5a-1`, policy
   `s5a-provenance-v1`; README renderer currently uses registry fallback `s5a-1`.
3. Assembled-output identity: primary generation, observed current revision,
   API/schema/ADR selected generations/statuses, renderer version and dialect
   parameter in the existing render fingerprint. For README dialect is not a
   meaningful rendering mode. This is not persisted as generation input/history.

No R0 narrowing or expansion of these policies is made. Adding summary to the
prompt later requires an approved README-specific generator policy/version change;
it does not justify changing ADR/env-vars/deployment shared hashes.

## 5. Current HTTP, freshness, export and history lifecycle

| Route | Actual effective behavior |
| --- | --- |
| `POST /maps/:id/readme` | Established owner mutation and existing Origin rules. Shared configured allowance; 201 stored-fields envelope. Explicit generation only. |
| `GET /maps/:id/readme` | Middleware legacy lookup by current version; structured saved fields plus S5 metadata. Public/shared compatibility read, not freshness authority. |
| `GET /maps/:id/readme?freshness=tracked` | Public/shared verified fresh output; may reuse an older version with equal canonical inputs. Missing 404; saved stale/unknown 409 artifact_stale with metadata but no payload. |
| `GET /maps/:id/readme?freshness=tracked&includeStale=true` | Established owner saved inspection, 401/404 protection. Structured fields only; no stale full-document assembly. |
| `GET /maps/:id/readme/markdown` | All requests, including legacy URLs and HEAD, pass S5 current-only export guard. Fresh primary README required; no stale/includeStale escape hatch. |

`artifactReadMiddleware` is mounted **before** readmeRouter. Its coherent snapshot
and fresh optional-artifact selection are authoritative for actual Markdown HTTP
behavior. The older `loadArtifactFlags` function in the route checks existence by
current version/hash; it is not the live export's dependency policy and must not
be mistaken for the guarded resolver. Known-route failures do not fall through.

Markdown combines current canonical sections with verified current stored prose.
Each optional artifact is included only if its S5 record is fresh. Missing/stale
optional support omits its link and appends an explicit omission note; it does
not block an otherwise-fresh primary README or trigger AI. Missing/stale primary
README does block export. Guard responses preserve no-store/Vary Cookie and
current-revision/generation headers; successful Markdown also returns a render
fingerprint and Markdown content type. Coherence means one request snapshot,
not that all AI suggestions have been verified against a real project repository.

Any canonical value change changes the full-system fingerprint, conservatively
staling old generated README. An artifact-only R+1 with identical canonical JSON
can leave an older-source README fresh; row version/sourceRevision need not equal
currentRevision. Supporting-artifact regeneration at unchanged map revision can
alter links, omission notes or render identity without staling AI prose. No automatic
generation is performed by reads, source Apply or freshness recomputation.

Generation has existing same-slot token CAS, input fingerprint/ownership rechecks
and parent-map/artifact-row locking, atomic upsert/provenance/usage and failed-hold
cleanup. `revisionHeadCas` currently selects only API Contract and the two schema
kinds, **not README**. Different-version pending work can publish after an
artifact-only revision if canonical inputs and its own slot remain unchanged.
Source revision remains captured R. Do not silently replace this policy in R0.

Quota uses existing legacy counting when admission is disabled and transactional
holds/success settlement when enabled; current hosted flag values were not read.
Existing defaults are configurable, not a new README quota. Capacity is 503,
daily exhaustion 429, generation source/publication conflicts 409, schema generation
failure 502/readme_failed and sanitized infrastructure errors use existing handlers.
Public POST has no client idempotency guarantee: after lost acknowledgment refetch
tracked state before an intentional new billable request. Internal same-work
recovery is conditional, not a durable cross-request editing receipt.

**Retention:** S5 preserves exact row JSONB payloads and generation/source metadata;
verified prior generations remain and unverified overwritten rows are archived
with unknown source. Different version slots also remain. Preservation is
application-append-only, not immunity to privileged SQL or map deletion cascades.
Pre-preservation overwritten data cannot be invented. No public README generation
history or restore reader exists; ADR D3B endpoints are hardcoded to ADR type.
Canonical `/versions` and `/diff` do not expose README generation content/events.

**History limitation:** saved payload contains the two AI fields, not the full
Markdown. Canonical history can identify source technical data, but exact past
optional flags/render selection and exported Markdown were not stored. Independently
regenerated support at one canonical revision and later renderer versions make
“rebuild the exact historical full README” an unsupported claim. A future history
contract must choose prose-generation history or explicitly retain assembled-render
evidence; sourceRevision alone cannot recover the latter.

## 6. Existing frontend — confirmed source, not browser certification

The README view already implements a continuous repository-file preview, compact
README.md header/version, Outline, server-Markdown export and explicit Generate/
Regenerate. CSS uses natural document flow rather than a fixed-height vertical
document scroller; code/tables can scroll horizontally. Responsive/focus behavior
exists in source but was not measured in a browser. The redesign brief is preserved;
this task does not restart that visual work.

`ReadmeView` loads the tracked structured record and full server Markdown as a
single preview unit. `artifactDocument` does not mix saved stale prose with live
canonical sections: inspection returns markdown null, displaying SavedArtifactFields.
Current previews render the exact original Markdown string through ReactMarkdown;
`prepareReadmeDocument` adds AST-based pipe tables/headings without replacing the
exported source string. The outline uses actual headings and collision-safe IDs.
Code blocks have guarded copy, not execution. No raw-HTML plugin/editor is added.

`runReadme` POSTs then refetches tracked state; it does not install raw 201 data.
Generation errors can recover verified current data after uncertainty without an
automatic second AI call. Preview failure never pairs new record metadata with an
old Markdown string. Current download/copy use pre/post reads, content/identity
checks, scope epochs and safety state. Shared action controls gate export, while
generation's authoritative owner check remains on the backend; this view does not
itself receive an owner-eligibility prop or implement a README editor.

Stored preview version is source slot version, not a freshness calculation.
ArtifactSafety separately displays source/current verification. A badge alone
must not be read as “latest map revision” or require unnecessary regeneration.

### Cache findings: implemented protection and exact remaining gaps

| Source-backed behavior | Assessment |
| --- | --- |
| GeneratedArtifactCache.invalidateDependencies | API/schema/ADR publication through tracked generation invalidates README entries before and after the operation, including same-revision publication. Environment-variable publication invalidates Deployment, not README. |
| Workspace authority/scope | Canonical source/revision/session context changes create/retire caches. Focus/pageshow retire tracked state. Tab mounting reloads loaded current entries. Epochs prevent superseded operations installing stale results. |
| API/schema approved edits | Existing shared controller/authority revision refresh and workspace re-keying retire the old revision's artifact cache. No artificial README AI dependency on their edited content is inferred. Schema P3 composer remains unmounted. |
| External/same-revision regeneration | No subscription/push notification was found. Another session can change optional support while a mounted README preview remains visible until explicit reload, remount, foreground revalidation or output verification. No continuous remote invalidation guarantee. |
| Composite render fingerprint | Backend correctly computes it; frontend requestText validates nonblankness if present, then returns only text. ArtifactExportExpectation carries primary revision/generation, not composite render identity. That fingerprint is not retained/compared by ReadmeView/artifactDocument. |
| Pre/post assembly check | artifactDocument compares primary structured README records; a support-only change can leave those identical. One server response is coherent, but acceptance does not prove it is still the latest assembled support snapshot afterward. |
| Download/copy content checks | checkedArtifactDownload/Copy re-fetch assembled preview and compare full wrapped record/Markdown, catching text-changing support drift in those comparisons. Same availability/text with different support UUIDs is invisible once the render fingerprint is discarded. Do not claim every export is incorrect; document the missing composite identity evidence. |
| Header presence | requestText checks revision/generation when supplied and nonblank render values when supplied; it does not require all of them for README. Current backend does supply them. This is a client validation gap, not evidence that deployed responses omit headers. |

These are investigated limitations, not repaired bugs or dynamically reproduced
incidents in R0. Existing test source covers local publication invalidation,
saved-inspection isolation, primary-generation drift, exact omission notes and
safe Markdown rendering. It does not replace coordinated support-race/browser
verification or prove composite-fingerprint consumption.

## 7. Source-of-truth and customization risks

1. **Two authority surfaces:** patching arbitrary full Markdown could replace
   Features/Architecture/Tech Stack/Roadmap while canonical views remain unchanged.
   No current canonical README field exists to reconcile such divergence.
2. **Field scope is not semantic proof:** even overview/setup prose can claim a
   different database or feature. Deriving technical sections does not prevent
   contradictions inside free text. Both AI-only and hybrid approaches need honest
   source context, review and bounded claims; schema validation is not a truth detector.
3. **Missing actual source evidence:** Overview summary is omitted, and repository
   files/scripts/URLs/ports/env definitions are not inspected by generation. “npm
   install” or an env variable can be a plausible suggestion rather than a proven
   setup command. The backend never executes or validates commands operationally.
4. **Regeneration overwrite:** today no supported human customization workflow exists.
   If one is added, existing POST would still replace both fields unless guarded
   server-side. Private snapshots do not by themselves preserve a user's visible
   customizations or supply a recovery UI. User confirmation in the browser alone
   cannot protect against another old client invoking the existing POST.
5. **Reviewed-edit race:** a future README edit at R+1 can leave canonical JSON
   unchanged. A pending generator at R can then pass full-input and old-slot checks,
   publish later and become the selected fresh row ahead of the edited R+1 content.
   Strict revision/authoritative-head CAS must precede such editing enablement if
   C is approved. This is a future contract dependency, not a new ADR policy or
   a claim that current derived-generation semantics already promise strict CAS.
6. **Export availability wording:** current link flags mean S5-fresh saved artifacts,
   not proof every SQL/Mongo renderer can export the payload. Schema export can
   independently return typed 422. “DDL export available” is capability copy, not
   verified per-artifact renderability. The ADR link's “reasoning behind choices”
   must not be interpreted as approved historical reasoning under D0/D1.
7. **Markdown structure:** renderReadme interpolates strings and fixed code fences;
   it does not independently prove that embedded Markdown cannot alter headings/
   fences or that suggested commands are safe. ReactMarkdown does not execute
   shell code; parser safety and faithful exported text are separate requirements.
8. **History and legacy data:** complete AI payloads/source snapshots are retained,
   but exact assembled renders are not. Unknown setup-step extensions and missing
   stable IDs need explicit preservation/diff rules before editing; ordinary
   JSON parsing is not blanket certification of unknown numeric extensions.

## 8. Product models compared

| Criterion | A — independent full README editing | B — fully generated/derived | C — derived facts + bounded editable prose/setup |
| --- | --- | --- | --- |
| Canonical consistency | Highest divergence risk; requires deciding who owns duplicated technical sections. | Strongest single technical source, but AI prose can still hallucinate. | Derived sections stay authoritative; editable fields remain documentation, not canonical changes. Textual contradictions still require review. |
| User control | Maximum, including deliberate unsupported technical claims. | Source edits/regeneration only; cannot reliably preserve precise setup corrections. | Lets users correct introduction/real setup details without changing unrelated technical models. |
| Existing model fit | Needs a new full-document storage/override model or Markdown round-trip splitting. | Closest to existing behavior. | Existing two-field separation is a natural starting boundary; no additional content fields are inherently needed. |
| Freshness | Must define whether a detached document can be current when canonical facts differ. | Existing full-system S5 provenance reusable; preserve explicit regeneration. | Needs exact artifact-bound proposals, stale-customization policy, reviewed lineage and protected regeneration. |
| History | Full independent documents and conflict/reconciliation evidence required. | Current generation snapshots retain prose, not original full Markdown exports. | Immutable prose edits/receipts and source bindings can reuse S5 patterns; full historical assembled renders remain a distinct choice. |
| Export safety | Editing rendered facts can undermine derived guarantees; new arbitrary Markdown controls needed. | Current guarded assembly can remain; composite cache gaps still need targeted verification. | Guarded assembler remains; preview/diff must make edited versus derived material explicit and retain render evidence appropriately. |
| Authorization/lifecycle | New broad domain, approval semantics and revision strategy needed. | Existing owner generation/current/shared/inspection flows suffice. | Reuse shared Preview/Apply/Reject authorization/replay/quota concepts; actual README handler, diff and scoped commit do not exist. |
| Cost and complexity | Largest backend/frontend/validation cost. | Lowest implementation and maintenance cost; repeated AI generation can cost more when merely fixing wording. | Moderate bounded implementation; proposed Preview should use established allowance, Apply/Reject no new AI charge. Those policies need contract confirmation. |
| UX | Flexible document editor but another competing project-design surface. | Simple reader/generate/export; user corrections can be overwritten or difficult to express. | Keep current repository reader; compact review flow restricted to named stored sections, not an interactive technical dashboard. |

**Recommendation — PROPOSAL:** C restricted to `overview` and `gettingStarted`,
with existing canonical sections and optional links rendered by the server.
These fields are documentation output, not canonical `product.summary` or
Architecture/Tech Stack/Database updates. Their stored values remain separate
from generated technical facts. Do not add full Markdown replacement, new notes/
license/contributing fields, general index models or stable step IDs without need.

For an initial implementation, treating Getting Started as one complete ordered
array is smaller and more truthful than pretending steps have stable IDs. A full
before/after review can expose ordering changes. Exact operations, wire scope,
diff fields and legacy extension semantics must be reconciled before code; the
frontend navigation key `readme` is not proof of an existing editing contract.

**Alternative:** if the user prefers no independent documentation control, approve
B explicitly and scope follow-up to truthful source/prompt coverage, derived export
fidelity, cache correctness and any chosen generation-history reader. Do not build
C merely to tick a 14-view editing count. A full-document independent editor (A)
has no demonstrated need sufficient to justify its competing authority here.

## 9. Decisions requiring explicit user approval

1. **B or narrow C?** Does README need user-controlled introduction/setup corrections,
   or remain a generated reader only? This is independent of ADR's approved B policy.
2. **Source coverage:** add canonical product.summary to README generation? Preserve
   current full-system fingerprint initially or deliberately approve narrower
   inputs later? Canonical Database/generated artifacts/env/deployment do not become
   prompt inputs merely because they are technically related.
3. **Claims and commands:** distinguish suggested setup instructions from verified
   repository facts. What should happen when exact commands/env values are not
   supported by provided evidence? No operational verification is implied by saved text.
4. **Regeneration ownership under C:** after a reviewed edit, should Regenerate produce
   a review proposal rather than immediate overwrite, or require an explicitly
   approved discard/replacement contract? Recommend reviewed replacement, enforced
   on the backend, with retained prior content. Do not silently change POST now.
5. **Stale custom prose:** preserve it for inspection and require explicit review.
   Reaffirming unchanged text after source changes is not automatically supported:
   shared editing rejects semantic no-ops. A separate approved revalidation policy,
   or real edited candidate, is needed; never relabel old provenance as fresh.
6. **History promise:** generation/prose edit history only, or exact historical full
   Markdown with immutable renderer/support evidence? Existing snapshots support
   the former more directly, not the latter. Readme history privacy/contracts are
   not automatically inherited as implemented ADR endpoints.

No product decision above is taken by this audit. No activeView/operation/diff/
receipt/event wire shape is frozen and README is not marked roadmap-complete.

## 10. Smallest bounded follow-up sequence — conditional proposals

| Stage | Work only after separate approval |
| --- | --- |
| README R1 — product/contract | Decide B/C and the questions above. For C, agree the two-field editing boundary, complete ordered-step semantics, exact artifact base/diff/receipt/history and regeneration policy; preserve current APIs until coordinated changes are approved. |
| README R2 — source/output integrity | Targeted source/prompt truthfulness and composite render/header/cache evidence. Any summary-input or output-label change gets only necessary README-specific generator/renderer versioning and legacy inspection compatibility. For C, implement/test strict README revision/head generation CAS before edited publication can be enabled. No shared ADR/env/deployment hash changes. |
| README R3 — pure C validation/diffs, if chosen | Reuse S4K-style immutable base/candidate patterns; validate only approved prose/setup fields, preserve ordered content/unknown metadata under agreed rules, reject unsupported canonical/full-document edits and no-ops. No new generic editing framework. |
| README R4 — shared C lifecycle, if chosen | Artifact-bound Preview, immutable persistence and quota/replay; independently reconstructed atomic R→R+1 Apply with unchanged canonical JSON, exact reviewed README payload, S5 review lineage and durable receipt. Add a scoped README commit participant rather than assuming API/schema typed publishers already accept it. Guard regeneration, rejection and historical evidence per R1. |
| README R5 — frontend/offline handoff | Reuse current continuous document reader/outline/copy/export and shared composer/review patterns if C approved. Keep derived sections visibly read-only. Add actual backend fixture-based validation and scope/cache isolation, not a replacement reader/redesign. B omits editing stages. |
| Separately authorized verification | Native PostgreSQL source/JSONB/lock/CAS/rollback/replay/retention and coordinated browser/E2E/cookie/export/race tests. Existing ADR D4, schema native/P3 and all-view release gates remain independent; no automatic activation. |

**Reusable, not magically implemented:** current proposal JSONB/private evidence,
authorization/admission, S5 registry/snapshots, artifact capture, parent locks and
receipt patterns. API/schema review publishers and history branches are explicitly
typed to their domains; README needs its own narrow integration after agreement.
Existing readmes and provenance storage appear sufficient for the current two-field
payload and lineage; no migration is inherently indicated by R0. Extra ownership/
historical-render evidence may use existing JSONB only after an explicit design;
do not declare every future model migration-free without inspection/testing.

## 11. Required later verification — not executed here

- Capture prompts proving exactly approved inputs, especially summary inclusion if
  approved; absent repository evidence, unsupported commands and prose contradictions
  receive the agreed handling. Generated shape is not semantic or operational proof.
- Renderer fixtures: complete original Markdown, feature/stack/graph/roadmap ordering,
  null/empty commands, fences/Unicode/links/tables, empty optional artifacts, stale/
  missing/unverified support and explicit omission notes. Do not certify a fresh
  schema's DDL exportability solely from a README availability flag.
- Same-revision optional regeneration before/during/after rendering, outside-session
  changes, view remount/foreground refresh, missing/inconsistent headers, equal
  primary identity but changed support/render fingerprint, and copy/download delivery.
- Existing reader/inspection/auth/Origin/quota/uncertain-result and S4K/DB/ADR/README/
  env/deployment regressions. Confirm inspection never renders saved prose with live
  facts and no hidden AI invocation occurs on read/export or canonical Apply.
- If C: unknown legacy extensions, complete before/after ordered steps and unsupported
  operations; canonical JSON unchanged; source/head/tampered proposal conflicts;
  pending older-slot generation versus reviewed R+1, Apply/Reject races, rollback,
  original receipt replay and server enforcement against destructive legacy POST.
- History tests distinguish stored prose/source evidence from exact assembled exports;
  no generated past reasoning, implicit restoration or invented source timestamps.
- Native tests prove real connection snapshots, keys/FKs, microsecond/JSONB evidence,
  locks/CAS/usage atomicity and role access. Browser/E2E tests prove actual responsive
  reader, safe Markdown, focus, cookie access, editing/review if chosen and export
  consistency. Source inspection/mocks do not substitute for these.

No tests, builds, services, database connections, providers, migrations or browser
checks were run for R0. Existing test source/report pass counts are historical
coverage evidence only, not newly executed results.

## 12. Git preservation and stop point

Read-only baselines captured in operator Temp cover **262 existing backend files**
and **284 existing frontend files**. Both current worktrees include uncommitted
application/fixture/report changes; none were reset, staged or overwritten.
Frontend Git inspection uses a command-scoped safe.directory setting for the known
workspace, without persistent config changes. Preservation evidence:
`mappr-readme-r0-preservation-baseline.json` and matching result JSON in Temp.

Only `BACKEND_README_DEPENDENCY_AND_EDITING_SCOPE_AUDIT.md` is added by R0.
Final SHA-256 checks passed against the **original pre-R0 baseline**, recovered
from Temp, both before interruption and again during recovery:

| Repository | Exact preservation result |
| --- | --- |
| Backend | All **262 pre-existing nonignored files byte-identical**; this audit is the sole added path; zero missing/unexpected paths. Branch main, HEAD `0866be45f221cd5579e1f252f582884538a9a850`, empty index unchanged. |
| Frontend | All **284 pre-existing nonignored files byte-identical**; zero added/modified/missing paths. Branch main, HEAD `b6cf06ddc5936566c4bd98fc507d8771d01fd98e`, empty index unchanged. |

`git diff --check` passed, exit 0; existing LF/CRLF notices are warnings. Explicit
whitespace checks cover this untracked report separately. No application source,
test, fixture, configuration, migration, dependency or release flag changed.
The README redesign brief, D0–D3C work, schemas/API, remaining views, contracts and
transferred fixtures remain intact. Ignored/private configuration was not read or
modified; the hash inventory is explicitly for nonignored project files.

**Interruption recovery:** the substantive 451-line report, source investigation
and initial successful preservation result already existed. The last successful
tool output confirmed the original 262/284-file comparisons and diff/whitespace
checks; the final user-facing handoff and explicit saved result wording remained.
Recovery read the report completely, confirmed all 18 requested coverage topics,
and rechecked only the key prompt/assembly/client-fingerprint statements. No
missing architectural analysis or reason to change the recommendation was found.
Only the label clarification and this preservation/recovery section were completed;
the hybrid model remains an unapproved recommendation, with its regeneration,
stale-customization and history decisions preserved.

The original baseline and original result were retained, not replaced by a new
baseline claiming retrospective evidence. The repeated comparison is saved as
`mappr-readme-r0-recovery-preservation-result.json` in Temp; the report's pre-edit
recovery hash is also retained there. No tests/builds or implementation started
during recovery. No frontend file was written, and no commit, push, activation,
deployment, native/service/provider or browser operation occurred.

**Verdict: AUDIT COMPLETE.** Recommendation C is a product proposal, not approved
README editing or completion. Next step: independent product review choosing B
or the precise narrow C boundary and regeneration policy, before any implementation
contract or code. Do not start ADR D4, mount schema P3, modify remaining views or
begin native/browser verification automatically. Deployment and activation remain
prohibited until all required view/verification gates and explicit release approval.
