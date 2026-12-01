# Historical Finance SDK/session integration evidence

The maintained [migration task record](worker-migration-tasks.md) contains the
shared migration/checkpoint history. Current code/qualification starts at the
[runtime index](README.md), not the dated candidate backlog.
The original complete resource record remains in
[Git](https://github.com/delightful-labs/delightful-labs/blob/e295804c/apps/finance/specs/013-local-first-startup/worker-session-resource-decision.md).

## Additional integration evidence — November 18

The production integration reuses fixed profile-name/avatar and workspace-settings form children
inside the existing SDK group. Correlated profile/workspace query actors publish facts into the
same Root observation boundary; neither page constructs a database, subscription or form actor.
The existing additional-workspace creation owner retains its IndexedDB attempt journal and native
settlement, bound to the initialized profile and identity. Group close waits for those receipts
alongside account/transaction/classification writes. File selections cross as native Files; private
image processing uses Pica's published OffscreenCanvas support in the application worker, while
cropping controls and browser download/WebAuthn effects stay with their native UI resources.
The identical create/edit/classification form command shapes are consolidated into one typed form
intent schema; domain validation remains with each existing scoped form, not a generic RPC service.
No tests are being run during this implementation batch, at the user's request.

Overview filtering, transfer suppression, exact bigint category totals, grouping and pagination
move into the worker using the existing financial helpers. UI receives one bounded transaction
page and exact totals; chart geometry alone converts values for the plotting library. Date-picker
presets, colors, localization and the existing per-tab sessionStorage of form-control preferences
remain narrow UI concerns. That preference adapter contains no financial rows or aggregation and
preserves existing tab-only behavior without adding a persistence framework or migration.

The SDK group invokes the existing transfer mutation owner through a small Finance-specific
scope chart. Its states admit one bound scope, drain that scope on replacement, bind only the
latest observation after a released receipt, and drain before shutdown. Existing create/edit
request children still wait for native operation results. Correlated request scopes prevent old
A requests after A → B → A; unresolved settlement fails the group rather than acknowledging clean
closure. This composes the existing native mutation/drain protocol without copying transfer
persistence or the old application-readiness resource registry. Diagnostic write tracking is
optional: the worker retains the ordinary mutation-rejection notice instead of copying the old
64-entry ID list used only to choose two identical UI messages.

Transaction attachments are captured with the validated submit intent, rather than fetched later
from changing component state. The submission chart strips this transient field before native
financial validation/persistence and retains the File batch for its existing attachment child.
Image crop gestures, focus and preview painting remain UI interaction; the pixel transformation
runs in a dedicated native compute worker. Saved-image database hydration and replacement stay in
the SDK worker, with a private MessagePort to the same native UI editor for user interaction.

### Final application parity review (November 18)

The application root now creates the single worker client. Startup and retry
notices render outside the gated route snippet. Window retains DOM/navigation,
WebAuthn, native image-editor UI and PWA update consent; the worker retains the
SDK, bank, financial workflows, validation and bounded projections.

Optional fake-data setup retains the existing `workspaceFakeData` chart and flag.
Its worker attachment waits for initialization's admitted workspace, invokes that
chart once, and forwards shutdown while waiting for its native terminal result.
Confirmed/not-started results release the attachment; unresolved settlement fails
the forms drain. Optional seeding never blocks normal workspace readiness.

Browser fixtures use statically registered operations in the actual app worker,
observing the real session opened by our shared native session adapter only in
the disposable E2E configuration. They never alias or replace the SDK module.
They do not recreate a Window SDK, alter production protocols or
create a second app session. DOM/navigation/WebAuthn fixture controls stay in
Window. Existing assertions and real-write holding controls are retained.

Verification remains paused at the user's request until the complete code and
fixture batch is finished. Earlier checkpoint results do not qualify this batch.

The first native verification batch exposed alpha.67's enumerable `session.db`
getter to XState's development context freezing in Clipper's retained startup
registry. The registry now owns a callable SDK resource, keeping the SDK facade
inside that closure; Clipper unwraps it at its single Jazz binding. The existing
acquisition chart still owns admission, retries and attachment lifetime. Finance's
session-runtime adapter already retains its facade privately. No SDK facade is
frozen, patched, copied or reconstructed, and no SDK getter is read by inspection.

### Native alpha.67 final integration qualification repairs

The current loader's delete admission rejects the isolated historical fixture's
atomic marker-clear plus delete predicate. Keep that denial and atomic rollback
assertion, plus the existing accepted two-step unlink coverage. Do not relax the
fixture's delete condition or alter Finance's production permissions to hide the
version behavior. The production unlink workflow has separate native coverage.

Worker-reachable public flags now use Vite's native `import.meta.env` with the
explicit `PUBLIC_` prefix alongside `VITE_`; the standalone worker build can fully
resolve these flags without SvelteKit virtual environment modules. No private
server environment is exposed. Image owner tests replace the browser transport
only and retain the actual pixel implementation; native browser coverage must
still verify the separate render worker and its cancellation/disposal.

The user selected native SvelteKit URL updates for ledger filter controls. Each
control sends just its edited fields; Window merges those fields into its current
URL, uses native shallow replacement, then reports the URL to the worker actor.
The former worker-led filter navigation branch is removed. Controls bind native
URL state while financial filtering and projections remain worker-owned. The
current SvelteKit release exposes shallow URLs through `page.shallow.url` and
supports `goto(..., { shallow: true, replace: true })`; use those APIs instead of
deprecated history wrappers. Existing strict scopes on financial commands remain.

Pica 10.0.3's ImageBitmap orientation fallback calls `createCanvas` without an
OffscreenCanvas preference and attempts DOM canvas creation in workers. The image
resize leaf now draws the decoded bitmap to a native OffscreenCanvas and passes
that supported canvas input to Pica, releasing the scratch canvas after settlement.
No Pica or SDK patch is added. The current repair batch also prevents incoming tag
DTOs from emitting synthetic user edits that clear form validation/save feedback.
These repairs await the final code-complete verification batch.
