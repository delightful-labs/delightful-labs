# Shared tag management

Status: implementation qualified for review, 2026-12-02. The user selected the same tag
model and management behavior in Finance and Clipper, with independent tag lists.
The user also selected retaining Finance's type/category restrictions. Shared
behavior therefore has that explicit domain extension. The user subsequently
directed implementation to continue. Source changes and the additive Clipper
migration have passed current-source qualification; merge and broader release
qualification remain separate.

## Scope

A tag is a reusable label inside one app's existing ownership boundary. Finance
organizations and Clipper libraries retain separate vocabularies, records and
permissions. Creating, renaming or deleting a Finance tag never changes Clipper.
Sharing a contract does not mean sharing a database or application identity.

Align global management and item assignment together. A matching settings screen
would not fix different identity, duplicate or lifecycle rules underneath it.
Existing domain requirements remain effective. The Clipper global-management
backlog stays open until merge; the wider annotation/tag-results work is separate.

## Main-branch baseline and reviewed differences

| Concern | Finance today | Clipper today | Review direction |
| --- | --- | --- | --- |
| Owner | `organizationId`, membership and account permissions | `libraryId`, private library owner | Keep the actual owner relationships and authorization. These are real tenancy differences. |
| Label meaning | Required income/expense `kind`, optional same-kind `categoryId` | Plain label independent of article state | Reviewed with the user: retain Finance's restrictions. Do not add finance fields to Clipper just to match schemas. |
| Name matching | Trim and JavaScript lowercase | Trim, NFC and versioned Unicode default case folding | Use one comparison contract. Clipper already handles composed accents and `Straße`/`STRASSE`; Finance does not have equivalent matching. Preserve display spelling. |
| Name limits | Nonblank after trim, no tag-specific maximum | 1–64 Unicode code points after normalization, bounded raw input | Propose the existing Clipper limits in both. Existing Finance names require inspection before enforcing a tighter limit. |
| Identity | Inserted UUID, independent of name | UUID derived from library and normalized name | Require stable identity across rename. Clipper's name-derived lookup must be redesigned and qualified before adding rename. |
| Duplicates | Active names scoped to organization and transaction kind; archived names may be reused | One deterministic vocabulary ID per library and comparison key | Align the rules within each app's valid namespace: organization + kind in Finance, library in Clipper. Do not claim local preflight checks guarantee uniqueness between offline replicas. |
| Assignment | `transactionTags` joining transaction and tag | `documentTags` with desired `assigned` value | Preserve domain targets and native joins. Align idempotency, unassignment and scope checks; review whether the storage difference has a concurrency reason. |
| Global management | Create and archive, active/archived/all views | Inline creation and assignment, no global rename/delete UI | Propose the same create, rename, archive, restore and explicit delete operations in both. |
| History | Archive hides new choices and preserves historical uses | Vocabulary survives item unassignment and document Trash | Preserve these protections. Archive and delete need distinct semantics in both apps. |
| Inline control | DUI `TagInput`, default lowercase comparison | DUI `TagInput`, explicit full-fold comparison | Use the same comparison function for suggestions, admission and domain validation. |

Evidence: Finance's [schema](../../apps/finance/src/lib/schema/tags.ts),
[validation](../../apps/finance/src/lib/validation/tags.ts),
[name comparison](../../apps/finance/src/lib/domain/names.ts),
[management](../../apps/finance/src/lib/data/classification.ts),
[tag list](../../apps/finance/src/lib/components/classification/TagList.svelte) and
[transaction picker](../../apps/finance/src/lib/components/transactions/TransactionTagInput.svelte);
Clipper's [tag contract](../../apps/clipper/apps/web/src/lib/capture/tags.ts),
[native schema](../../apps/clipper/apps/web/src/lib/backend/jazz/schema.ts),
[writes](../../apps/clipper/apps/web/src/lib/backend/jazz/organization.ts) and
[picker](../../apps/clipper/apps/web/src/lib/integrations/ArticleTags.svelte).

## Finance classification decision

The current restrictions were deliberate, previously approved behavior, described
in [tag kinds](../../apps/finance/specs/001-finance-mvp/tag-kinds.md). Income and
expense can have separate same-name tags, inline creation inherits the selected
category, and settings and native permissions enforce kind/category consistency.
The category list counts directly associated tags. This is not merely unused
schema baggage, and it cannot be removed as incidental cleanup.

Decision: the user explicitly selected **Keep Finance's type/category
restrictions** after reviewing whether a label such as Vacation should cross
income and expense kinds. Retain the required immutable transaction kind,
optional matching category, inline category inheritance, typed suggestions and
native permission checks. Renaming a Finance tag does not change its kind or
category. Same-name tags of different kinds remain distinct and valid.

This is the reviewed domain extension to the common label contract. Finance's
management form and list retain type/category fields; Clipper has no corresponding
fields. Category counts remain Finance-specific. Do not remove these behaviors
under a shared-component refactor or describe the entire models as identical.

Aligning Unicode comparison still requires inspecting existing Finance names for
collisions within each kind, archived-name reuse and names exceeding the proposed
limit. Never silently merge or discard records. A data reset is not implied by
historical disposable-alpha authorizations.

## Proposed tag shape and identity

Logical shape for review; app-specific foreign-key names remain meaningful:

```text
Tag
  id                  stable UUID, unchanged by rename
  organizationId      Finance owner relationship
    OR libraryId      Clipper owner relationship
  name                trimmed NFC display spelling
  comparisonKey       versioned, locale-independent Unicode case-folded name
  archivedAt          optional archive marker

Finance extension
  kind                required expense or income; immutable
  categoryId          optional same-organization, same-kind category relationship
```

Jazz owns creation metadata and native deletion/history. Do not add redundant
creation timestamps, a custom edit journal or a generic owner/target JSON blob.
Whether `comparisonKey` is a persisted native transform or a validated field
must be established against the installed SDK before freezing the schema.

An assignment references the tag's stable ID and its actual domain target.
Finance uses transactions; Clipper uses Documents and, when implemented,
Highlights. Parent and child assignments are independent. Keep named native joins
and same-owner checks; no polymorphic cross-app assignment table is proposed.
Review assignment shape separately after the tag shape.

Rename changes the display name and comparison key while preserving tag ID and
all assignments, including history and Trash. A same-key spelling change is a
display edit. A different active tag with the requested key in the same namespace
causes a conflict; there is no automatic merge or new merge screen in this work.
Finance's namespace includes kind, so an income label does not collide with an
expense label.

Propose retaining Finance's existing archived-name reuse behavior in the common
contract: a new active tag has a new identity and never adopts archived history.
Restoring an archived tag whose name is already active causes a collision for
the user to resolve. Existing assignments retain their tag IDs; a name-only form
submission must not redirect archived assignments to a new active namesake.
Deletion is a separate operation. Prove native handling of concurrent
create/rename/delete, stale clients and deliberate name reuse before selecting a
storage strategy.
Changing Clipper to random IDs alone would lose its concurrent-create protection;
keeping name-derived IDs and just editing `name` would break its current lookup.

## Proposed common management behavior

- Provide a global tag list with name search and active/archived/all views.
- Create and select tags with the same validation and comparison rules. Inline
  creation and global creation use the same domain operation. Finance supplies
  the required kind and its existing optional category association; its picker
  admits only matching-kind tags.
- Rename globally without changing assignments or touching item content.
- Archive to prevent new assignments while preserving existing labels and filters
  on retained items. Restore the same tag identity to make it selectable again.
- Delete only through an explicit confirmed action that removes the label and
  its assignments. Never delete transactions, Documents, Highlights or Notes.
  Native deletion/retention must suppress stale assignments after reconnect.
- Distinguish removing a tag from one item from deleting it globally.
- Preserve drafts on validation, collision, permission or save failure. Show
  uncertain settlement without blindly issuing a second operation.

Reuse DUI presentation and accessible interaction in both apps. Add a supported
shared management component only where the two consumers demonstrate the same
contract. App Workers own policy, writes and workflow state; UI owns focus,
dialogs and input interaction. Existing i18next/Paraglide adapters retain their
app roles. Product wording, confirmation text and any new catalogs need review.

Pure name validation/comparison must have one supported shared implementation
and one conformance suite. Choose its package owner during implementation review;
do not import another app's private module, make DUI own persisted data, or turn
Local First into a universal domain schema.

## Workflow and implementation review

The app's current Worker attachment owns tag management and its subscriptions.
Commands carry the current owner scope and tag ID; desired assignments also carry
the target ID. Scope/access replacement invalidates admission. Navigation can
close presentation but cannot abandon an issued native transaction resource.

Model global operations as idle → assess current facts → ready/refused → issue
native change → settle → saved/rejected/uncertain. Readiness, ownership,
collision and lifecycle facts determine named guards. Native snapshot/write
checks must enforce the admitted invariant against changed facts. Reuse existing
transaction-resource and shutdown/drain owners. Reset/cancel before issue may
stop; cancellation after issue must retain settlement ownership. Retry reconciles
the original identity and result before another write.

The tag/assignment shapes above informed the implementation. Qualify the installed
native APIs and direct-write policies; application-only checks are insufficient.
Preserve the reviewed Finance classification extension throughout schema and UI changes.

## Prepared implementation

DUI exports `TagManager` and a Worker-safe `delightful-ui/tags` name-comparison
module. Both apps render the same search, archive filters, rename editor and
confirmed-delete interaction. Finance supplies its existing kind/category columns,
creation form and permission projection. Clipper exposes global management from
the library, with its own creation form. No cross-app vocabulary is introduced.

Finance reuses scoped forms and the native transaction owner for rename,
archive/restore and deletion of the tag plus assignments. Renaming changes only
the name. Worker-selected descriptors preserve archive feedback. Delete remains
owner/admin-only; a viewer has no mutation controls. Account and membership
permissions remain native app policy.

Clipper preserves existing vocabulary and membership UUIDs. Assignment now resolves
the current comparison key to the stored tag ID and reuses existing membership
IDs, so rename does not reassign content. New names retain deterministic creation
IDs. If a birth-name ID belongs to a renamed, archived or natively deleted tag,
deliberate reuse gets the current operation's separate UUID. Native deleted-row
queries distinguish reuse from resurrection. The additive migration introduces
only nullable `tags.archivedAt`; it does not rewrite existing IDs or reset data.
Its `from`/`to` witnesses contain only the affected tag table, including the native
library reference. Jazz generation verifies that this compact migration produces
the same application/schema/permissions artifacts as the original full-table stub.
The current snapshot remains the baseline for the next `migrations create`.
The superseded full snapshot is omitted: the pinned SDK derives its schema from
that baseline and the migration witnesses. `generate --check` verifies identical
historical/runtime artifacts, and `migrations create` reports no pending change.
Global deletion removes observed assignments and the vocabulary in one native
transaction; native tag existence checks reject later stale assignments. Selected
filters follow the stable ID when a name changes.

Name reuse also preserves membership identity. A name-derived membership UUID may
still belong to a renamed or archived tag, or to a natively deleted assignment.
Resolve an existing live membership by the selected tag's stable ID first; when
the name-derived UUID is occupied, a new assignment uses the admitted operation's
separate UUID. Reading native membership tombstones prevents resurrection. This
keeps assigning a newly created Work tag from overwriting a retained assignment
whose Work tag was renamed Travel. Native regression cases cover reuse after
rename, archive and deletion, including subsequent unassignment/reassignment.
Finance admits a new assignment to the active namesake even when an archived
record has the same comparison key. Editing an existing transaction instead
retains its original archived tag ID; name reuse never moves that history.

Both apps use the shared name comparison and display-name normalizer. Finance
uses one kind-scoped collision rule for admission and transaction checks. Its tag
form requires the transaction persistence implementation; the former archive-only
fallback and data helper have been removed. The existing Finance persistence owner
handles access observations directly, without a tag-specific forwarding actor.
Both tag adapters now use the existing shared native transaction workflow directly.
The two additional tag domain statecharts are removed. Its staging callback receives
the same records that passed assessment; app code supplies only scoped reads,
eligibility and native mutations. DUI reuses its RadioGroup/RadioItem for filtering.

Each app checks collisions in its existing ownership namespace. Local mergeable
transactions do not establish global uniqueness across disconnected replicas;
concurrent conflicting renames or reuse can produce multiple identities. They
remain visible and recoverable rather than being silently merged. Clipper inline
assignment refuses an ambiguous active name; Finance retains its corresponding
ambiguous-name guard. Stronger native uniqueness remains an SDK qualification
question, not a custom name registry added by this change.

One compatibility difference is retained explicitly: Clipper keeps its accepted
64-code-point/raw-input limits. Finance still accepts its existing longer labels;
tightening its persisted validation would make existing rows unreadable. Both
now use the same Unicode name comparison. A uniform new-name limit needs a
separate read/write compatibility decision and data inventory; this change does
not silently truncate or invalidate Finance labels.

## Delivery and acceptance

- [x] Confirm shared model/behavior and independent app vocabularies.
- [x] Compare existing models, settings, pickers and native write boundaries.
- [x] Review Finance's tag kind/category difference with the user: retain it as an explicit domain extension.
- [x] Record tag and assignment shapes and the native concurrency policy.
- [x] Prepare the additive archive migration without rewriting or merging existing data.
- [x] Implement shared comparison and management presentation with app-owned policies.
- [x] Complete direct native permission and current application/browser regression qualification in hosted CI.
- [ ] Qualify both apps against the same behavior cases: Unicode equivalents,
  blank/overlong names, duplicate create, spelling-only rename, collision,
  assignment retention across rename/archive/restore, explicit deletion without
  content loss, offline restart and reconnect, concurrent operations and scope loss.
- [x] Retain separate native permission tests for Finance membership/account
  access and Clipper private-library/parent ownership. Shared tests cannot replace
  these distinct authorization boundaries.

## Verification

The 2026-12-11 consolidation passed local checks: Finance's 1,939 unit/native
cases; Clipper's 1,000 unit/native and 34 component cases; Local First's 1,378
cases and complete package-consumer qualification; and both TagManager Chromium
scenarios. Finance, Clipper web/extension, UI and Local First type checks pass.
Jazz generation remains unchanged after minimizing the migration witnesses and
omitting the redundant old snapshot. Migration creation reports no pending change.
These local results do not replace hosted or broader release qualification.

Historical qualification before the consolidation: the implementation at
`7f7cc05f4822d51ff860d16155ea7f00fa059f7a` passed all
required hosted workflows:

- [Finance qualification](https://github.com/delightful-labs/delightful-labs/actions/runs/46916074813):
  types, 1,938 unit/native tests, the complete browser shards, PWA, restore
  recovery and feature-flag checks. The direct tag-deletion case preserves the
  transaction while removing its tag assignments and retains administrator-only deletion.
- [Clipper qualification](https://github.com/delightful-labs/delightful-labs/actions/runs/46916074852):
  native/unit/component checks, builds, web, packaged extension, Worker, offline
  and sample-data suites. Tag cases cover stable IDs through rename, archive and
  restore, collision refusal, assignment cleanup and stale-removal protection.
- [Foundation checks](https://github.com/delightful-labs/delightful-labs/actions/runs/46916074973):
  UI, Local First/consumer/backup checks and workspace verification. All 201
  Storybook browser cases pass, including both new management scenarios and
  return-focus/empty-vocabulary behavior.

The final record update changes documentation only. Local guidance/link checks
pass. Local native listeners and Chromium launch are blocked by the execution
environment; hosted native/browser results supply those proofs.

These results qualify current-source behavior, not every multi-device timing or
compatibility with pre-change app builds. The broader matrix above and coordinated
client-upgrade qualification remain release work; no production cutover is claimed.

Bulk item actions, automatic tag merging, cross-app synchronization and public
Margin tag publication are outside this review. Clipper organizational tags
remain private under its accepted publication policy.
