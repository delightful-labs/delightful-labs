# Finance and Clipper alignment opportunities

**Reviewed**: 2026-11-24  
**Baseline**: `455b1ca4dec38b6413d191e8596117538ce958b4`  
**Status**: Source-backed recommendations; no application changes

## Existing convergence

Both applications already use Local First's session runtime and Jazz runtime
adapter, native AT Protocol authentication integration, Jazz worker broker,
workspace initialization/startup, workspace selection/resource leases, and some
bound observation lifecycles. Finance's scoped forms also delegate to Local
First, and Clipper's domain transactions already use its transaction owner.

The shared-workspaces spec on this baseline records adoption in both apps, not
an unstarted extraction. Keep remaining workspace qualification in that spec.
Do not add a second session, workspace supervisor, or universal data facade to
make the application entry points look alike.

## Priority 1 / R17 — Converge account-store ownership

R17 is now implemented; [the implementation record](implementation.md) documents
Finance-aligned no-migration behavior and qualification. The findings below
describe the reviewed baseline before that change.

Finance's `src/lib/runtime/worker/account-store.ts` is a small binding to
`createIndexedDbAccountStore` from Local First. It derives the SDK account-registry
key and supplies an application-specific database/environment namespace.

Clipper's `apps/web/src/lib/runtime/worker/serve-application.ts` still constructs
`createScopedWorkerAccountStore` over Window storage RPC. This pulls in
`scoped-account-store.ts`, `account-write-custody.ts`, `scoped-storage-channel.ts`,
and native lock/write/close coordination. Its Window client opens separate
storage data/control ports in addition to the broker ports.

**Recommendation**: have Clipper consume the same worker-local IndexedDB store
implementation as Finance. This is already selected in Finance spec 013's
`worker-foundation-reuse.md`, R2/R3/W03; track remaining adoption there rather than
designing a competing store. Remove replaced storage RPC, locks, and custody code
only after checking other consumers. Keep Jazz broker/generation storage separate:
it serves a different SDK responsibility and is already shared.

Alignment enables one implementation of atomic account selection updates,
native transaction settlement, close admission, and restart handling. The shared
contract must be exercised from web, extension popup/offscreen worker, and Finance
hosts; matching type signatures alone is not adequate.

Before changing storage, reconcile actual account-selection preservation and the
earlier plan's explicit exclusion of legacy import/compatibility. Do not silently
discard a user's selected account or add a migration framework: document any
required account continuity decision first. Keep app database names, deployment
namespaces, extension origin rules, and explicit extension sign-in app-owned.

## Priority 2 / R18 — Align native worker-host lifetimes

Finance's `src/lib/runtime/worker/client.ts` owns its Worker, MessageChannels,
listeners, fault latch, close receipt handling, and several per-request ports in
an imperative client. Clipper's `apps/web/src/lib/runtime/worker/client.ts` owns
related native resources under a client machine, with pending-command tracking
and attached/draining/failed/closed states. The two worker entry points also
wire session acquisition, command decoding, reporting, and shutdown separately.

**Recommendation**: inventory and share the genuinely common native host
lifetime: acquire Worker/ports, bind listeners, refuse sends after detachment,
report transport failure, retain control receipts, await actual domain/session
close, and release resources. Use existing Local First channel/request/host-close
contracts where they fit; add only the missing adapter/actor needed by both.
Apps inject their Worker construction and typed decoders/report mappers.

Do not merge the entire application machines or impose one command union. Finance
needs financial drains, navigation, WebAuthn, image editing, and backup ports;
Clipper needs reader surfaces, annotation requests, capture, and extension hosts.
Keep these optional native capabilities outside the shared lifecycle's domain
policy. Retain scope/generation/request identity and exact delivery semantics.

For finite Window-only effects, compare existing private MessagePort code with
DLF's `WorkerRequestIdentity`, `createWorkerRequest`, and channel contracts before
extracting another request implementation. Queries and effects differ: timeout
after posting an effect is not evidence that the effect never happened, and does
not authorize retry. Secret-bearing replies must retain private ephemeral
channels rather than joining a shared view/snapshot stream.

Acceptance includes host detach, partial acquisition failure, child crash, late
close receipt, extra/unaccepted ports, lost data transport with live control,
scope A → B → A, and native disposal failure. Neither a timeout nor actor stop
certifies clean native closure. Adopt the same implementation in both apps and
delete their superseded plumbing in the same bounded rollout.

## Existing R04 — Use the same transaction owner in both apps

Clipper already invokes Local First's domain transaction ownership through its
storage bridge. Finance still has independent lifecycle charts for several
financial operations. Adapting Finance to that owner shares behavior immediately;
it does not require changing Finance into a Clipper-shaped repository API.

Use the smallest generic contract for acquisition, native resource custody,
assessment/staging coordination, commit, local settlement, and rollback. Keep
domain predicates and mutation charts typed and local. Financial multi-phase
recovery remains explicit rather than flattened into one generic transaction.
See R04 and the actor duplication review for first consumers and race coverage.

## Evaluate after the platform changes

### Common form integration where workflows are equivalent

Finance uses DLF's scoped forms and worker form-view contracts. Clipper Add Link
and tag editing use a LibraryClient with custom pending/reset/render bindings.
Compare those contracts after native tag adoption. Reuse shared form observation,
submission correlation, field-issue, and reset handling when it actually removes
another implementation.

Do not impose a full scoped-form actor on a simple URL input merely for symmetry.
Clipper's immediate URL save followed by background extraction must remain one
domain flow; closing its Add Link dialog must not cancel an admitted capture.
Its domain operation stays library-owned, while generic form presentation stays
in DUI. Evidence of an equivalent second workflow precedes a new abstraction.

### Feedback boundary, without forcing a localization-engine migration

Finance uses machine-selected descriptors translated reactively through Paraglide;
Clipper uses worker/machine-rendered i18next feedback. This limits direct reuse of
presentation-coupled machine implementations. Reusable workflow factories should
consume generic typed reasons and injected feedback selection/adapters so the
decision is implemented once and apps retain their existing translation placement.

This requires a reviewed contract, not a global locale singleton, a generic
string dictionary, or moving domain status interpretation into Svelte views.
No switch of localization library or catalog changes is selected here. A later
choice to align translation placement should have an explicit locale-update
and worker-message contract and a measurable reuse benefit.

### Shared conformance scenarios

Use the same foundation behavior scenarios through separate Finance and Clipper
drivers: guest startup, retained local identity, account restoration/replacement,
offline browser-process restart, pending writes, denied writes, and shutdown.
Use an independent oracle and the real shared runtime/native adapters. Keep
bank/ledger/transfer and capture/reader/annotation assertions app-specific.
This is a verification plan, not authorization to run implementation tests before
the repository's review gate or a claim that common offline behavior is qualified.

### Current integration guidance

`packages/local-first/docs/next-app.md` contains useful public contracts but also
historical alpha.60/alpha.65 adoption-status paragraphs. Update it alongside the
actual shared implementation/consumer work so a new app follows the current
beta.1 production path. Do not copy old startup wrappers because a stale paragraph
still calls them current. Version-qualified records remain historical evidence.

## Boundaries to preserve

- Separate native application schemas and permission policies; common identity
  libraries do not create cross-app sessions, membership, or shared private data.
- Finance's money, banking/provider secrets, roles/account grants, and recovery
  requirements remain domain policy.
- Clipper's capture provenance, extraction, annotations/publication, reader
  lifetimes, and explicit extension connection remain domain policy.
- Shared DUI primitives do not imply identical screens, navigation, or product
  workflow. Finite worker jobs already moved into Local First should be consumed
  directly rather than extracted again from stale source-plan paths.

## Proposed implementation order

1. Reconcile Clipper account-store adoption with the existing worker backlog and
   any account-continuity requirements; adopt DLF's existing IndexedDB owner.
2. Finish Finance's R04 transaction convergence with both apps as consumers.
3. Inventory R18's exact host responsibilities after storage RPC removal; extract
   only the native lifetime/request adapter that still has two real consumers.
4. Evaluate form and feedback alignment against remaining duplicate behavior,
   and add shared contract scenarios as part of the approved implementation work.

The outcome should be smaller app-specific bindings to shared implementations,
not two matching-looking copies or an expanding generic application framework.

## Implemented alignment

R17 uses the same IndexedDB account-store owner as Finance. R18 now gives both
apps the same typed native application Worker host; app commands, domain drains,
localization and endpoint identities remain distinct. R08 exposes the canonical
Clipper contracts to the extension through explicit packed-tested public exports.
The current beta.1/v6 path in Local First's next-app guide is updated accordingly.
The [combined review](overnight-review.md) records final native/browser evidence
and justified retained domain/presentation boundaries.
