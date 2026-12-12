# Native offline convergence proof

## Review status

The user authorized continuing with execution after PR #59 was opened. B0 passed
all four native scenarios on hosted CI at commit
`4ea9f977e77a6ee62560c6d7ebf3d6327c7a4234`. This qualifies the isolated native
identity/default-initialization approach within the limits below. The production
schema, reader and import behavior are unchanged.

## Candidate

Use Clipper's existing scopedId convention to derive the same library-scoped
Document identity from the same archive digest on both devices. Upsert only
immutable identity facts. Declare initial progress, resume and organization values
as native schema defaults, without writing those values on repeated import.

The proof asks whether the pinned Jazz version accepts this partial creation and
preserves concurrent explicit edits. Both conditions passed. Keep mutable fields
out of repeated ensures; the result does not justify adding initial progress to
every upsert or overriding native timestamps.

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
checks pass. The local multi-replica run remains blocked by listener permissions;
the hosted run reached and passed the native assertions.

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
proof through `test:epub-convergence`.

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

## Hosted result

The [successful tooling job](https://github.com/delightful-labs/delightful-labs/actions/runs/46792415322/job/143159472668)
ran the corrected proof with the authority-acceptance checkpoint on Linux,
Node 24.22.2, pnpm 10.28.0 and the pinned Jazz beta.7 artifacts. At
2026-12-02 02:12:45 UTC, Vitest reported **4 passed**, with 1.20 seconds of test
execution. Both reconnect orders passed for concurrent reading and for a late
import that made no reading edit.

The assertions confirmed one book, two distinct highlights, four distinct notes
and preserved note/highlight relationships after persistent replicas reopened
with the authority stopped. Explicit favorite/status/Trash changes survived.
Reading progress and its resume value converged to one valid explicit pair;
the late immutable import could not replace it with defaults. The foreign account
could neither read nor upsert the book. Upload order was observed on the authority
before reconnecting the second replica.

The same job passed Clipper verification, including 1,000 unit tests, 34 component
tests and builds. This job result is separate from the other browser/offline jobs
and is not a claim of end-to-end EPUB support.
