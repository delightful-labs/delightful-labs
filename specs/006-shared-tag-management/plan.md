# Share tagging between Finance and Clipper

Status: approved and implemented locally, 2026-12-12. See [qualification](spec.md#verification-and-release-boundary) for remaining release checks. This plan supersedes the current PR's
app-owned tagging policies and name-based selection architecture. It preserves
independent app vocabularies and Finance's approved kind/category restrictions.
This is a tagging extraction and alignment, not a general application framework.

## One model

- A tag has a stable UUID, a name and an optional archive timestamp. Both apps
  generate new tag IDs independently of the name. Rename never changes an ID.
- Names use one normalization, comparison and new-name validation implementation.
  Use trimmed NFC display names, the existing pinned Unicode comparison, and the
  existing Clipper limit of 64 code points for new/renamed names in both apps.
  Existing longer Finance names remain readable and usable without truncation.
- All selections, assignments and filters carry tag IDs; names are display data.
  Inline creation returns the new tag ID before that ID is selected.
- Both apps use the same assignment shape: item ID, tag ID and desired `assigned`
  value, with an independent UUID for the relationship. Reuse the observed
  relationship on reassignment. Unassignment sets `assigned` to false.
  Finance's existing relationships migrate with `assigned = true`.
- Scope and target retain their native foreign-key relationships. Finance's kind
  selects the valid tag namespace; its optional category remains associated data.
  These fields do not select different identity, archive or assignment algorithms.

## Implementation order

### 1. Extract Finance's existing tagging into one feature owner

Create one small workspace package, `delightful-tags`, by moving existing tag
code and its tests. It owns the common schema fields, name rules, collision checks
and native create/rename/archive/restore/delete/assignment operations. Start from
Finance's UUID model and existing create/archive behavior; keep the useful shared
management UI already in DUI.

Keep this package independent of UI. DUI receives labels, records and callbacks;
its tag controls receive the shared comparison function from their consumer.
Use the existing Jazz and Local First APIs. No new third-party dependency, SDK
patch, tag-specific transaction owner or configurable workflow framework.

### 2. Give both apps the same operations

The common operations are create, rename, set archive status, delete and set item
assignment. Each uses the same validation and lifecycle rules:

- Reject an active name collision within the supplied scope/namespace.
- Archive preserves existing assignments and hides the tag from new choices.
- Restore refuses an active namesake. Deliberate name reuse creates a new UUID.
- Delete removes the tag and its assignments, never the tagged item.
- Assignment uses tag ID, checks scope and rejects a newly selected archived tag.

Each app supplies one small native binding: its tables, scope/target relationships,
permissions and Finance's extra fields. Bindings contain no duplicate tag policy.
The shared staging code accepts the transaction already owned by the caller.
Finance transaction saves must retain their atomic transaction-plus-tags write;
Clipper uses that same staging code through its existing Worker operation owner.

### 3. Use IDs throughout both interfaces

Extend the existing DUI TagInput to separate option IDs from display labels,
retaining its existing string API for unrelated consumers. Finance's transaction
form and Clipper's article picker use the ID API and the same selection rules.
Both apps use the existing TagManager for management. Keep only scope binding,
localization and Finance's kind/category fields in app components.

### 4. Preserve data and remove the replaced implementations

Keep all existing tag and relationship UUIDs, including old name-derived Clipper
UUIDs. They become ordinary opaque IDs. Stop deriving new IDs from names.
Migrate schema differences using native migrations; do not reset data or rewrite
existing relationships. Remove Clipper's legacy key field once its readers and
writers have switched; the shared comparison key is derived from the name.
Do not leave a second permanent tagging implementation for old records.

| Existing code | Replacement / deletion |
| --- | --- |
| Finance `schema/tags.ts`, `validation/tags.ts`, tag creation in `data/classification.ts` | Shared definitions and operations; retain only Finance fields/native relationships locally. |
| Finance tag collision branches in `machines/management/management.ts` | Call the shared rule; delete the local algorithm. |
| Finance name-based tag resolution in `independent-transaction-persistence.ts` | Stage selected tag IDs through the shared operation; delete archived-name/ambiguous-name reconstruction. |
| Finance tag-specific code in `management/tag-persistence.ts` | Bind the existing operation owner to the common operations. |
| Clipper `tagVocabularyId`, `tagIdentity` and name-based selection diff in `capture/tags.ts` | Shared UUID creation and ID-based selection. |
| Clipper name-reuse/occupied-ID branches and tag CRUD in `backend/jazz/organization.ts` | Common operations; retain the native table/scope binding. |
| Clipper tag-management rules in `capture/organization.ts` | Shared collision/archive/delete rules. |
| App picker components | Thin wrappers around the same ID-aware DUI control. |

Remove replaced code and move its relevant tests in the same change that switches
its callers. Do not add the shared implementation alongside working private copies.

### 5. Verify the shared feature and both bindings

Test the common rules once in the shared package: creation, normalized
name collision, rename preserving assignments, archive/restore, name reuse,
assignment/unassignment/reassignment, and deletion preserving the tagged item.
Keep small native binding checks and existing-data fixtures for Finance and
Clipper. Verify Finance's atomic transaction save and both apps' actual native permission boundaries separately.
Retain the existing Worker, offline, settlement and UI accessibility coverage;
do not recreate that infrastructure or duplicate its implementation tests.

## Completion criteria

Both apps import the same tagging operations and ID-based selection behavior.
Every app-owned tag algorithm in the deletion table is gone. Renaming a tag does
not require a name-to-identity recovery path. The native bindings contain only
relationships, access checks and approved domain fields. Common tests prove the
rules once; app tests verify native bindings and app-specific behavior. Review
handwritten additions and deletions separately from generated migration artifacts; moving existing behavior must remove its old
implementation.
