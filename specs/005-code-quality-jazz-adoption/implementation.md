# R17 implementation: Clipper AccountStore

Status: implementation and scoped qualification complete; unrelated baseline
annotation failure remains open in the validation record.

The user authorized implementation and tests together on 2026-11-24. Work is
isolated on `feat/clipper-indexeddb-account-store`, based on main 455b1ca.

## Ownership before effects

Web and popup workers construct DLF's IndexedDB AccountStore with one endpoint /
environment binding. The web/popup Window keeps the Jazz broker host, but no
longer reads or writes localStorage account selections. DLF owns bounded operation admission, atomic native
transactions and settlement. Jazz owns the opaque persisted representation.

The worker host keeps its existing drain → SDK close → AccountStore close →
broker close sequence. AccountStore close now returns its native void receipt;
it does not fabricate a MessagePort acknowledgment. Errors refuse clean closure.

The extension offscreen host must use the same store binding as the popup. Its
closure chart invokes DLF session close, admits store close only after a `closed`
session result, and reports closed only after store close resolves. Session or
store failure reports failed; reload continues to wait for this terminal result.
The existing readiness owner still drains application work before starting close.

## Cutover policy

Following the existing explicit no-migration requirement, and the user's request
to align with Finance, Clipper uses a fresh IndexedDB selection. No import,
localStorage fallback, dual write, cleanup or mixed-version coordination is added.
Legacy selections and Jazz replica data remain untouched. A user must restore or
sign in once to select an old account in the new store; subsequent restarts reuse
that selection. A fresh web profile still provisions a local device account;
the extension still requires explicit confirmed sign-in before capture.

This supersedes R17's tentative continuity/import investigation with the same
behavior already selected and implemented in Finance. Qualification uses only
disposable profiles; no real account data is opened, modified or reset.


## Replacement and verification

Removed the superseded scoped AccountStore, Window account-storage protocol,
Web Lock/write-custody owners, their obsolete tests and the historical unscoped
fixtures they alone exercised. Keep broker/generation storage and domain write
custody: their responsibilities are unchanged. No active source references to
the removed account-storage modules remain.

New coverage checks endpoint/environment binding, sanitized refusal before
native acquisition, SDK/store close ordering and failures, and a real native SDK
legacy selection in both old formats remaining unread/unchanged while the worker
opens a distinct IndexedDB identity. Existing worker/browser fixtures now use
the production binding. Credential assertions return booleans, never selection
contents or device keys.

Validation (Node 24.22.2 / pnpm 10.28.0):

| Check | Result |
| --- | --- |
| DLF packed IndexedDB/native browser suite | 60 passed across Chromium, Firefox and WebKit |
| Clipper unit suite | 1,004 passed |
| Clipper component suite | 34 passed |
| Worker browser suite | 31 passed, plus the added legacy cutover case passed separately |
| Native handover suite | 6 passed |
| Packaged Chromium extension suite | 12 passed, including restore, repeated teardown, offline capture and restart |
| Production offline suite / two shell builds | 12 passed; linked/existing/expired identities, two full offline restarts, local edits and reconciliation |
| Web end-to-end coverage | 70 passed across all top-level suites; one pre-existing annotation case fails identically on main |
| Type/Svelte/service-worker checks | Passed, zero errors or warnings |
| Lint, format, vendor verification, workspace links | Passed |

The initial sandbox browser launch restriction was resolved by running native
browser tests with the required execution access. The broader web suite exposed an unrelated pre-existing annotation failure,
reproduced on unchanged main; see [the validation record](validation.md). All other web suites passed with independent disposable backends, including the
remaining three annotation cases. The original all-web invocation remains red;
its baseline failure has not been hidden or its assertions weakened.

No application or library dependencies, Jazz data/schema, product wording or
Finance behavior changed. The review worktree remains on
`feat/clipper-indexeddb-account-store`. The user authorized a local commit on
2026-11-24; no publication or deployment is requested.
