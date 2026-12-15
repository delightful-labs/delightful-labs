# Shared tagging

Status: implemented locally, 2026-12-12. The approved [implementation plan](plan.md)
replaces the earlier PR's app-owned tagging rules. Hosted qualification and
pre-change client upgrade qualification remain release work. Main integration
includes the EPUB Document model at `7b8151e8`.

## Ownership and scope

Finance and Clipper import `delightful-tags` for the tag model, native schema
fields, name validation/comparison, lifecycle rules and assignment planning/staging.
DUI owns the existing `TagManager` and `TagInput` presentation. Local First and
the existing application owners retain transaction lifetime and settlement.
No tag-specific transaction owner, additional SDK instance or workflow framework
is introduced.

Each app keeps its own vocabulary and native scope/target relationships. Finance
retains its reviewed income/expense namespace, optional matching category and
membership/account permissions. Clipper retains private library ownership and
Document relationships. Sharing tagging does not share identities or databases.
Highlights, bulk tagging, automatic merges and public Margin publication remain
outside this change.

## Common behavior

Finance's [shared-definition/account-availability amendment](../../apps/finance/specs/006-multiple-workspaces/spec.md#shared-categorytag-definitions-amendment-2026-12-15)
replaces its account-owned catalog/copying target. Availability and native access
remain Finance relationships; the shared tag package continues receiving authorized
records and consumer write bindings. It gains no account schema or generic catalog
framework. Finance's referenced-history deletion constraint is domain eligibility;
permanent category/tag deletion is deferred for its MVP, with archive retained. Common tag staging is not
permission to bypass that constraint. Clipper's approved library/Document feature
scope and existing shared name/ID/assignment rules are unchanged by this design.

- New tags have opaque UUIDs independent of names. Rename changes the name only.
- Display names use trimmed NFC. Matching uses the existing pinned
  `unicode-case-folding@1.1.2` table. New/renamed names allow 1–64 code points,
  at most 256 raw UTF-16 units and no unpaired surrogates. Existing longer
  Finance names remain readable, selectable and unchanged on unrelated saves.
- Create and rename reject an active equivalent name within the supplied
  ownership/kind namespace. Archive retains assignments and excludes new selection.
  Restore refuses an active namesake. Deliberate name reuse creates a separate ID.
- Assignments carry the native item reference, tag ID and `assigned` boolean.
  Unassign sets false; reassignment reuses observed relationship UUIDs. New
  relationships use independent UUIDs. Deletion removes the tag and its observed
  assignments while preserving the item.
- Pickers, commands, hidden form values and filters carry IDs. Labels are display
  data. Inline creation allocates an ID and submits creation intent with selection;
  the existing native transaction stages both. No name-to-identity recovery remains.

The shared functions receive already authorized, scoped records and a small native
table writer. Finance supplies kind/category and transaction relationships;
Clipper supplies library/Document relationships. Native permissions remain in each
app. Finance saves the financial transaction and selected tags atomically.
Neither binding implements a second collision, archive, name-reuse or assignment
algorithm.

Both apps use DUI's ID/label TagInput API. Its original string API remains available
for unrelated consumers. The component allocates no persistent records and opens
no transactions. It preserves selected draft labels when suggestions disappear,
submits IDs, reports rejected creation accessibly and resets creation metadata
with the form. App wrappers supply localization and scoped commands.

## Preserved data and native migrations

Finance adds `transactionTags.assigned` with native default true. Existing links
keep their UUIDs and remain selected. Old backups without the field decode as
true; new backups retain false assignments too. The restore plan preserves it.
Native update permissions keep organization, transaction and tag references fixed
and check account access and active matching-kind targets for reassignment.

Clipper keeps every existing tag and membership UUID, including the former
name-derived IDs. They are now opaque IDs. The native migration drops the obsolete
persisted comparison key; comparison is derived from names. New records no longer
use deterministic tag or relationship IDs. The migration extends main's existing EPUB schema chain. It replaces the PR's
unmerged archive-only migration. Jazz 2.0.0-beta.7 rejects the forked graph with
conflicting native EPUB column origins; native regression tests exposed this
before publication. The removed prototype preview schema is not a qualified
upgrade source. Main's existing schema history and records are retained.
The dropped field has a backwards default for native projection; this is not
qualification of old application builds against new records.

Migration witnesses include only affected tables and native references. The latest
snapshot replaces the superseded snapshot; generated history still contains all
required versions. `generate --check` and a no-op `migrations create` check verify
that the compact witnesses reproduce the native graph. No data reset or record
identity rewrite is used.

Mergeable transactions do not enforce global name uniqueness between disconnected
clients. Concurrent conflicts can leave multiple tag IDs with equivalent names;
ID-based selection preserves the chosen identity. There is no speculative name
registry, automatic merge or custom concurrency infrastructure. Reassignment
reuses observed relationships; concurrent new relationships may require projection
deduplication by tag ID.

## Removed implementations

- Finance's archived-name and ambiguous-name reconstruction during transaction
  saves, name-based dirty/receipt comparison and private collision algorithm.
- Clipper's `tagIdentity`/`tagVocabularyId`, name-based selection/filter recovery,
  occupied deterministic-ID branches, persisted comparison key and separate
  organization domain statechart.
- DUI's domain name-comparison export; the shared feature owns it independently
  of UI. The existing Unicode dependency moved with the implementation.

The remaining app code binds native reads, scope/access and existing operation
owners to the shared rules. Shared rule tests run once in `packages/tags`. App tests cover their actual native
bindings, permissions, existing data and transaction/Worker boundaries; they do not
replay the full common lifecycle and collision suite.

## Verification and release boundary

Local qualification covers the shared rules, native app bindings, historical-schema
records, Finance's atomic financial save, Clipper's native offline reconciliation,
app type checks, workspace links and tag controls in Chromium/mobile WebKit.
Browser coverage also exercises Finance archived selections and replacement retry,
and Clipper's actual Worker message boundary. The pre-integration checks passed: Finance 1,941 unit/native cases; Clipper
992 unit/native and 34 component cases plus the added historical-schema case;
DUI 131 unit and 16 tag browser cases; Finance 14 affected browser scenarios
(the archived-selection case passed after its feedback correction). After merging
main, Clipper passes 1,001 unit/native and 40 component cases, UI passes 131 unit
cases, and Finance/Clipper web/extension/UI type checks pass. Clipper's eight
affected browser scenarios pass again, including offline restart/reconnect.
Native schema checks, frozen install, package exports/builds, scoped
lint/formatting and workspace links/guidance pass. All 24 tooling checks pass after the merge. The real-book browser flow also
passes import, reading, navigation, Trash and restore. All 12 native EPUB storage/offline cases pass after generating their existing
real-book corpus fixture; its packed Worker checks pass in Chromium, Firefox and
WebKit. The combined current schema passes `generate --check`, and migration
creation reports no pending schema change.

Earlier hosted runs at `e731f097` qualified the previous implementation; they do
not qualify this redesign. Run the current branch through the required hosted
Finance, Clipper and foundation workflows before merge. Coordinated pre-change
client upgrade and broader multi-device timing remain release qualification;
no production cutover is claimed.
