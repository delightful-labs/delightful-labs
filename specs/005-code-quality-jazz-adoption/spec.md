# Monorepo duplication cleanup

The full R01–R18 cleanup remains authorized. Complete the work by removing
superseded implementations and using native Svelte, XState and Jazz capabilities.
Do not defer implementation merely to reduce the diff. Stop for the owner's
decision when a design is uncertain or would require substantial new code.

## Clipper reset decision

On November 30 the owner confirmed that older Clipper clients need no support,
there is no production Clipper data, and all Clipper data may be reset. Finance
data and its compatibility requirements remain protected.

Replace custom preference, organization and tag histories with native fields and
membership rows. On November 30 the owner also rejected furthest-ever progress
and approved one current saved reading position. Use one native scalar progress
and its matching validated native JSON resume anchor, saved together; both may
move backward. Use native Jazz conflict resolution. Remove measurement sets,
maximum transforms/accumulators, decimal-string codecs and application timestamp
winner selection. No integer/string history workaround, migration, backfill or
old-client compatibility is needed. See the [canonical position plan](../../apps/clipper/specs/001-jazz-clipper/data-model.md#single-saved-reading-position-owner-decision-2026-11-30).
Remove the four legacy history tables and Clipper migration/snapshot chain.

The working branch now implements single-position storage and removes the
reader’s separate maximum accumulator. Pending position drafts provide live
feedback until native observation confirms the save. The existing transaction
owner still saves progress and resume anchor together.

The existing reader/library actors continue to own observation, admission,
mutation, local settlement and shutdown. They start observing native state
directly, without initialization/import stages. Each selected write still uses
the existing transaction owner and access checks. Independent status, favorite
and Trash fields use Jazz's native conflict resolution. UI/domain contracts
receive the same state directly, without reconstructing causal heads.

## Completion ledger

R03 and R17 are implemented and qualified; R04's first Check/independent
transaction consumers are implemented. All other original review items remain
active work, including remaining financial ownership, repeated nested transfer
actors, shared native resources, canonical fields, filtering, package exports,
projections and measured indexing decisions. The previous broad implementation
and research remain available at commit `868994ec`; reuse only the portions
that remove repeated work, with fresh verification of the final implementation.

Record completed batches and their affected checks below. Earlier results apply
only to the already-qualified `cd06e4a3` tree until the new tree is verified.

## November 30 refactor batch

- R09/R12: native Clipper preferences, status/favorite/Trash, tag vocabulary and
  memberships, and one JSON resume anchor replace the legacy history tables and
  import stages. Reading progress is one native float, with native 0–1 policy
  bounds. The progress transform, codecs and maximum accumulator are removed.
- R07: the nonnegative numeric money formatter delegates to the existing exact
  bigint formatter. Both public APIs and validation remain; 20 runtime lines
  are removed, with currency/locale/precision boundary coverage.
- R14: one finite transfer execution child selects create/link/unlink/delete.
  The workspace parent retains admission, queue, scope invalidation, result
  delivery and drain. Shutdown is forwarded to the selected child; completion
  or failure returns to the existing parent outcome path. This removes 117 net
  runtime lines without changing the financial persistence implementations.

Fresh checks: Clipper web/extension types and lint, 1,000 unit/native tests,
34 component tests, 71 web browser scenarios and 12 production offline scenarios
pass. Finance types, all 1,863 unit/native tests (including 42 money cases and
66 focused transfer cases), and 12 transfer browser scenarios pass. Root
workspace guidance and injected dependency checks pass. Clipper’s 31 Worker
scenarios, 6 native handovers and 12 packaged-extension scenarios also pass;
Finance’s 69 native Worker-binding cases and test types pass. Clipper formatting
and generated-schema freshness pass, as does formatting for all changed Finance
files. Both Clipper production shell builds, the packaged extension build and
the Finance production browser-test build pass. No dependency upgrade, new SDK
patch or production cutover is part of this batch.

Remaining work stays active: R01 Dialog callbacks; remaining R04 financial
transaction ownership; R05 overview filters; R06 native file resources; R08
Clipper exports; remaining R10/R11 Finance contracts/enforcement; R15 editor
operation lifetimes; R16 issued-write settlement; and R18 shared worker resources.
R02 projection caching is covered by the current Clipper tests; R13 adds no
speculative indexes. R03 legacy note-revision schema removal is included in the
native reset. Previously completed R17 and R04 Check/independent transaction
adoption remain in place. None of the remaining work is marked complete by the
qualification above.
