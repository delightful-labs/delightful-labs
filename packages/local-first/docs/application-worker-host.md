# Native application Worker hosts

`worker/application-host/workflow` exports `createApplicationWorkerHost<Request,
Reply>`. Its public types live in `worker/application-host/contracts`. It owns one
Window's application Worker and native transport lifetime. Application schemas,
session/workspace owners, command admission, pending domain work and close receipt
meaning remain with the consumer.

The host binds the app's Worker factory and initialization envelope, registers
native resources immediately, posts initialization once, and admits SEND while
attached. Configure uses `channel()` for owned MessageChannels, `own()` for broker
and Window listener disposers, and `post()` to route native observations back
through the chart's admission. A failed initialization or command post is never
replayed and never permits automatic Worker termination.

An app-supplied classifier decodes its trusted worker protocol. Data messages are
suppressed after detach, fault or shutdown; control envelopes remain usable for
actual late closure and acknowledged provider navigation. The selected native
message handler may return `{ kind: 'closed' }` after completing an existing
acknowledged navigation/reload command. It must not manufacture session closure
from a timer, cancellation or a stopped actor. No shared command schema is imposed.

Transferred private ports stay in native custody until successful handler return.
Classifiers list every accepted port; extra/unaccepted ports are closed and the
envelope faults the host. Secret-bearing responses stay off the host snapshot and
streaming view contracts. Finite private requests can continue using the existing
worker request/channel contracts; this streaming host does not invent per-command
acknowledgements or retry unknown effects.

A genuine app-close receipt selects native release. Every registered disposer is
attempted; release failure is distinct from app/session closure and cannot produce
a clean `closed` output. Partial acquisition before initialization can be released
without a session-close receipt. A failed close post retains its listener and is
not repeated by another SHUTDOWN command. Caller-owned deadlines may report an
overdue condition while the original host continues waiting for actual closure.

`retainDetached` is a total native custody transfer into the containing Window
host's lifetime. On forced stop or failed disposal, it receives the exact Worker,
ports, disposal errors and a native disposal capability. The recipient must first
establish closure before using that capability. It is not an automatic recovery
operation, a global session registry or permission to replay posted commands.
Observation callbacks (`failed`, `closed`, custody transfer) must be total native
boundary callbacks. Domain operations never belong in them.

Qualification includes packed exports, the public consumer fixture, focused
native-resource tests, and both apps' actual Worker/browser campaigns. Consult the
active combined review ledger for the exact implementation tree and results.

An optional SEND `settle` observer receives `posted`, `unknown` or `refused`.
`refused` means the chart did not issue that command; `unknown` means its native
post threw and must not be replayed as though it had never happened. It is a
native synchronous post receipt, not domain acknowledgement or durability. This
allows a private query caller to close its own unclaimed reply ports on failure.

A classifier may return normalized `data` from its app's canonical decoder, so
validation runs once before dispatch and both data/control handlers receive the
validated representation. The public `accepts-posts` tag identifies active native
post admission; it is distinct from application readiness. A terminal
`unavailable` output means acquisition failed and its partial native resources
were released before initialization; consumers can finish that failed attachment
without inventing a session-close receipt.

The Worker factory receives acquisition custody before adapter setup. Call
`acquisition.worker(new Worker(...))` immediately and register extra private ports
with `acquisition.port(port)` before a fallible bootstrap post. Native callbacks
use `acquisition.own(disposer)`. A factory that throws before returning then still
has an explicit native owner. Its optional returned `release` is a post-close
native callback: it runs after genuine domain closure and successful registered
cleanup/Worker termination, and is skipped on pre-initialization acquisition
failure. This keeps extension Window-close effects separate from partial cleanup.
