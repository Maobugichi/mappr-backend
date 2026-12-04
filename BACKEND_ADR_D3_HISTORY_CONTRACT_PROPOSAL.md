# ADR D3A — generation-history contract proposal

2026-11-27. **D3A-FINAL: READY TO FREEZE. FINAL PROPOSAL; NOT YET FROZEN OR IMPLEMENTED.**

Section 11 records the frontend reconciliation and is the final proposed version-1
contract. Sections 1–10 preserve the original D3A investigation/proposal context;
Section 11 controls any ambiguity, particularly timestamp wording. This document
does not authorize D3B/D3C implementation or claim real history HTTP captures.

Recommend two owner-only JSON GET routes over retained S5 snapshots: a paginated
generation list and a generation detail. Preserve existing current ADR reads,
explicit generation, selective-input publication and guarded Markdown exports.
No new migration is indicated by inspected source. This is generated-document
history, never decision acceptance, rejection or supersession history.

## 1. Evidence, scope and unavailable material

Read the complete ADR audit, D1 and D2 reports, relevant S5 provenance/frontend
handoffs, and current source below. Historical proposals in the original audit
are superseded only by approved D0–D2: Option B, canonical Architecture/Tech Stack
inputs, D1 truthful generation and D2 selective-input publication. None are
reopened here. Native implementation behavior is not independently certified.

`MAPPR_CROSS_ACCOUNT_HANDOFF_2026-11-23.md` remains missing from this checkout;
no contents are inferred. No applicable repository AGENTS.md was found; prior
ancestor checks are recorded in D1/D2. Parent-directory enumeration was denied
by filesystem permissions. No frontend repository path/source was available in
this workspace; frontend component, cache and history-pattern compatibility is
unverified. Backend handoffs describe integration requirements, not proof of
frontend implementation. No frontend files were edited or accessed privately.

| Confirmed source | Relevant evidence |
| --- | --- |
| `src/db/migrations/009_adrs.sql` | One current set per `(map_id,tech_arch_hash)`, ADR array and row timestamps. Row UUID is not a decision ID. |
| `src/db/migrations/015_artifact_provenance.sql:5–26` | Retained generation UUID, map/type, origin, source revision FK, input/payload fingerprints, generator/policy versions, complete JSONB snapshot, parent pointer and recording time. Existing map/type/publication index supports pagination. Inspected only. |
| `src/services/artifacts/provenance.ts` | `saveGeneration`, `archiveUnverified`, `storedArtifacts`, `freshness`, `resolveArtifact`, `artifactReadTransaction`, `withArtifactSnapshot`. Exact DB snapshot preservation and current selection; no arbitrary-generation HTTP reader. |
| `src/routes/adr.ts` | Existing JSON/Markdown/generation routes. POST replaces same-hash projection while S5 retains snapshots; different-hash projections remain. No history routes. |
| `src/schema/adr.ts` | `AdrSchema` legacy declared fields versus stricter `createAdrGenerationSchema` for new output only. Historical data must not be retroactively validated against current canonical subjects/D1 rules. |
| `src/services/adrRender.ts` | `renderAdrs` generated-document labels, source-context distinction and unverified legacy alternatives. Historical rendering must not pass today's canonical context as if it were historical evidence. |
| `src/middleware/anonSession.ts` | Established signed anonymous session flag; a newly issued cookie is not established authentication for that request. |
| `src/middleware/mapEditAuthorization.ts` | Ordinary GET/HEAD bypass mutation ownership checks. History needs its own explicit owner guard. |
| `src/routes/maps.ts` | Owner-only `/edit-eligibility` uses 401 session-required, concealed 404 non-owner, no-store/Vary Cookie. Pattern to reuse, not a grant for all shared readers. |
| `src/middleware/artifactReads.ts` | `artifactRouteError`, S5 current/stale/inspection semantics, no-store/Vary Cookie, current-only Markdown and render identity. `generations` suffix is not an existing export route. |
| `src/routes/iterate.ts:171–193`, `src/routes/diff.ts` | Canonical version list and canonical/API/schema edit-event diff. ADR generation does not create these events/revisions; do not extend them for D3. |
| `src/app.ts`, `src/middleware/mutationOrigin.ts` | Existing credentialed CORS/session pipeline. GET/HEAD are read-only and not Origin-gated mutations. Existing exposed revision/generation headers can be reused. |
| `src/services/artifacts/registry.ts` | ADR inputs remain `techArch`; generator `adrs:derived-d1-v1`, renderer `adrs-render:v2`. Shared Environment Variables/Deployment hashing unchanged. |
| `src/services/schemaJson.ts`, `src/services/revisionState.ts` | Exact numeric transport currently scoped to DB schemas; ADR declared content is strings/arrays and revisions are bounded integers, at most 2,147,483,647. Do not assume a global lossless ADR reader exists. |

**Existing limitation:** retained generations are not a complete reconstruction of
all past ADRs. Content overwritten before preservation cannot be recovered by
inference. A saved legacy projection without a generation pointer is not yet a
generation. Reads must never archive it, invent a UUID/source, or call AI to fill
history. Existing owner inspection remains available for such current-table data.

## 2. Proposed endpoint contract

All definitions from here are **PROPOSED**, requiring approval before code.

```text
GET /maps/:id/adrs/generations?limit=20&cursor=<opaque continuation>
GET /maps/:id/adrs/generations/:generationId
```

No body, Idempotency-Key, instruction, approval or quota token. HEAD follows the
same authorization/status/header rules without a body. OPTIONS remains normal
CORS handling. No historical Markdown/download, restore, PATCH, POST, DELETE,
generation-by-history or decision-status endpoint is proposed.

Path IDs use existing case-insensitive UUID syntax and normalized lowercase
identity. History is selected only with fixed `artifact_type='adrs'`, map ID and,
for detail, generation UUID. No client-controlled table/type/storage-key filter.
List accepts only `limit` and `cursor`; detail accepts no query parameters.
Repeated/array/object/unknown parameters are 400 after authorization. Existing
current routes and their query handling remain unchanged.

### List response — HTTP 200

This is a complete **synthetic proposed example**, not a captured HTTP fixture.

```json
{
  "contractVersion": 1,
  "mapId": "11111111-1111-4111-8111-111111111111",
  "artifactType": "adrs",
  "currentRevision": 8,
  "selectedGenerationId": "22222222-2222-4222-8222-222222222222",
  "readMode": "history",
  "inspectionOnly": true,
  "generations": [
    {
      "generationId": "22222222-2222-4222-8222-222222222222",
      "recordKind": "generated",
      "sourceRevision": 6,
      "sourceFingerprint": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "generatorVersion": "adrs:derived-d1-v1",
      "publishedAt": "2026-11-27T10:00:00.123456Z",
      "recordedAt": "2026-11-27T10:00:00.123456Z",
      "isSelected": true,
      "freshness": { "status": "fresh", "reason": "inputs_unchanged" }
    }
  ],
  "pagination": { "limit": 20, "nextCursor": null }
}
```

No ADR prose or raw archive payload in list items. Empty retained history returns
200 with `generations:[]` and `nextCursor:null`, including a map with an existing
unarchived legacy projection. Missing/non-owned map returns 404, not an empty list.
`selectedGenerationId` may be null; it may identify a generation on another page.

### Detail response — HTTP 200

Another complete **synthetic proposed example**, not an implemented response:

```json
{
  "contractVersion": 1,
  "mapId": "11111111-1111-4111-8111-111111111111",
  "artifactType": "adrs",
  "currentRevision": 8,
  "selectedGenerationId": "22222222-2222-4222-8222-222222222222",
  "readMode": "history",
  "inspectionOnly": true,
  "generation": {
    "generationId": "33333333-3333-4333-8333-333333333333",
    "recordKind": "generated",
    "sourceRevision": 3,
    "sourceFingerprint": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "generatorVersion": "adrs:derived-d1-v1",
    "publishedAt": "2026-11-26T09:00:00.000001Z",
    "recordedAt": "2026-11-26T09:00:00.000001Z",
    "isSelected": false,
    "freshness": { "status": "stale", "reason": "source_changed" },
    "document": {
      "mapId": "11111111-1111-4111-8111-111111111111",
      "techArchHash": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
      "adrs": [
        {
          "subjectType": "tech_stack",
          "subjectId": "Database",
          "title": "MongoDB explanation",
          "context": "The source records flexible document storage.",
          "decision": "MongoDB",
          "alternatives": [],
          "consequences": ["Potential: Query patterns may affect indexing requirements."]
        }
      ],
      "createdAt": "2026-11-26T08:55:00.000000Z",
      "updatedAt": "2026-11-26T08:59:59.999999Z"
    }
  }
}
```

`generation` contains all list-item fields plus `document`. `document` projects
the existing declared `AdrSetRecord` fields from this generation's saved snapshot,
never from today's projection. Original array order, all declared item/alternative
fields, strings, whitespace, newlines, Unicode and empty arrays are retained.
No sorting, re-grounding, filtering of unknown *subjects*, rewriting reasoning or
D1 normalization occurs. Valid historical subject enum/IDs may no longer exist
in the current project; that is not grounds to drop a stored record.

### Field semantics

| Field | Exact proposed meaning |
| --- | --- |
| `contractVersion` | Literal 1 for the new history protocol only. No change to existing GET/POST contracts. |
| `artifactType` | Literal `adrs`. |
| `currentRevision` | Coherent canonical revision observed by this request, not the generation's version. |
| `selectedGenerationId` | Pointer on the row selected by the existing tracked resolver in the same snapshot, even if that selected row is stale. Null if no row/pointer. Not newest UUID or guaranteed fresh output. |
| `generationId` | Existing retained S5 UUID. Never a row ID, array index, hash or invented legacy identity. |
| `recordKind` | `generated` for existing ADR `origin='generated'`; `legacy_archive` for `origin='legacy'`. Other origins are not written by existing ADR paths; treat unsupported/contradictory ADR records as internal-data failure, not as approval evidence. |
| `sourceRevision` | Original positive retained source revision, or null for legacy unknown source. Never reassigned to current revision, archive time or reversion revision. |
| `sourceFingerprint` | Original retained selected-input fingerprint, or null for unknown source; opaque evidence already exposed by tracked reads, never a decision identity. |
| `generatorVersion` | Original recorded version or null. Older markers remain readable; do not run new D1 generation checks on them. |
| `recordedAt` | Exact S5 `published_at` recording timestamp. For generated origin it records publication; for legacy archive it records preservation time. |
| `publishedAt` | Equals `recordedAt` for generated origin; **null for legacy archive**, because original generation/publication time is unknown. Do not label the archive date as original generation date. |
| `isSelected` | Generation UUID equals `selectedGenerationId`; not a freshness or approval flag. |
| `freshness` | Current compatibility of this retained snapshot, recomputed using existing S5 `freshness` semantics, original source metadata and verified payload. `fresh/inputs_unchanged` or `stale/provenance_unknown`, `generator_changed`, `source_changed`. Corrupt snapshots fail safely rather than being certified. Not a historical status at original publication. |
| `readMode`, `inspectionOnly` | Always `history`, true in these endpoints, even for a selected/fresh generation. History data grants no export/cache authority. Do not overload existing `isCurrent`. |
| `document.createdAt/updatedAt` | Original projection timestamps inside the saved snapshot; createdAt can be shared by multiple same-slot generations. Neither establishes a decision date. |

**D3A wording corrected by Section 11.2:** only history metadata and cursor dates
use canonical six-fractional-digit UTC text. Saved document timestamp strings
are copied verbatim from the retained snapshot; they are not reformatted or
padded. Existing current ADR serializers remain unchanged.

## 3. Owner-only privacy and read boundary

**Mandatory proposed order:** set no-store/Vary Cookie; require an established
session; validate path UUIDs; in a bounded read-only snapshot verify the map is
owned by that actor, then verify canonical/history readiness, validate query /
cursor and perform map/type-scoped generation lookup. Ownership must be checked
before returning canonical readiness, pagination details, counts or archive data.
Do not rely on mutation-only `mapEditAuthorization`, share URLs, UUID secrecy or
the frontend's owner controls. The existing anonymous signed cookie is the
authentication mechanism; no new account/token scheme is proposed.

Use parameterized fixed SQL within `artifactReadTransaction` (REPEATABLE READ,
READ ONLY), reusing the current resolver/freshness policy. Owner, current revision,
selected generation and page/detail metadata must describe one request snapshot.
Do not take publication locks or hold a read transaction across another request.
An ownership transfer after the snapshot follows existing request-snapshot
semantics; every later request must independently authorize the then-current owner.

Both map and generation predicates are mandatory, plus fixed ADR kind. Knowing a
generation from another map or another artifact kind returns the same 404 as a
missing generation. No global generation lookup followed by revealing its map.
Opaque cursors confer no access; every continuation repeats authorization.

Allowlisted projection only:

- Metadata above; no raw table names, storage row UUID, SQL, payload fingerprint,
  dependency-policy internals, parent lineage, prompts, provider details, attempt
  records, proposal evidence, owner ID or other artifacts.
- `document`: only `mapId,techArchHash,adrs,createdAt,updatedAt`.
- Each ADR: only existing `subjectType,subjectId,title,context,decision,
  alternatives,consequences`; each alternative only `option,reasonRejected`.
  Unknown archived top-level or nested properties are **not** part of this initial
  public history projection. They remain untouched in storage. This explicit
  privacy choice requires approval; it is not a claim to return an entire raw
  archive or every unknown legacy extension. No unapproved metadata is exposed.

Validate the saved payload fingerprint against exact DB `payload::text`, saved
map/type/source identity, supported origin, snapshot map/hash and declared legacy
content structure before projecting it. Do not use Zod output that silently
repairs/coerces data. Preserve all declared values after validation. Malformed
types, contradictory source bindings or fingerprint failures must not become
apparently valid history. Initial proposal: fail the affected page/detail with
sanitized 500; no silent record omission or mutation. An empty ADR array is valid.

No new CORS or Origin exemption. Existing credentialed configured-origin CORS
and session cookie behavior apply. Browser clients use credentials; GET is not
an Origin-gated mutation under the existing policy. No quota admission, usage
write, archive-on-read, automatic regeneration or source backfill is permitted.
Existing global session middleware may issue its usual cookie on an unauthenticated
request, but history still returns 401 for that request; no project state changes.

## 4. Pagination and deterministic ordering

**Proposal:** default limit 20, permitted integer 1–50; exact string pattern
`^(?:[1-9]|[1-4][0-9]|50)$`, without whitespace or leading zeros. This is a
bounded history page size, not a new ADR/schema generation limit.
No total-count query. Fetch limit+1 to determine continuation. `nextCursor` is
null exactly when no further matching retained row exists in that page snapshot.

Order by S5 recording tuple `(published_at DESC, id DESC)`, scoped to map/type,
using the existing index. SQL field `published_at` supplies public `recordedAt`;
legacy rows therefore sort by archive time, not invented original publication.
UUID is solely a deterministic timestamp tie-break, never a chronological UUID
comparison or decision order. Do not order by source revision, input hash,
projection updatedAt or frontend Date conversions.

Cursor v1: opaque base64url UTF-8 JSON `{v:1,mapId,at,generationId}`, where `at`
is the full-precision recording timestamp of the last returned item. It is not
a credential or encrypted secret; contains no owner/content/inputs. Strictly
decode the version, fixed keys, UUIDs and UTC timestamp, bind mapId to the request,
and verify the boundary generation/timestamp belongs to that authorized map/ADR
kind before using a parameterized tuple `< (at::timestamptz,id::uuid)` predicate.
Reject malformed/mismatched/unavailable boundary cursors with 400 invalid_request.
No HMAC/key rotation framework is needed for a non-authorizing continuation.
The server emits it; frontend passes it verbatim without constructing or sorting it.

Each page is a coherent snapshot; **the multi-request list is not a frozen
database snapshot**. New publications/legacy archival can appear above an earlier
page or, on unusual clock behavior, elsewhere in the order. A refresh starts at
the newest page. Retention/deletion between pages may require restarting. Do not
promise a permanent pagination snapshot, commit sequence or complete causal order
from wall-clock timestamps. Deduplicate by generation UUID in the frontend;
do not infer that a refreshed selection was current on an earlier page.

## 5. Legacy, missing records and HTTP behavior

| Situation | Proposed status/body or behavior |
| --- | --- |
| Missing/invalid established session | 401 `{"error":"session_required"}`. |
| Unknown/non-owned map, malformed path UUID | 404 `{"error":"not_found"}`; uniform owner concealment. |
| Generation absent, other map/kind, deleted/unretained | Same 404 not_found; no origin/map details or 410 enumeration distinction. A retained archive is readable, not absent merely because its projection was replaced. |
| Bad query/cursor after owner authorization | 400 `{"error":"invalid_request"}`; no echo of submitted cursor or internal parser diagnostics. |
| Canonical revision/history not ready | 503 `{"error":"revision_not_ready"}` using existing safe mapping. |
| Provenance schema unavailable / established SQL timeout/lock readiness failures | 503 `{"error":"artifact_safety_not_ready"}`. No unsafe fallback to current rows as invented history. |
| Malformed archive / contradictory evidence / unexpected error | 500 `{"error":"internal_error"}`; sanitized logging without private content. |
| Valid stale or source-unknown retained history | 200 with truthful metadata and original declared content; **not 409 artifact_stale**. Inspection is the purpose. Existing current/export 409 behavior unchanged. |
| No retained generations, owned ready map | 200 empty list. Current unarchived legacy data stays available only through existing routes. |

Legacy archive item uses `recordKind:"legacy_archive"`, null sourceRevision,
sourceFingerprint, generatorVersion and publishedAt, actual recordedAt, and
`freshness:{status:"stale",reason:"provenance_unknown"}`. Its saved row dates
are retained but are not proof of original generation. Old verified generator
markers instead retain known source/date/version and can be stale/generator_changed.
Neither is relabeled D1-compliant or accepted.

All responses, including errors: `Cache-Control:no-store`, `Vary:Cookie` with
existing CORS variation preserved; JSON content type on JSON bodies. Successful
list/detail also send existing `X-Mappr-Current-Revision`. Detail sends
`X-Mappr-Artifact-Generation` for the requested generation; list omits that header
because it contains multiple generations. No history render fingerprint, file
attachment, quota or Retry-After header is introduced. HEAD has no response body.
Errors never contain partial ADR data. Keep the plain artifact error envelope;
do not import the shared change-proposal error/retry contract.

## 6. Truthful history, source reversion and exact JSON

The frontend labels every record **AI-generated architectural explanation**.
It may label a selection “Historical generation” or “Selected current saved set”;
neither means accepted, approved, rejected, finalized or superseded. Render legacy
alternative text under D1's unverified-history warning, not a new assertion that
someone considered or rejected it. Never add a decision lifecycle from UUIDs,
subject keys, source hashes, row dates or generation parent pointers.

A→B→A example: A generation g1 at source R2, B generation g2 at R3, then inputs
return to A at R4. Existing S5 can select g1 fresh at R4; g2 is a later-published
but currently stale document. History remains ordered by recording time, g2
before g1, while selectedGenerationId points to g1. If g3 regenerates A later,
g1 can remain fresh for equal inputs but isSelected is false. Pending old A work
may publish after reversion if its slot remains unchanged; sourceRevision stays
its original R. Publication time is not a decision date or canonical commit date.

Historical screen must not show today's source facts/rationale beside old prose
as if they were captured together. This first contract returns no historical
canonical source payload. Display stored context/description as generated text;
show source revision only when known. An optional future source-evidence panel
would require a separate exact, authorized projection from that source revision.
Do not pass today's canonical data into `renderAdrs` for a historical document.

**JSON fidelity scope:** detail preserves exact declared ADR string values and
array order from retained JSONB, not original JSON whitespace/key order or lexical
number formatting from before PostgreSQL storage. Defined ADR/alternative content
has no numeric fields. Revisions are bounded safe integers; dates and hashes are
strings. Unknown numeric extensions are excluded by the explicit public allowlist,
not rounded and represented as preserved output. The full original archive remains
unchanged; this is inspection, not raw backup/restore.

Current ADR readers use decoded `row.record`, unlike the DB-schema exact-number
path. D3A does not certify lossless numeric extensions across current ADR GET/POST
or globally change serializers. If full unknown ADR JSON extensions are later
required publicly, approve that scope and add exact source-text validation/raw
numeric transport tests before claiming fidelity. Do not reuse Number equality
or JSON.stringify of rounded values as evidence. DB-schema numeric guarantees
and fixtures remain unchanged.

## 7. Smallest frontend integration and compatibility

**Proposed, not inspected/implemented in the separate frontend repository:**

1. Preserve the ADR layout, current tracked fetch, explicit Generate/Regenerate
   and fresh/stale/legacy inspection. Correct any remaining UI hardcoded Accepted
   labels and preserve D1 warnings. No Describe a Change/composer or approval UI.
2. Offer owner-only “Generation history” using existing eligibility/session UX;
   server authorization remains authoritative. Share viewers retain current public
   access but receive no history entries or private history persistence.
3. Load list lazily; selecting an item loads detail. Show source R or “Source
   unknown”, publication date or “Original publication unknown”, and separately
   legacy archive time. Show freshness as current input compatibility, not approval.
4. Use a visibly separate historical panel/state and a “Return to current” action.
   Refetch tracked current on return; list/detail responses never replace current
   ADR cache, map revision, readiness/completeness or assembled README cache.
5. Key history selections by map/session scope/generation UUID/read mode. Keep
   document content immutable in client state; revalidate dynamic selection and
   freshness on a later request. Cancel/epoch requests on map/session/selection
   changes. Do not install late responses from another selection or an older
   observed currentRevision; apply existing S5 high-water/request ordering rules.
6. In history mode disable current download/print/copy-as-current actions. No
   historical Markdown renderer/export route is approved here. Return to current,
   refetch tracked state, then use the existing guarded Markdown route on explicit
   download. A fresh historical snapshot still cannot grant an export bypass.
7. Preserve strings as data; use safe React/text rendering or existing sanitized
   Markdown conventions, no raw HTML execution. Legacy multiline status claims
   remain visibly quoted/unverified stored content, never trusted UI badges.
8. History GET errors do not trigger generation, credits, repairs or fallback to
   unchecked cache/export. A missing generation offers refresh-list/return-current.
   Missing session/ownership clears private history state. Regeneration succeeds
   only on explicit existing action; afterward refetch tracked current and refresh
   the history list. A lost POST acknowledgment still calls for tracked refetch,
   not an automatic billable retry; D2 behavior is unchanged.

Existing `/adrs`, tracked/owner inspection, `/adrs/markdown`, and POST response
shapes stay unchanged. Existing `/versions` and `/diff` remain canonical/API/schema
edit history, not ADR generation history. README uses only fresh current ADR
availability and existing generation/render fingerprints; browsing history must
not affect README assembly. Environment Variables/Deployment shared hashes,
dependencies and generation behavior are untouched. No D1 version bump is needed
solely for new read-only endpoints; no new source policy/CAS is proposed.

## 8. Persistence, bounded implementation stages and required tests

**No new migration recommended.** Existing S5 snapshots, source FKs, map/type/date
index and backend access suffice for these projections. Do not create acceptance,
supersession, history-session or cursor tables, backfill archives, modify RLS or
re-run migrations. Actual native schema/role and query behavior remain verification
requirements, not claims established from migration files. Very large histories
may justify separately reviewed query tuning after measurement, not assumed now.

| Future stage — authorization required | Bounded result |
| --- | --- |
| D3A review/acknowledgment | Agree endpoints, DTO/privacy allowlist, timestamp meanings, selection/freshness separation, pagination/errors and no historical export. Frontend confirms actual reader/cache compatibility. |
| D3B backend offline implementation | Dedicated ADR history reader/projection/cursor validation and two scoped GET handlers with owner checks, existing read transactions and safe errors. No generation/source/publication changes. Mocked protocol fixtures and regressions. |
| D3C frontend offline integration | Read-only history list/detail/return-current, truthful labels, request/cache separation and export restrictions. Preserve existing layout and explicit generation; no ADR editing. |
| D4, separately authorized | Isolated native PostgreSQL retention/query/timestamp/snapshot/auth verification and coordinated frontend/browser validation. No automatic deployment/activation. |

Future offline acceptance tests:

- Owner/session guard for GET and HEAD, newly issued/invalid cookies, nonexistent
  maps, cross-owner/map/kind UUID probing, malformed IDs and cursor tampering;
  no private counts, errors, payloads or current-state readiness leaks before auth.
- Generated, old-version, legacy-archive, unarchived legacy and valid empty sets;
  original dates/source UUIDs/revisions and all declared string/array values.
  Unknown nested metadata excluded explicitly; no side effects or fabricated IDs.
- Same-hash replacements retain distinct generations and original snapshots;
  current pointer can reference an older fresh A after A→B→A; multiple fresh but
  unselected archives are not mistaken for current cache or decision chronology.
- Pagination limits, strict cursor format/map/boundary validation, equal timestamps,
  microseconds within one JS millisecond, tuple tie-break, empty/final pages,
  concurrent additions/deletions and no claim of a cross-request frozen snapshot.
- Existing S5 freshness policy applied to snapshot evidence; changed source/version,
  malformed/mismatched maps/types/source/payload fingerprints fail safely. Do not
  run current generation coverage/subject/rationale checks on valid old documents.
- Full HTTP shape/header fixtures; error no-store/privacy, plain safe errors,
  no SQL/prompt/provenance leaks; read-only transaction and zero writes, admission,
  usage, provider calls, artifact publication, map revisions or generation creation.
- Preservation of declared prose including Unicode, escapes, newlines, alternative
  ordering and legacy empty strings. Numeric revisions remain exact; synthetic
  large numeric unknown extensions must never be silently exposed as rounded
  preserved values. Existing DB-schema raw numeric/fixture tests remain passing.
- D1 generation/render labels/legacy warnings, D2 source/same-slot/lost-ack behavior,
  public/current and owner-stale access, current-only exports and README assembled
  output; Environment Variables/Deployment, S4K and DB Schema regressions unchanged.
- Frontend mocked interaction tests: non-owner hiding, selection cancellation,
  map/session changes, no cache promotion, return-current refetch, no automatic
  regeneration, and historical content never passed as current export authority.

Native tests must independently establish SQL timestamp round-trip precision,
keyset order/index query behavior, actual constraints/payload evidence, coherent
REPEATABLE READ selection and owner/current snapshot behavior during regeneration.
Mocks cannot prove native isolation/locking or crash durability. Browser checks
must verify credentialed access, safe rendering, real cache/race behavior, D1
labels and download restrictions. None were executed in D3A.

## 9. Explicit decisions requiring approval

1. Approve the two new owner-only routes and version-1 envelopes/headers/errors;
   keep existing shared current contracts unchanged.
2. Approve the exact public content allowlist: all declared ADR content, no raw
   archive or unknown nested metadata. Full unknown-extension transport would
   require a separately reviewed privacy and exact-JSON contract.
3. Approve generated publication time versus legacy recorded/archive time, nullable
   unknown source/date/version, isSelected separate from freshness, and inspection
   mode even for a selected/fresh generation. No acceptance/supersession implications.
4. Approve 20/default, 50/max keyset pages, strict opaque continuation and explicitly
   non-frozen multi-request history. UUID tie-break is not decision chronology.
5. Approve no historical export/restore/source-facts panel in the initial slice;
   retain current-only export and isolated frontend history caches.
6. Approve D3B/D3C bounded implementation only after contract review, with D4/native/
   browser authorization and all existing release restrictions still outstanding.

These are new D3 interface/projection decisions. They do not reopen D0–D2 or
change the universal editing roadmap. No implementation approval is inferred
from this proposal's existence or verdict.

## 10. Preservation and review result

Baseline captured before D3A changes: 256 existing nonignored backend files, branch
main, HEAD `0866be45f221cd5579e1f252f582884538a9a850`, empty index. Final verification
passed: **all 256 pre-existing files byte-identical**, zero missing or unexpected
paths, this proposal the sole addition, and unchanged branch/HEAD/index.
`git diff --check` passed (exit 0; existing LF/CRLF notices only); this untracked
document's explicit whitespace check also passed. Evidence retained in operator Temp as
`mappr-adr-d3a-preservation-baseline.json` and `mappr-adr-d3a-preservation-result.json`.
The only authorized project addition is this proposal. Frontend files were not
written; no frontend byte-for-byte baseline is claimed for an unavailable tree.

No application/test/schema/fixture/configuration, generation prompt/dependency,
release gate or migration changed. No tests/builds, database/native engines, live
provider, application service, browser, commit/push, activation or deployment run.
Prior D2 test counts are historical evidence, not newly run D3A verification.
Database Schema P3 mounting restrictions remain; this task does not resolve native,
browser, all-view completion or explicit release-authorization requirements.

**Initial D3A verdict: CONTRACT READY FOR REVIEW.** Missing master handoff and uninspected
frontend source remain explicit compatibility limitations. Stop for independent
contract review; do not implement D3B/D3C/D4 automatically.

## 11. D3A-FINAL — frontend reconciliation and timestamp clarification

### 11.1 Compatibility outcome and final proposal authority

Read completely the supplied frontend audit:
`C:\Users\HomePC\mappr-client\frontend\FRONTEND_ADR_D3_CONTRACT_COMPATIBILITY_AUDIT.md`
(2026-11-27, **COMPATIBLE WITH CHANGES**), this proposal, D1/D2 handoffs and the
original ADR audit. Frontend evidence is now accessible; the earlier unavailability
statements above describe the initial D3A session, not the final review. The master
cross-account handoff remains absent and has not been fabricated.

**Backend accepts the frontend's targeted timestamp amendment and compatible
architecture.** Retain both owner-only GET routes, version 1, existing S5 storage,
strict content allowlists, selection/freshness distinction, legacy handling,
20/default–50/maximum pagination, history-only inspection and separate frontend
state. No new public fields, migrations, dependencies or lifecycle are needed.
Sections 2–8 remain the architectural proposal; the precise rules below resolve
their timestamp ambiguity and make their validation explicit. Section 9's initial
architecture questions are acknowledged by the frontend audit, not reopened.

This is ready for contract approval/freeze. It is not a declaration that D3B/C
exists, that all future fixtures are available or that native/browser verification
has occurred. D0–D2, current ADR routes, provenance, shared hashes and version
markers are unchanged.

### 11.2 Timestamp resolution grounded in actual storage/serialization

**Confirmed source paths:**

1. `src/db/migrations/009_adrs.sql` declares `created_at/updated_at` as SQL
   timestamptz. `015_artifact_provenance.sql:18` declares generation `published_at`
   as timestamptz with clock_timestamp default.
2. `saveGeneration`, `src/services/artifacts/provenance.ts:105–115`, persists
   `to_jsonb(a)-'generation_id'` directly into generation `payload`. Historical
   document dates are consequently already JSON **string values** under
   `payload.created_at` and `payload.updated_at`, not JS Date objects or the
   public POST's serialized response. `archiveUnverified` uses this same path.
3. Existing `toRecord`, `src/routes/adr.ts:14–28`, and `serializeArtifact`,
   `src/services/artifacts/registry.ts:37–42`, emit milliseconds using
   Date.toISOString. Installed pg-types registers timestamptz through postgres-date,
   which constructs a JS Date using milliseconds. These current-response paths
   must not be reused to certify original sub-millisecond history evidence.
4. Existing offline artifact mocks seed snapshot date strings via toISOString;
   they demonstrate a millisecond representation, not native PostgreSQL output.
   Exact native snapshot spelling/timezone remains to be captured under later
   authorization. No current mock or source inspection is a native HTTP capture.

**A — metadata/cursor dates:** `recordedAt`, generated nonnull `publishedAt`, and
cursor `at` must be finite UTC timestamps formatted exactly
`YYYY-MM-DDTHH:mm:ss.ffffffZ`. Use the authoritative typed generation
`published_at` column, formatted to text in the query before the default pg Date
decoder. Proposed query expression, **not executed or implemented**:

```sql
to_char(g.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
```

Output validation requires exactly four year digits (0001–9999), real Gregorian
month/day including leap years, hours 00–23, minutes/seconds 00–59 and exactly six
fractional digits followed by Z. BC, infinity, invalid calendar dates and values
outside this representable protocol range fail safely; never normalize them.
The future native test must verify that the expression and bound cursor casts
round-trip PostgreSQL microseconds exactly, independent of connection timezone.
No database timezone configuration change is proposed.

Generated `publishedAt` equals `recordedAt` **as an exact string**. Legacy
`publishedAt` remains null. Formatting a known SQL value with zero microsecond
digits is representation of that stored value, not evidence of clock resolution.
Padding a previously rounded JS Date cannot recover the SQL value and is forbidden.
Three-fractional-digit metadata is invalid v1 output; the client must not pad it.

**B — saved document dates:** the authoritative mapping is exclusively:

```text
document.createdAt = saved generation payload.created_at string, unchanged
document.updatedAt = saved generation payload.updated_at string, unchanged
```

This renames keys, **not values**. Do not call Date/toISOString/to_char on those
strings, cast them through timestamptz, pad fractions, convert offsets to UTC,
trim them, or replace them with current projection dates. Do not select an
unknown extra `payload.createdAt` in preference to the actual S5 snake-case field.
Missing/nonstring/invalid saved dates are malformed evidence (500), with no
fallback to today's SQL row or invented precision.

Document date validation accepts a complete four-digit AD Gregorian datetime:
date `YYYY-MM-DD`, separator T or one ASCII space, time `HH:mm:ss`, optional
fraction `.` followed by one or more digits, and a required zone. Zone forms:
Z, ±HH, ±HHmm, ±HH:mm, ±HHmmss or ±HH:mm:ss. Hours are 00–23, minutes and seconds
00–59; calendar/year/time rules are as above. Preserve whichever valid spelling,
offset and fractional length is actually stored. These are validation forms for
retained strings, not a claim that the native writer emits every form. No new
fractional-length ceiling is imposed on already declared strings. Date.parse
alone is not a calendar/precision validator and a round trip must not rewrite them.

The current S5 history source has **no typed SQL historical document-date branch**:
the SQL dates were serialized into JSONB at archival/publication time. Thus no
new conversion from typed SQL document dates is needed or permitted. The only
new typed-SQL-to-public-date mapping is generation metadata described in A.
An implementation unable to retain snapshot strings must fail rather than
substitute a different representation. This removes the lexical-preservation
versus reformatting conflict without changing any public field.

### 11.3 Exact final version-1 success DTOs

These are **proposed structural definitions**, not application types already added.
All listed keys are required; nullability is explicit; no additional public keys
are allowed at any defined object boundary. JSON numbers remain numbers.

```text
List = {
  contractVersion: 1, mapId: UUID, artifactType: "adrs",
  currentRevision: Revision, selectedGenerationId: UUID|null,
  readMode: "history", inspectionOnly: true,
  generations: Generation[],
  pagination: {limit: integer 1..50, nextCursor: nonempty string|null}
}
Detail = {
  contractVersion: 1, mapId: UUID, artifactType: "adrs",
  currentRevision: Revision, selectedGenerationId: UUID|null,
  readMode: "history", inspectionOnly: true,
  generation: Generation + {document: Document}
}
Generation = {
  generationId: UUID, recordKind: "generated"|"legacy_archive",
  sourceRevision: Revision|null, sourceFingerprint: SHA256|null,
  generatorVersion: nonblank string|null,
  publishedAt: MetadataTimestamp|null, recordedAt: MetadataTimestamp,
  isSelected: boolean, freshness: {status: string, reason: string}
}
Document = {
  mapId: UUID, techArchHash: SHA256, adrs: Adr[],
  createdAt: SavedTimestamp, updatedAt: SavedTimestamp
}
Adr = {
  subjectType: "tech_stack"|"architecture_node"|"architecture_edge",
  subjectId: string, title: string, context: string, decision: string,
  alternatives: {option: string, reasonRejected: string}[],
  consequences: string[]
}
```

`Generation + {document}` means precisely the same generation keys plus document;
list items have no document. Concrete complete JSON examples in Section 2 still
illustrate the envelope. Their document dates are valid only when the snapshot
already contains those exact strings; they are not instructions to format dates.
Metadata discriminants and freshness combinations are restricted as follows:

| recordKind | sourceRevision / sourceFingerprint / generatorVersion | publishedAt / recordedAt | Only allowed freshness pairs |
| --- | --- | --- | --- |
| generated | All nonnull: valid original Revision / SHA256 / nonblank original version | Both valid metadata dates, exactly equal strings | fresh/inputs_unchanged; stale/generator_changed; stale/source_changed |
| legacy_archive | All three null | publishedAt null, recordedAt valid actual archive time | stale/provenance_unknown only |

For generated records, verified payload and source identity are prerequisites.
Apply existing S5 precedence: a different generator version or dependency policy
gives generator_changed before testing input fingerprint drift; otherwise equal
input fingerprints give fresh/inputs_unchanged, different fingerprints give
stale/source_changed. Version is the original nonblank string, never rewritten to
the current marker. `freshness:missing`, `fresh/source_changed`, null generated
provenance, known-source legacy provenance and other combinations are invalid v1
successes. Fingerprint/payload corruption is 500, not a successful history entry
with payload_changed. Do not silently filter corrupt rows from a page.

Additional executable identity/content rules:

- UUID inputs follow existing `isUuid` spelling (`8-4-4-4-12` hex, case-insensitive).
  Output identity strings use canonical lowercase spelling. Map IDs in path,
  envelope and document agree after normalization. Detail generation ID equals
  the normalized requested ID. No UUID version/ordering-as-age assumption.
- SHA256 means exactly `[a-f0-9]{64}`. Validate sourceFingerprint when known and
  document.techArchHash; do not regenerate/normalize hashes from today's data.
- Revision is an actual JSON integer, 1..2,147,483,647, not a string/coercion.
  Original known sourceRevision must be <= observed currentRevision and bind to
  that map's retained source snapshot. Equality is not required. Unknown is null,
  never zero/currentRevision/guessed revision. Selected UUID may be outside a
  loaded page; isSelected is exactly equality to that response's nullable pointer.
  At most one entry per page can be selected. A null pointer means all false.
- Generation IDs within a page are unique. Preserve server recording order;
  do not move selected/fresh records to the front. One or many nonselected
  generations may be fresh, and the selected generation may be stale.
- Every declared ADR/alternative key is present with its declared type. Empty
  arrays and strings are permitted by legacy content rules, including subjects
  no longer in current canonical input. No D1 nonblank/coverage/empty-alternative
  or source-fact-equality test is retroactively applied to historical text.
- Strict public allowlisting excludes unknown top-level, ADR and alternative
  properties, including status, private metadata and numeric extensions. Validate
  known fields and project them without mutating or rewriting the stored object.
  No trimming, grouping/reordering, omission of blank strings or coercion. This
  preserves all declared content, not the full arbitrary archived JSON object.

**Numeric scope unchanged:** only bounded revisions/page limits are public
numbers; all declared prose and dates are strings. No DB Schema lossless-number
parser is needed for this DTO. Unknown numeric extras must be excluded rather
than rounded and then advertised as preserved. Full raw archive restoration,
unknown-extension transport and global serializer changes remain out of scope.

### 11.4 Headers, errors, cursor and request validation

GET success is HTTP 200 with JSON content type; no 204 success. All success/error
responses retain `Cache-Control:no-store` and Vary including Cookie (and existing
CORS variation). List/detail 200 headers include `X-Mappr-Current-Revision` as the
canonical decimal string of body currentRevision. Detail also includes
`X-Mappr-Artifact-Generation` exactly equal to requested/body generation.generationId,
**not selectedGenerationId**. List omits the generation header. No history render
fingerprint, attachment/download, quota header or required Retry-After is added.
HEAD authorizes and selects identically but has no body; future GET/HEAD fixtures
must verify consistent metadata. No global header/serializer changes are implied.

The final safe error bodies are exactly `{ "error": "<code>" }`:

| Status | code | Meaning |
| --- | --- | --- |
| 400 | invalid_request | Bad list limit/query/cursor or unexpected detail query, after owner authorization. |
| 401 | session_required | No valid established session; a cookie issued now does not authorize this request. |
| 404 | not_found | Malformed path UUID, non-owned/missing map or absent/cross-map/cross-kind generation; uniform concealment. |
| 503 | revision_not_ready | Existing canonical coherence/readiness failure after ownership verification. |
| 503 | artifact_safety_not_ready | Existing provenance/readiness or mapped SQL timeout/lock failure. |
| 500 | internal_error | Malformed/contradictory archive, unexpected failure; no diagnostic/payload leakage. |

Order remains session → path IDs → snapshot owner → canonical readiness → query/
cursor → scoped data. Valid stale/legacy history is 200; current/export
artifact_stale behavior is unchanged. Generic infrastructure 403 is not a new
history envelope: frontend fails closed and clears private state. Unexpected,
malformed/non-JSON, unknown status/code, identity/header mismatch and network
responses are safe frontend failures, never partial data or unchecked fallback.
No server message text is displayed as trusted UI diagnostics.

List accepts only one limit and one cursor; detail no query keys. Limit absent
means 20; supplied string must match `^(?:[1-9]|[1-4][0-9]|50)$`. Query arrays,
objects, repeated keys, empty values, unknown keys, signs/whitespace/leading zeros
fail. `pagination.limit` equals this effective limit; generations.length <= limit.
Empty or shorter pages have nextCursor null; nonnull nextCursor requires a full
page and a further matching row observed through limit+1. No total count.

Cursor bytes are unpadded canonical base64url encoding of UTF-8 JSON with exact
key order `{v:1,mapId,at,generationId}`, no whitespace/unknown/duplicate keys.
Server decoding must reject noncanonical encoding/JSON, invalid UTF-8, unsupported
version, noncanonical lowercase UUIDs or invalid six-digit UTC metadata timestamp.
Validate by canonical re-encoding as well as object/type checks; never use an
unchecked decoded fragment in SQL. Match mapId and verify the recorded boundary
generation/timestamp in the owned map/ADR scope. Missing/deleted/mismatched
boundary is 400 invalid_request; no authorization derives from possession of it.

Backend SQL compares actual `(published_at,id)` descending and uses `<` for the
next boundary. Timestamp equality is microsecond equality, UUID solely the exact
tie-break. Frontend passes the opaque token unchanged, preserves returned order
and deduplicates UUIDs; it does not decode/sort/rebuild using Date or revisions.
Every page/detail is one snapshot; multiple requests are explicitly **not** a
frozen history session. Dynamic pointer/freshness can change at equal map revision.
Refresh/restart is explicit; never invent a chronological decision relationship.

### 11.5 Synthetic timestamp/conformance examples — not HTTP captures

| Case | Authoritative synthetic input | Required proposed output/interpretation |
| --- | --- | --- |
| Millisecond saved document | payload.created_at = `2026-11-26T08:55:00.123Z` | document.createdAt **exactly** `2026-11-26T08:55:00.123Z`; no padding to .123000. Same mapping for updated_at. |
| Retained PostgreSQL JSONB date spelling | payload.updated_at = `2026-11-27T11:00:00.123456+01:00` | document.updatedAt is that identical offset string, not rewritten as 10:00Z. This is a plausible synthetic snapshot value, not a captured native spelling. |
| Typed generation SQL timestamp | g.published_at represents `2026-11-27 11:00:00.123456+01` | recordedAt = `2026-11-27T10:00:00.123456Z`; generated publishedAt exactly equals it. SQL-text example is explanatory, not a document-date fallback. |
| Two recordings in one JS millisecond | g1 at `2026-11-27T10:00:00.123001Z`, g2 at `2026-11-27T10:00:00.123999Z` | Descending order g2 then g1; distinct exact cursor at values. Date-derived .123 milliseconds cannot identify their boundary. |
| Identical recording times | Both recordedAt `2026-11-27T10:00:00.123456Z`; UUIDs ending 0001 and 0002 with otherwise identical digits | UUID ending 0002 sorts first under descending UUID tie-break. This says nothing about UUID age or human decision chronology. |
| Legacy archive | Origin legacy; actual S5 recording at `2026-11-27T10:00:00.000007Z`; original source/publication unknown | recordKind legacy_archive; recordedAt as given; publishedAt/sourceRevision/sourceFingerprint/generatorVersion all null; stale/provenance_unknown. Saved document dates remain original strings. |
| Rounded metadata without original SQL evidence | Only a JS Date serialized as `2026-11-27T10:00:00.123Z` is available | Cannot certify .123000 as original SQL evidence. Future backend must read/format authoritative SQL timestamp; frontend rejects malformed metadata, not repairs it. |

No D3 history endpoint exists yet; **there are no real D3 HTTP captures**. Future
D3B must produce actual offline route captures for complete list/detail/HEAD/error
contracts, all generated/legacy freshness/nullability combinations, microsecond
cursor boundaries and content allowlisting. Native D4 must additionally capture
real PostgreSQL snapshot strings and metadata/cursor round trips under differing
session timezones. Fixtures must identify synthetic inputs versus mocked HTTP
outputs versus native captures. None of these executable tests/captures was run
or written during this documentation-only task.

### 11.6 Frontend acceptance requirements assigned to D3C

Accept the frontend audit's implementation requirements without changing wire fields:

- Dedicated in-memory owner/map/session-lifetime/history state; never pass history
  into the tracked-current adapter/cache, generic unretired viewState, canonical
  authority, README dependency invalidation or existing generation controller.
  Confirm owner/read access; clear private state on access loss, focus/pageshow
  reauthorization, map/session changes and unmount. No private persistent storage.
- Epoch/AbortSignal guards for list/detail, selection and equal-revision races.
  Reject lower-than-workspace observations; a higher observed revision requests
  trusted canonical refresh, never installs artifact metadata as canonical state.
  Do not combine older page flags as one contemporaneous snapshot.
- Lazy read-only history entry point inside the existing ADR layout, original
  array ordering, selected versus historical labels, known/unknown source/date
  display and Return to current with authoritative tracked refetch. Current
  Generate/Regenerate remains explicit; history reads trigger no AI or quota use.
- Hide/disable current output controls while inspecting history, even for a fresh
  selected entry; no export/restore/copy-as-current/print path. Returning to current
  reestablishes current authority through existing guarded reads/actions.
- Correct the **runtime** Status/Metadata presentation found in AdrView, rather
  than claiming an unconditional hardcoded Accepted label exists. Inspected
  `AdrView.tsx` Status reads an undeclared status and styles accepted positively;
  Metadata displays undeclared fields. These must not promote legacy claims into
  approval badges. The heading “Alternatives considered” needs D1's unverified
  legacy-alternatives warning. Both current and historical structured readers need
  generated-document and hypothetical-consequence labels. Preserve saved prose;
  do not backfill, redact or reinterpret it as an approved decision lifecycle.
- Preserve React text/pre-wrap safety and full stored declared content, including
  empty strings, without grouping/reordering historical arrays or transferring
  selection across generations by matchingDecision/subject keys. Local positions
  are presentation only; never stable decision identities. No independent ADR AI
  editing, acceptance/supersession actions or new source inputs.

These are future D3C changes, not frontend modifications made by this task.
Existing current generation/tracked refetch, uncertain-POST behavior, S5 exports,
README, Environment Variables and Deployment remain unchanged here.

### 11.7 Approval, compatibility limits and preservation

**Final verdict: READY TO FREEZE**, subject to independent approval of this final
proposed contract. The timestamp amendment is accepted by the backend and resolves
the frontend's named ambiguity; no unresolved source-policy or structural wire
decision remains. Frontend may confirm this exact clarification as part of final
review; this is not another request to reopen the accepted architecture. A final
contract approval is not D3B/D3C implementation, D4/native/browser or release
authorization. No migration is indicated by source inspection.

Outstanding evidence is implementation/verification work: future captured HTTP
fixtures, native timestamp/snapshot/index/retention behavior, frontend runtime
validation/state/UI and browser checks. The missing master handoff remains an
explicit unavailable source; its existence/content is not assumed. Database Schema
P3 mounting and all native/browser/all-view release requirements remain unchanged.

Only this proposal was modified: header/status, original timestamp wording and
the appended final reconciliation. All previous handoffs remain untouched.
SHA-256 baselines for both repositories are retained in operator Temp as
`mappr-adr-d3a-final-preservation-baseline.json`; comparison results use the matching
`mappr-adr-d3a-final-preservation-result.json`. Verification passed: of 257 existing
backend files, this proposal alone changed and the other **256 are byte-identical**;
all **279 frontend files are byte-identical**. No added, missing or unexpected
paths; both branches, HEADs and empty indexes unchanged. `git diff --check` passed
(exit 0; existing LF/CRLF notices only), as did the untracked proposal's explicit
whitespace check. Frontend Git inventory used a command-scoped safe.directory
setting after Git's ownership guard rejected the first read; no persistent Git
configuration changed, and no failed/empty inventory is counted as preservation.
No application/test/fixture/config/
schema, migration, dependency, version marker or release gate is modified. No
tests/builds/fixture-writing, databases, services, live AI, browser, commit/push,
activation or deployment was run. Stop for independent approval review.
