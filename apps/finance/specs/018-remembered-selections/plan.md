# Selection and preference ownership refactor

## Recommendation

Keep workspace routing in its existing machine. Introduce one application-owned
preferences subtree for remembered workspace, account filters, and account
ordering. Reuse one record-persistence lifecycle and one native IndexedDB adapter
across these preferences. Remove the order-specific persistence wrapper after
its replacement is qualified. Keep Finance policy in Finance.

Use typed preference records as the durable format, with XState owning load,
change, save, failure, and drain transitions. Do not checkpoint the running
Finance application or persist an editor's transient editing state.

## Source evidence

Inspected at repository `e7b8f5e7`; no application tests were run for this plan.
Paths below are relative to `apps/finance/src/lib/`.

| Current code                                           | Responsibility and implication                                                                                                                                                                                                                                |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `machines/workspaces/workspace-navigation.ts`          | Already owns explicit scope, legacy-detail resolution, profile default, stable-ID fallback, navigation and its shutdown. Add a remembered candidate here rather than a second startup router.                                                                 |
| `domain/workspace-routes.ts`                           | Distinguishes absent from malformed explicit scope. Reuse these helpers and switching behavior.                                                                                                                                                               |
| `machines/runtime/worker-application.ts`               | Holds `selectedAccountIds`, admits scoped commands, resets filters at several scope/session transitions, and supplies selection to ledger/overview/transfers/forms. Move filter decisions to one owner and project one reported value to these consumers.     |
| `filters/finance-filters.ts`                           | `toggleSelectedAccount` owns the existing all/none/subset transformation. Retain this pure helper.                                                                                                                                                            |
| `machines/accounts/account-order.ts`                   | Pure order editor and ordering projection; retain its move guards and interaction states.                                                                                                                                                                     |
| `machines/accounts/account-order-persistence.ts`       | Already implements load, serialized/coalesced writes, scoped observations, storage failure, and shutdown drain. Extract this lifecycle instead of cloning it for selection. Its current key equality is insufficient as the sole A → B → A correlation check. |
| `runtime/worker/account-order-store.ts`                | Native IndexedDB adapter already acknowledges transaction completion and closes connections. Generalize this leaf and preserve existing order records.                                                                                                        |
| `machines/runtime/worker-forms.ts`                     | Currently owns order persistence and workspace navigation alongside forms. Move preference/order ownership out; retain navigation ownership here initially and preserve its reports/drain protocol.                                                           |
| `runtime/worker/application.worker.ts`                 | Actual worker host supplies namespaced storage. Replace the order-only dependency with preferences storage here.                                                                                                                                              |
| `runtime/worker/account-store.ts`                      | Stores Jazz login/account-manager selection, not financial-account checkbox filters. Reuse its namespace binding, never its SDK payload/database.                                                                                                             |
| `routes/+layout.svelte` and `runtime/worker/client.ts` | Forward observed routes and perform native navigation. Keep these narrow; no Window storage mirror or second selection policy.                                                                                                                                |

Local First's workspace selection machine owns capability/lease and drain
semantics, not Finance's URL default choice or UI preferences. Inspection found
no matching general UI-preference persistence export. This refactor starts inside
Finance; a shared-package extraction needs another concrete consumer and separate
qualification, not a speculative preferences framework.

## Native XState persistence decision

Installed `xstate@6.0.0-beta.1` documents `getPersistedSnapshot()` and the public
`restoreActor`/`snapshotSchema` exports from `xstate/persist`. The installed
`docs/index.md`, `docs/agents.md`, `docs/persistence.md`, and stability manifest
were inspected. These APIs are real options; XState still needs an application
storage adapter and scope/version policy.

The current order persistence actor contains live dependencies and an invoked
editor; the application actor also contains SDK/session resources, callbacks,
operation references and navigation state. Neither is a suitable checkpoint.
Snapshotting just a new pure preferences actor would be possible, but adds a
restoration boundary while leaving scoped reads/writes/drains necessary anyway.

For this feature, persisting the small preference values through the common
XState lifecycle is the recommended design. It decouples the durable contract
from actor topology and restores through current policy. Do not handcraft XState
snapshots, strip arbitrary context fields from them, use internal restore APIs,
or introduce dependency patches. If implementation demonstrates that a pure
actor checkpoint removes machinery, document that concrete simplification before
changing this decision; native snapshots alone are not a goal.

## Ownership and contracts

| Owner                                                                | Owns                                                                                              | Receives / reports                                                                                                                                                                         |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Worker application                                                   | Session scope, current observed route, command admission, financial/resource shutdown             | Forwards admitted commands and immutable observations; consumes bounded preference reports                                                                                                 |
| Preferences subtree, fixed child of application                      | Identity-bound preference records, account-filter transformation, order editor, durable revisions | Receives scope/catalog/access observations and admitted filter/order intents; reports selected IDs, order view, remembered workspace load outcome, persistence outcome, and closed receipt |
| Workspace navigation, existing owner                                 | Chooses and activates workspace through existing navigation                                       | Receives remembered candidate with load outcome and binding; reports successful scoped activation                                                                                          |
| Shared record-persistence machine, fixed instances under preferences | Read/write ordering, per-binding revisions, failure and drain                                     | Receives decoded defaults, storage leaves and selected values; reports value and actual settlement                                                                                         |
| IndexedDB adapter                                                    | One selected native read/write transaction and native cleanup                                     | Returns decoded read outcome or committed/failed write receipt; chooses no Finance policy                                                                                                  |
| Order editor, under preferences                                      | Edit/done/move guards and current ordered view                                                    | Reports accepted order revision; no persistence or authorization decisions                                                                                                                 |

The application may retain a bounded reported selection as a projection for its
existing selectors. It must not independently toggle, reset, restore, or persist
that projection. Scope withdrawal invalidates the report immediately. All current
consumers (including sample generation and transaction defaults) use that same
reported selection. Do not copy entire child snapshots into application context.

Navigation stays in the existing forms subtree for this change to avoid reopening
unrelated navigation/financial ownership. The application forwards preference
observations to it through the existing bridge. A later move is justified only
by a concrete lifetime conflict found during implementation.

## Durable records and storage

Use three independent key kinds:

- Last activated workspace: namespace + identity → workspace UUID.
- Account filter: namespace + identity + workspace → `null` or UUID array.
- Account order: namespace + identity + workspace → ordered UUID array.

Build all bindings in one contract module. The namespace uses the current
registry/scope/environment binding. An incarnation token and monotonic revision
correlate asynchronous work in memory; they are not saved as identity. Stored
values contain no names, translated labels, balances, session handles or secrets.

Keep the existing `delightful-finance-preferences` database, version 1 and
`account-order` object store. Preserve the exact order key
`JSON.stringify([namespace, JSON.stringify([identityId, workspaceId])])` and its
UUID-array value. New preference keys use distinct tuple shapes such as
`[namespace, 'last-workspace', identityId]` and
`[namespace, 'account-filter', identityId, workspaceId]`; these cannot collide
with the two-element order key. New values have a versioned envelope and runtime
schema. The historical object-store name is internal; retaining it avoids an
otherwise unnecessary database migration. One typed native adapter handles the
three record kinds and selects their codecs/keys explicitly.

Keep unrelated preferences in separate keys so concurrent tabs cannot overwrite
an entire stale aggregate. Same-key writes use last native transaction commit
wins. Open tabs retain their current selections; no BroadcastChannel, storage
event synchronization, global bus, or Jazz schema change is needed.

Missing/invalid/unsupported-version records use defaults in memory. Do not delete
or overwrite them merely by reading. Write only an accepted current preference
change or successful workspace activation, and skip unchanged values;
initialization is not a change.
Preserve the order array format and existing values without dual writes/imports.

## Workspace selection flow

1. Load the identity's last-workspace preference alongside existing startup work.
2. Explicit scope, identity pages and legacy transaction resolution follow the
   existing navigation branches without waiting for optional preferences.
3. For ordinary unscoped entry, wait for the preference read to settle and for
   existing locally available workspace facts. If the candidate is in the
   accessible catalog, choose it; otherwise use the existing default resolution.
   A failed storage read counts as settled and must not block Finance.
4. The navigation machine uses the existing URL builder and navigation adapter.
   It publishes an activated workspace only after the destination route is
   observed with ready access under the same identity/binding/generation.
5. Preferences persist that activated workspace. A SELECT request, denied route,
   failed navigation, or obsolete completion cannot change the remembered value.

Preserve `/settings/workspace`, login/account pages, empty catalogs and
creation/restoration redirects. A loading/partial catalog is not proof that the
remembered workspace was deleted. Do not permanently clear its record on that
observation. A successful fallback activation can replace the last-used hint.

## Account filter and order flow

Bind workspace preference reads as soon as identity and workspace are known;
expose them only once the current access/catalog observations allow their use.
Pending preferences use the existing loading presentation rather than publishing
all-account totals. Order loading must not prevent filter readiness, nor vice
versa: independent records use instances of the same persistence lifecycle.

While a filter read is unresolved, disable individual-account toggles; they
need the restored baseline. A full all/none replacement can be admitted because
it has complete intent independent of that baseline. Order moves wait for the
order read to settle. No commands are silently queued for later reinterpretation.

Admitted checkbox events go to the preference owner. It invokes the existing
pure toggle transformation over currently readable active accounts and publishes
one changed selection. The application resets list pagination through its
existing route logic on accepted user changes. Restoring a filter does not reset
an explicit URL's page merely because preferences loaded.

Keep durable intent distinct from effective selection: intersect explicit IDs
with the current readable active account observations for presentation/queries.
Do not rewrite stored subsets or order arrays when rows disappear from an
incomplete observation. `null` remains all; `[]` remains none. Authorization and
query ownership continue to govern what records are available.

Use the existing order editor and `orderAccounts` projection. Persist accepted
move results through the same record owner; never persist edit mode. Existing
order commands and filter commands feed independent preference values.

## Persistence statechart and lifetime

The shared machine is parameterized only by the typed record contract and I/O
leaves, not Finance-specific selection policy. It has these meaningful states:

| State         | Behavior / exits                                                                                                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `waiting`     | No bound scope. Bind starts `reading`; shutdown finishes.                                                                                                                                                                                        |
| `reading`     | Own one read and its binding/revision. Completion validates the admitted incarnation. Current user intent takes precedence over loaded data. A replacement scope withdraws reports and retains the native receipt until settled.                 |
| `ready`       | Publish loaded/default/current value. Accepted changes publish immediately and start `saving`.                                                                                                                                                   |
| `saving`      | Own one immutable write request. Coalesce later accepted changes to the latest revision; after settlement issue only the latest still-unsaved value for that same bound incarnation. Never cancel/reenter a pending write merely to debounce it. |
| `unavailable` | Storage failure; keep accepted in-memory choices usable. No automatic retry loop or new UI. A subsequent explicit change may attempt its selected write; a new binding gets its own read.                                                        |
| `draining`    | Refuse new changes. Settle issued work and the latest accepted queued revision for the retiring binding, then release native resources. Failure reports a failed persistence outcome instead of a successful save.                               |
| `closed`      | Terminal receipt; no further I/O.                                                                                                                                                                                                                |

Scope replacement uses the drain protocol before admitting the next binding;
it immediately withdraws the old published scope. A → B → A receives distinct
incarnations, so key equality never makes an old A completion current. While
draining, keep only the latest requested next scope; ignore obsolete catalog
reports. After closure a late callback cannot restart any actor.

Reading may retain an accepted complete user replacement while the I/O settles. A loaded
value cannot overwrite a newer intent revision. No mutation is admitted from an
old UI command scope. Queue only records of admitted preference values, never
commands that would need replaying against a different scope.

Invoke leaves perform a single selected read or write. The native adapter issues
IndexedDB commands within the active transaction, acknowledges at transaction
completion, handles blocked opens/errors/abort, and closes connections on all
settled paths. It must not acquire an SDK/session or restart actors. Application
shutdown includes the preference subtree's terminal receipt before closing its
host; retain existing financial drains independently. An unknown write outcome
is reported as unknown and is not blindly replayed; a later explicit user choice
is a new revision. Abrupt worker/browser loss
still has only the native transaction's commit/abort guarantee.

## Replacement and scope boundaries

Delete `account-order-persistence.ts` after adoption; move its behavioral coverage
to the common record owner and order integration. Rename/generalize
`account-order-store.ts` rather than leaving a second IDB implementation. Remove
order-storage types/dependencies and order lifecycle/report/close plumbing from
`worker-forms.ts`; replace them with the application-owned preferences projection.
Keep the editor and its pure helpers. Remove direct filter mutations and repeated
reset policy from `worker-application.ts`; retain immediate scoped withdrawal and
the existing command admission/navigation effects.

No new dependencies, UI copy, styling, financial schemas, account-manager storage
changes, cross-app framework, deployment, or commits are part of this plan.
Implementation touches several integration contracts, so follow the staged
review batches in [tasks.md](tasks.md) rather than one broad rewrite.
