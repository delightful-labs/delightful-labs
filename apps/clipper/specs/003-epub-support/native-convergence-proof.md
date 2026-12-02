# Native offline convergence proof

## Review status

B0 is prepared for user review. The user authorized preparing this native proof;
execution awaits implementation review. No runtime result or SDK qualification
is claimed. The production Clipper schema, reader and import behavior are unchanged.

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

## Limits

This is a Node/native persistence and sync experiment. It does not qualify browser
Workers, a full browser-process restart, EPUB parsing, byte hashing, chapter anchor
resolution, Trash restore UX, production permissions or archive staging. Locator
strings stand in for opaque serialized anchors; the full versioned chapter DTO is
later work. The proof does not modify production Document identity policy.

## Static preparation checks

Prepared with Node 24.22.2 and pnpm 10.28.0 using an isolated frozen installation.
The dedicated TypeScript project, targeted Oxlint, formatting and workspace link
checks pass. Native scenarios have not run.

After approval, run from `apps/clipper/apps/web` with Node 24.22.2:

```sh
pnpm exec vitest run --config vitest.epub.config.ts
```

Record actual results here before changing the feature's qualification status.
