# DB Schema R10 — immutable mixed history and diff readers

2026-11-20. **R10 COMPLETE for the authorized offline stage.** Final verification:
62 focused tests passed; 1457 combined regression tests passed, 0 failed and
2 optional PostgreSQL tests skipped. TypeScript, build and diff checks passed.
This does not establish native database correctness or authorize activation.

## Interruption recovery and preserved work

The last successful pre-interruption action saved SHA-256 hashes for 67 existing
modified/untracked project files. The interrupted inspection process was no
longer available, so only its unfinished source reads were repeated. The original
manifest was recovered from Temp: **all 67 hashes still matched before editing**.
No R10 implementation, tests or partial handoff had been created. No unsaved draft
or unavailable command output is claimed as recovered.

Continued from that preflight: inspected current readers, actual R9 audit writes,
R7 candidate/delta validation, S4K history and mocked HTTP/transaction fixtures.
Reused the previously reviewed, unchanged frozen contract/decision audit/final
frontend ACK and rechecked their history provisions and R7/R8/R9 handoffs.
No applicable repository/ancestor AGENTS.md was found. Existing accepted policies
were not reopened. Frontend source was neither accessed nor assumed available.

Branch remains `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`;
the index remains empty. Against the original 67-file baseline, 65 files are
byte-identical. Only the two existing files below were extended. The reader and
this report are the only new project files. R1–R9 implementations, S4I/S4J/S4K,
canonical schemas, migrations, fixtures, configuration and release gates are
otherwise unchanged. Temporary synthetic test logs are retained outside Git.

## Exact files changed

| File | R10 change |
| --- | --- |
| `src/services/schemaHistory.ts` | New side-effect-free schema event reader, immutable binding/delta checks, public projection and lossless numeric-token transport. |
| `src/routes/diff.ts` | Extends the existing single history SELECT and response for both schema kinds; retains API and canonical comparison behavior. |
| `tests/changes/overview-preview-apply.test.mjs` | Extends the existing history-query mock and adds 62 R10 tests/subtests using real R9 fixture commits and existing HTTP routers. |
| `BACKEND_DB_SCHEMA_R10_MIXED_HISTORY.md` | This handoff. |

No R9 Apply/Reject, receipt, publication, usage or R6 CAS source was changed.
No dependency, endpoint, migration or canonical field was introduced.

## Recorded event readers and validation

R9 already persists `map_versions.change_metadata.relationalSchemaEvent` or
`documentSchemaEvent`. Each contains revision, proposalId, original baseArtifact,
complete selected delta and private publication generation/parent/version/source
bindings. The same audit row stores operations, the full SystemDiff and its
unchanged canonical snapshot. R10 reads that evidence; it never consults current
generated schemas, proposal records or today's canonical references.

The new reader checks map scope, positive revision, original R→R+1 base,
proposal/history association, exact selected kind, captured UUID/version/source
identity and new publication UUID/parent/version/source bindings. It rejects
multiple artifact event kinds at one revision and duplicate revision/proposal
identities. S4K keeps its existing API validator; the shared cardinality check
also prevents contradictory mixed events at one revision.

For each schema row, reuse R7 validation against **that row's canonical snapshot**
and captured before-payload. Rebuild the candidate/diff from recorded operations,
then require agreement with the recorded complete delta and audit SystemDiff.
Missing/malformed snapshots, operations, nested changes, lineage or contradictory
audit copies fail closed. A schema audit delta with its event missing also fails;
the query selects such intermediate rows instead of silently hiding corruption.
Legacy rows without schema event/audit fields remain compatible.

Return recorded full before/after containers, nested columns/fields, changedFields,
enum ordering, relationship extras and other raw JSON extensions. Validation does
not replace snapshots with a regenerated or normalized result. Existing opaque
relational join identities remain supported by the reused R7 policy.

The SELECT also returns `change_metadata::text` from the same row/snapshot.
Decoded/text evidence must agree. Numeric tokens that JavaScript would round are
serialized using JSON.parse source context and JSON.rawJSON, preserving their
HTTP JSON numeric representation rather than converting numbers to strings.
A second pure validation pass retains those tokens as JSON evidence, catching
hidden extension changes between numerically distinct values that otherwise
decode to the same JavaScript number. Tests exercise both schema kinds with
integers beyond JavaScript's exact range. This path was tested on Node 24.14.1;
deployment runtime support for these JSON built-ins must be retained. A frontend
ordinary JSON parser can still round large numbers; that is not an exact-number
client representation guarantee.

## Existing HTTP contract, extended additively

```text
GET /maps/:id/versions
GET /maps/:id/diff?from=R&to=N
```

`/versions` is unchanged: descending `{version,summary,createdAt}` records.
The diff response is:

```ts
{
  mapId: string; from: number; to: number;
  diff: SystemDiff & {
    apiContract?: ApiDelta;
    relationalSchema?: RelationalSchemaDelta;
    documentSchema?: DocumentSchemaDelta;
  };
  apiContractEvents?: ApiEvent[];             // existing S4K shape
  relationalSchemaEvents?: SchemaEvent<RelationalSchemaDelta>[];
  documentSchemaEvents?: SchemaEvent<DocumentSchemaDelta>[];
}
// Public schema event — only these four fields:
type SchemaEvent<D> = {
  revision: number;
  proposalId: string;
  baseArtifact: {
    artifactType: "relational_schema" | "document_schema";
    version: number; generationId: string; sourceRevision: number;
  };
  diff: D;
};
```

`RelationalSchemaDelta` and `DocumentSchemaDelta` are the exact complete R7 types
in `src/services/changes/dbSchema.ts`, including full before/after and nested
added/removed/changed rows. Source revision/slot may precede the event's base R;
neither artifact.version nor sourceRevision is substituted for project revision.
Publication/parent bindings are validated and remain in immutable private history;
they are not added to the accepted four-field public event. Actor IDs, private
proposal evidence, prompts and unapproved audit fields are not returned.

- Events belong to **(from,to]**, sorted ascending within each artifact array.
  Frontend consumers merge the separate arrays by revision for chronological
  display; JSON property order is not chronology.
- Adjacent artifact revisions include the selected recorded `diff` domain and
  its event array. Canonical-only SystemDiff sections remain truthful/empty for
  schema-only edits, while `hasChanges:true` reflects the recorded artifact edit.
- Wider intervals retain canonical endpoint comparison and ordered per-kind
  events. They contain no fabricated net API/SQL/Mongo delta, including when
  independent regeneration occurred between events or both end artifacts are empty.
- Empty event arrays and unused artifact diff keys are omitted. Existing S4K
  response fixtures remain exact; legacy canonical history retains its shape.
- Preserve S4K's directional limitation: clients use ascending artifact ranges.
  Reverse canonical comparisons remain accepted with no reverse artifact events.
- Existing shared-link GET access, middleware and query validation remain intact.
  Invalid queries return existing 400, missing endpoint versions existing 404,
  and corrupt stored history sanitized 500 `{error:"internal_error"}`. No private
  validation/driver diagnostics appear in the response or route log.

One parameterized SELECT reads both endpoint snapshots and all relevant
intermediate event/audit rows in map scope, ordered by version. This preserves
statement-level snapshot coherence; no multi-query snapshot or explicit new
transaction is introduced. These readers issue no writes, locks, AI calls,
allowance settlement, regeneration or receipt transitions. Original R9 receipts
remain authoritative for Apply replay.

## Actual offline verification

Final focused command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-name-pattern=R10 tests/changes/overview-preview-apply.test.mjs
```

**62 passed, 0 failed/skipped/cancelled; exit 0.** Covers both adjacent schemas,
full nested snapshots and public/privacy shape, historical rather than current
canonical validation, regeneration before/between/after edits, mixed canonical/
API/SQL/Mongo intervals, ascending boundaries, generated-empty add/remove events,
legacy/missing fields, duplicate identities, malformed/inconsistent evidence,
lossless numeric extensions and same-rounded-number tampering, unchanged state,
query/errors and shared-link reads.

Initial failures were in new fixtures: a missing HTTP-helper closing brace caused
a syntax failure before tests; after correction, 57 passed/1 failed because a
regenerated table rename left its FKs dangling. R7 correctly rejected that base.
The fixture now performs a valid enum-domain regeneration. No validation policy
was weakened. The next 60 tests passed; final missing-event corruption coverage
brought the focused total to 62, all passing. No unresolved failure remains.

Final combined regression command:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=tap --test-skip-pattern=local.browser.mode tests/artifacts/artifact-safety.test.mjs tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/changes/api-contract-changes.test.mjs tests/changes/overview-preview-apply.test.mjs tests/changes/db-schema-changes.test.mjs tests/changes/design-system-changes.test.mjs tests/changes/development-plan-changes.test.mjs tests/changes/provider-admission.test.mjs tests/auth/map-edit-authorization.test.mjs tests/revisions/revision-safety.test.mjs
```

**1457 passed, 0 failed, 2 skipped, 0 cancelled; 1459 total; exit 0.** Includes
the 1395 existing R1–R9/S4K/shared/S5/auth/quota/provider/revision regressions and
62 R10 cases. Existing R9 Apply/Reject (98 cases), R8 Preview/provider tests, R7
validation/diff, R6/B1 races and R1–R5 exporters remain passing. Two optional
S4I/S4J PostgreSQL tests were skipped, not counted as passes; their configuration
variables were explicitly unset only in the test child process. The fixed-port
local-browser-mode fixture was excluded by name. Ephemeral HTTP listeners are
offline fixtures, not a started backend service or manual browser test.

| Check | Result |
| --- | --- |
| `node --check tests/changes/overview-preview-apply.test.mjs` | PASS, exit 0. |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `git diff --check` | PASS, exit 0; existing LF/CRLF notices only. |

Tests ran outside the sandbox with approval for the established Windows tsx
limitation. Temporary startup delay was investigated without exposing command
lines; the test process completed normally. No native engine, provider or hosted
service was contacted. Mocks validate application behavior, not native SQL parsing,
MVCC visibility, locking or commit atomicity.

## Remaining gates and final verdict

Separate authorization is still required for isolated PostgreSQL verification of
the mixed-history JSONB SELECT/presence predicates and real numeric/proposal/event
round trips, R9 projection/rollback/atomic receipt-history-provenance commits,
and R6 lock ordering/CAS under actual concurrent transactions. R1–R5 native SQL/
Mongo exporter/profile verification remains open. Neither mock SQL interpretation
nor successful TypeScript/build closes these gates.

Frontend integration remains unimplemented here: extend strict history parsing
for both optional adjacent domains/arrays, merge events by ascending revision,
render schema-only histories, retain full nested snapshots, and avoid net deltas
across regenerations. Preserve existing API/canonical behavior, ascending request
bounds and revision high-water handling. Coordinated fixture/browser verification
requires its own later stage; no frontend file changed.

**R10 COMPLETE for bounded offline review.** No contract deviation or unresolved
R10 test blocker remains. User-facing schema availability, release flags and
deployment stay unchanged. No database/native operation, migration, live AI,
browser test, service restart, commit, push, deployment or activation occurred.
Stop for independent review. Do not automatically start native verification,
frontend work or any later stage; all-view completion/verification and explicit
release authorization remain required for deployment.
