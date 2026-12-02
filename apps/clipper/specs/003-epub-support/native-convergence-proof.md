# Native offline convergence proof

## Review status

The user authorized continuing with execution after PR #59 was opened. The local
attempt was blocked by sandbox listener permissions before Jazz initialization;
the candidate remains unqualified. Clipper's existing CI verification now includes
this proof. The production schema, reader and import behavior are unchanged.

## Candidate

Use Clipper's existing scopedId convention to derive the same library-scoped
Document identity from the same archive digest on both devices. Upsert only
immutable identity facts. Declare initial progress, resume and organization values
as native schema defaults, without writing those values on repeated import.

The proof asks whether the pinned Jazz version accepts this partial creation and
preserves concurrent explicit edits. Failure at initial creation or any later
assertion is evidence against the candidate; do not bypass it by adding initial
progress to every upsert or overriding native timestamps.

## Implementation

- [Isolated schema and permissions](../../apps/web/tests/epub-convergence/fixture.ts)
  model only the native storage question. Books, highlights and notes use native
  relations and owner permissions. Notes use native text merging.
- [Four native scenarios](../../apps/web/tests/epub-convergence/native.test.ts)
  use a temporary SQLite authority and two independent persistent replica stores.
  Both replicas belong to the same account and disconnect before importing.
- [Dedicated runner](../../apps/web/vitest.epub.config.ts) keeps these scenarios
  outside ordinary unit-test discovery. The proof runs sequentially on disposable
  loopback ports and removes its temporary stores.

Both sync orders are exercised for two cases: both devices save positions, and a
second device imports after the first saved a position but never reads. Each
replica creates one highlight, one book note and one highlight note. Equal note
text and equal highlight selectors must still produce separate retained records.

Before sync, close both sessions, stop the authority and reopen each replica
without that authority. Confirm its local edits survived, then restart the
authority and reconnect in the selected order. Require one book, both highlights,
all four notes, preserved note/highlight relationships, and a valid paired native
progress/resume result. First-device favorite/status/Trash edits must survive the
unobserved second import. Repeating the immutable write must not reset them.
Another account must neither read nor upsert the book.
The selected sync order is observed on the authority's database before the other
replica reconnects; optimistic local rows cannot count as authority acceptance.

## Limits

This is a Node/native persistence and sync experiment. It does not qualify browser
Workers, a full browser-process restart, EPUB parsing, byte hashing, chapter anchor
resolution, Trash restore UX, production permissions or archive staging. Locator
strings stand in for opaque serialized anchors; the full versioned chapter DTO is
later work. The proof does not modify production Document identity policy.

## Static preparation checks

Prepared with Node 24.22.2 and pnpm 10.28.0 using an isolated frozen installation.
The dedicated TypeScript project, targeted Oxlint, formatting and workspace link
checks pass. The native scenarios have not reached their storage assertions locally.

Run from the repository root with Node 24.22.2:

```sh
pnpm --filter delightful-clipper test:epub-convergence
```

The script includes the dedicated type check and resolves Vitest from the Clipper
coordinator, which owns that dependency. Its config anchors the root at the web
app. The previously documented web-package `pnpm exec vitest` command could not
resolve the coordinator's executable.

## Execution record

The local Vitest attempt collected all four scenarios. Each failed while opening
the disposable authority with `listen EPERM: operation not permitted 127.0.0.1`.
No Jazz instance initialized, and no convergence assertion ran. This is an
environment restriction, not evidence for or against the native candidate.

The existing Clipper qualification job invokes `pnpm verify`, now including this
proof through `test:epub-convergence`. Record the hosted run and native results
here before changing the qualification status.

The [first hosted run](https://github.com/delightful-labs/delightful-labs/actions/runs/46791519966/job/143154988820)
reached the native loader and rejected the fixture's raw update-policy keys
`if`/`to`. The readable permission format requires `old`/`new`, as in Clipper's
generated permission file. The fixture is corrected without relaxing ownership
or parent constraints. This startup failure did not exercise convergence.

Local native preflight also required explicit Library relations on the fixture's
highlight/note `libraryId` columns, matching the references used by its policies.
Those declarations are now present. Fixture loading compiles policies through
`testPermissions` before acquiring an authority listener.

A separate single-replica native check used a disposable persistent store with
no authority. Partial immutable upsert yielded progress 0, null resume, inbox,
favorite false and trashed false. After explicitly saving progress 0.8 and its
matching resume string, later status, favorite true and trashed true, repeating
the immutable upsert preserved all of those values. This establishes only the
single-replica prerequisite; it does not establish cross-replica convergence.
