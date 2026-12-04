# DB Schema R5 — typed export boundary and renderer fingerprints

2026-11-17. **R5 COMPLETE for the bounded offline stage.** Final verification:
432 passing tests, TypeScript/build/diff checks PASS. No native database behavior,
frontend consumer completion or release readiness is established by this result.
Stop before R6.

## Scope, source and preservation

Inspected branch `main`, HEAD `0866be45f221cd5579e1f252f582884538a9a850`,
status/diffs/index and applicable instruction locations; no applicable AGENTS.md
was found. Reviewed the frozen contract (especially Sections 8/12.E), decision
audit, final frontend ACK, R3/R4 handoffs and relevant R1/R2 evidence alongside
current renderer, route, snapshot, provenance, registry and artifact-safety code.
The already-read frozen documents remain unchanged; no policy was reopened.

| Exact file | R5 change |
| --- | --- |
| `src/services/artifacts/schemaExport.ts` | New scoped renderer boundary, SQL shape preflight, trusted error conversion, exact public issue grammar and immutable safe response body. |
| `src/middleware/artifactReads.ts` | Calls the boundary for guarded SQL/Mongo exports, returns its 422 body and uses the per-kind renderer marker. Existing guard order and shared generator error handling remain unchanged. |
| `src/services/artifacts/registry.ts` | Adds rendererVersion independently of generatorVersion and dependency fingerprints. |
| `tests/artifacts/schema-export-boundary.test.mjs` | 75 new offline HTTP/source regressions with real middleware/renderers and a strictly read-only database mock. |
| `BACKEND_DB_SCHEMA_R5_EXPORT_BOUNDARY.md` | This report and frontend follow-up. |

All **53 pre-existing modified/untracked files remain byte-for-byte unchanged**
against the preflight SHA-256 baseline. Only two previously clean tracked files
were edited (middleware/registry); the boundary, test and report were added. R1–R4
source/tests/fixtures, S4/S5/S4K work, frozen policies, routes, migrations and
configuration are preserved. The Git index remains empty.

## Exact typed export response

Only recognized validation/renderability failures inside schema rendering become
HTTP 422. Example shape, with the actual first failing structural path:

```json
{
  "error": "artifact_not_exportable",
  "message": "The saved schema cannot be exported faithfully.",
  "reason": "invalid_reference",
  "details": {
    "artifactType": "relational_schema",
    "dialect": "postgres",
    "issues": [{"code":"invalid_reference","path":["tables",0,"columns",1,"references"]}]
  }
}
```

Relational dialect is postgres/mysql/sqlite; document dialect is null. The exact
ten allowed reasons are invalid_schema, invalid_identifier, duplicate_identifier,
invalid_reference, unsupported_composite_reference, unsupported_key_type,
key_limit_exceeded, invalid_enum, unrepresentable_literal and
constraint_name_exhausted. No retry, requestId, contractVersion or Retry-After
field/header is added.

The boundary recognizes SQL RelationalNameError, RelationalRelationshipError and
RelationalEnumError, or document DocumentRenderError, in their own domains. A
small internal SchemaRenderError represents shape errors and the frozen future
reason vocabulary. An arbitrary error with a matching code is not trusted.
Unexpected renderer errors become sanitized 500 internal_error, including errors
with incidental driver-code properties; real S5/database failures outside the
renderer retain their established mapping.

SQL shape validation now occurs before R1 checks assume tables/columns exist.
The original raw payload is rendered, not Zod's stripped projection. Syntax/type/
missing-key errors are invalid_schema; existing name/reference/enum/allocation
validation then retains deterministic first-failure ordering. Current renderers
stop at one issue, so the response has one issue and reason equals its code;
no incomplete multi-error aggregation or misleading new validation phase exists.
Full future key-capacity checks are not introduced in R5. key_limit_exceeded is
covered with an explicitly synthetic typed fixture, not claimed as new runtime
key validation. Constraint exhaustion uses a real R1 bounded-symbol error injected
at the test boundary without attempting an unbounded allocation loop.

## Privacy, complete failure and S5 precedence

Issue paths admit only the correct tables/columns or collections/fields grammar,
declared schema keys and nonnegative safe integer positions. Reference paths may
end in table/column or kind/targetEntityId; enum paths may contain a label index.
Root/allocation paths may be empty. Raw identifier names are never path segments.
Unknown codes, private/wrong-domain/malformed paths and invalid internal scopes
fail closed as 500. Body, issue and copied path are frozen before publication.
Messages, stacks, prompts, private labels/payloads and connection information are
not copied from exceptions into responses.

The existing sequence remains: route/query/dialect and established-session
checks, coherent snapshot reads with owner inspection checks, freshness and
current-only export checks, then rendering. Their existing mutual ordering is
unchanged. In particular, missing/unverified/stale artifacts, incoherent revisions,
invalid queries and safety-schema failures cannot be relabeled renderer 422.
Shared-link reads remain supported; owner-only stale inspection remains guarded.

Every export remains inside the existing REPEATABLE READ READ ONLY transaction
with ROLLBACK/release. Success headers are set only after snapshot work/rendering
succeeds. 422 responses are JSON, no-store, vary on Cookie, contain no partial
SQL/script and have no render/revision/generation or download-success headers.
HEAD and alternate-case paths still use the same guard with no legacy fall-through.
Legacy route handlers and the shared artifactRouteError generator mapping were
not modified. Existing app mounting keeps the guard ahead of unchecked handlers.

A failed render performs no repair, regeneration, quota settlement or persistence.
Saved/readable/current/inspection records retain independently verified freshness;
a malformed but provenance-current payload can still be read while its export
fails. No failure invalidates a proposal, receipt, history row or generation.

## Renderer identity versus generation identity

The existing renderFingerprint input now uses:

| Artifact | Renderer marker |
| --- | --- |
| relational_schema | relational-schema-render:v2 |
| document_schema | document-schema-render:v2 |
| All other artifacts | Existing s5a-1 |

The rest of its existing inputs remain generationId, current revision, resolved
dependency state and dialect. SQL/document markers can change independently;
unrelated render markers do not change. Successful exports retain coherent
X-Mappr-Render-Fingerprint, X-Mappr-Current-Revision and
X-Mappr-Artifact-Generation headers and their existing content types.

generatorVersion remains `<kind>:s5a-1`; ARTIFACT_POLICY, input/payload hashes,
generation UUIDs, stored payloads, lineage and publication metadata are untouched.
No generator bump, forced AI generation, canonical revision or saved-artifact
invalidation accompanies these serialization corrections.

## Actual automated verification

Final command against the completed source:

```text
node --experimental-test-module-mocks --import tsx --test --test-reporter=dot tests/artifacts/schema-export-boundary.test.mjs tests/artifacts/document-render.test.mjs tests/artifacts/relational-enums.test.mjs tests/artifacts/relational-relationships.test.mjs tests/artifacts/relational-names.test.mjs tests/artifacts/artifact-safety.test.mjs
```

**Exit 0; 432 passing test marks, no failures/skips/cancellations.** Breakdown:

| Suite | Passed |
| --- | ---: |
| R5 typed boundary/HTTP | 75 |
| R4 Mongo renderer | 119 |
| R3 SQL enum/profile | 79 |
| R2 SQL relationships | 54 |
| R1 SQL names | 36 |
| Existing artifact safety | 69 |

| Other final command | Result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS, exit 0. |
| `npm.cmd run build` | PASS, exit 0. |
| `git diff --check` | PASS, exit 0. |

Initial verification used the same six suites with `--test-reporter=spec`:
431 passed, 0 failed/skipped/cancelled before the additional incidental-driver-code
regression. The first TypeScript check failed with two TS18046 errors at the new
wrapper's catch narrowing. Explicit instance branches corrected that typing.
Review then isolated unexpected renderer exceptions from S5 driver-code mapping.
The complete final test run and successful type/build checks cover those changes;
no unresolved application test failure remains.

Tests check populated SQL exports in all dialects; Mongo success; every vocabulary
reason; actual invalid shape/names/references/composite targets/key types/enums;
allocator exhaustion; exact envelopes; deterministic positional first issues;
private-sentinel suppression; invalid-code/path/exception 500s; stale/auth/query/
revision/safety precedence; current-only protection; saved-read preservation;
HEAD/case routing; coherent concurrent snapshot reads; exact successful headers;
per-kind fingerprint calculations and unchanged generator/provenance state.

The R5 fixture refuses writes, commits and non-transactional access, and blocks
real PostgreSQL construction. It mounts actual read/session middleware on an
ephemeral local test listener. Existing artifact tests also exercise the real app
with mocked providers/database. Neither is a running application service, live
provider or native database test. Tests ran outside the sandbox with approval due
to the previously established tsx Windows profile lookup problem. Experimental
module-mocking and existing LF/CRLF notices are warnings, not failed checks.

## Required frontend follow-up

Frontend policy acceptance is not evidence its consumers are implemented. No
frontend file was accessed or changed. Its scoped adapter must:

- Show the fixed saved-schema message for known/unknown renderer 422 responses,
  including malformed/missing/non-JSON 422 bodies. Do not display arbitrary
  server diagnostics; validate kind/dialect/issue paths before optional highlighting.
- Preserve established auth/stale/S5 handling; use `Export failed. Please try
  again.` for unrecognized/network failures without inventing a validation reason.
- Check non-2xx before Blob/file/clipboard success, notifications or cache/render
  fingerprint promotion. A failed export must never produce a download or success.
- Keep per-attempt renderer failure separate from saved freshness/currentness.
  Retain legitimate readable/inspection state and proposals while independently
  valid; do not restore stale/access-denied data to current on an error.
- Add no automatic repair/regeneration/AI fallback or quota charge. Renderer-only
  fingerprint changes do not create a new generation or force regeneration.

## Remaining verification and limits

R5 does not certify native PostgreSQL, MySQL, SQLite or MongoDB parsing/import,
collation, constraint enforcement, index/row/BSON/command capacities or mongosh
transport. R1–R4 native suites still need separate isolated-target authorization.
Mocks and SQL/JSON structure inspection cannot replace those results. Future
key-capacity/editing validation and canonical binding are not silently added here.

R6 cross-version revision/head CAS for **both schema generators** remains mandatory
before DB Schema Preview/Apply enablement. R7–R10 lifecycle/history work remains
future scope. No migration, database access, native execution, live AI/provider,
browser test, restart, commit, push, deployment or activation occurred. All required
views must be complete/verified and release explicitly authorized before deployment.
Stop after R5 for independent review; do not automatically begin R6.
