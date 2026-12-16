# Workspace deletion

## Scope and decisions

The user requested workspace removal in Finance using shared Local First code
that Clipper can adopt later. The user selected deletion first; archive remains
a separate future operation. Clipper UI and production data changes are outside
this implementation.

Policy: only the workspace owner can delete it. Deletion applies to the
workspace and its related Finance records, rather than leaving a membership or
hiding an item from the current device. Deleting the final workspace returns to
the workspace chooser; it must not trigger automatic replacement initialization.

Deletion requires an authority connection. It is disabled when the host observes
offline state. Both the authoritative graph read and the write confirmation have
a 30-second bound. A timed-out issued write remains unresolved, not rolled back
or automatically replayed.

Implementation and testing were explicitly authorized by the user on 2026-12-15.
The user requested reuse of existing copy and approved the generic confirmation
under status messages, removing the phrase “and all its data.”

## Existing boundaries

- Local First exports workspace selection, creation, naming and transaction
  lifecycle contracts. Extend these foundations rather than fork an app workflow.
- Finance's production owner is `machines/runtime/worker-application.ts`, with
  operation children in `worker-forms.ts` and native capabilities in
  `runtime/worker/binding.ts`. The older selection attachment is not the running
  application integration point.
- Finance `permissions.ts` currently sets `organizations.delete` to false.
  Several child tables also deliberately forbid deletion. Enabling only the
  root delete would neither delete the child graph nor establish safe cascading.
- Workspace settings live at `routes/settings/workspace/+page.svelte`.
- Profile `initialWorkspaceId` is initialization provenance, not active selection.
  Removing its target cannot be interpreted as permission to bootstrap again.

## Shared operation design

One fixed request includes operation identity, workspace identity and an opaque
consumer scope binding. The worker host owns the operation through settlement.
Local First owns confirmation/admission, interruption, transaction lifetime and
typed outcomes. Consumer capabilities own role/schema policy, related-record
queries, staged deletes and native resource draining.

| State | Responsibility | Outcome / interruption |
| --- | --- | --- |
| Confirming | Retain exact target and await explicit user intent. | Cancel without mutation; scope replacement invalidates confirmation. |
| Assessing | Evaluate current identity, target and owner evidence. | Refuse unavailable/unauthorized/stale requests before effects. |
| Draining | Withdraw admission and await financial/provider operation cleanup. | Never treat actor stop as cleanup evidence. |
| Loading authority data | Load the complete selected scopes before opening either transaction. | Refuse/timeout/cancel before acquisition; do not infer completeness from a partial replica. |
| Recording intent | Confirm an owner-only deletion marker in a first transaction. | Preserve uncertain intent; never claim that the workspace was already deleted. |
| Reading | Acquire a separate transaction and reread the authority graph and current access. | Read failure or cancellation rolls back before writes. |
| Staging | Delete the selected graph and root within the same transaction. | Recheck scope/authority invariants at the write boundary. |
| Committing | Retain the exact transaction receipt. | Cancellation/shutdown drains issued effects, without implying rollback. |
| Settling | Observe the receipt's actual persistence/authority outcome. | Preserve uncertain settlement; do not blindly repeat deletion. |
| Completing | Report typed result and release resources. | Navigate after success; navigation retry does not repeat deletion. |

The existing Local First transaction lifetime is extracted into `transaction.ts`.
Creation retains its public API through a small adapter. Deletion composes the
same lifetime twice, for intent and graph removal, with confirmed settlement.
Do not generalize naming into deletion or introduce archive flags without an
archive requirement. Shared code has no Finance table names, roles or currencies.
Presentation receives a bounded view and callbacks, with worker-owned decisions.

## Storage design at the initial qualification baseline

The initial qualification baseline pins Jazz `2.0.0-alpha.67`; current-main compatibility remains pending as recorded in `implementation.md`. Its installed declarations expose row-ID deletion,
explicit transactions, remote reads and authority-confirmed serializable receipts;
the inspected delete options expose no cascade option. Local enumeration alone
cannot establish a complete graph when the replica is partial. The adapter first loads
the selected authority scopes through `Db`, then rereads those scopes locally
inside an explicit serializable transaction, whose read set is validated at commit. The confirmed
intent blocks ordinary writes and enables owner-only removal of system records;
it does not weaken their ordinary editing protections. Graph removal rereads
after intent confirmation. Files referencing another workspace are refused.
Native deletion/permission suites and the browser confirmation/reload test pass
after the permissions update. Ordered transaction reads resolve the alpha.67
browser-worker wait observed with concurrent reads. No SDK patch was added.

Graph inventory includes organization members, accounts and account memberships,
categories, tags, transactions and transfer links, checks, attachments and file
parts/uploads, batches/templates, provider connections/account links, sync
attempts/results and restore-operation/source-file records. Inspect every schema
and permission rule before implementing the delete batch. Preserve profiles and
identity/authentication data and all other workspaces.

## Approved wording and reuse

- Action and confirm button: existing `actions.delete_subject` with localized
  `nouns.workspace` (one).
- Confirmation: new `status.confirm_delete_name`, input `{name}`:
  `Delete {name}? This cannot be undone.`
- Dismissal: existing `actions.cancel`.
- Success: existing `status.removed_subject_name`.
- Failure, pending, uncertainty and navigation failure: existing form/error messages.

No other catalog keys or wording were added. The confirmation dialog accepts
caller-localized text, including Clipper's i18next output.

## Review and verification

The shared package and Finance/Clipper consumer checks pass. Shared lifecycle and
Finance host tests cover the implementation; see `implementation.md` for commands
and the explicit native/browser verification limit.

Affected coverage: shared operation admission, refusal, cancellation before and
after commit, shutdown and uncertain settlement; native atomic deletion and
permission enforcement for owner/admin/member/viewer; related graph preservation
across other workspaces; stale worker commands and A → B → A selection; final
workspace removal without bootstrap; confirmation keyboard/focus behavior;
restart/reconciliation and partial replicas. Build shared public exports and
check Finance and Clipper consumers after implementation approval.
