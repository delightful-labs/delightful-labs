# Clipper runtime boundaries

The repo-level [state/resource guide](../../../../.agents/guidance/state-machines.md)
owns Worker placement, native bridges, interruption and cleanup. The
[cleanup ledger](../../../../specs/005-code-quality-jazz-adoption/spec.md) owns current
refactor decisions/qualification; [the product spec](../../specs/001-jazz-clipper/spec.md)
owns behavior. Historical alpha SDK notes are not active implementation instructions.

- The application Worker owns the native DLF/Jazz session, identity/recovery,
  library, capture/storage operations, validation and bounded render projections.
  Article processing, search and images retain their nested Workers. The main
  thread owns rendering, reader DOM/selection/scroll/fullscreen and native effects.
- Web first use reuses or creates a usable local library without signup. Extension
  capture instead requires a confirmed connection to an existing account; a silent
  local identity is insufficient. Settings/sign-in use the same application host;
  the offscreen capture owner retains its own domain lifetime.
- Web, popup and offscreen hosts use DLF's IndexedDB AccountStore with the same
  endpoint/environment binding. Native session closure precedes store closure.
  There is no legacy selection RPC, localStorage writer or import/fallback path.
- Bind library/tag/recovery commands to the current attachment/account scope and
  reader commands to the admitted document. RECEIVED means dispatch, not durability
  or remote acceptance. Never replay an issued mutation automatically.
- Keep progress as one current value and matching JSON anchor, saved together;
  backward movement is allowed. Native Jazz fields/memberships own organization,
  status, favorite, Trash and tags; do not restore causal history reducers.
- UI detachment withdraws render/recovery delivery while domain/native owners drain.
  Detached transaction custody blocks clean closure. A deadline, failed Worker or
  forced stop is not a session/store/broker receipt. Extension sign-in popup closure
  follows the primary CLOSED receipt and native release, not an account-port message.
  Settings does not have an automatic window-close callback.
- Reader DOM leases retain their attaching owner through final measurement. Simple
  component-only observers may stop on unmount; that does not authorize stopping
  the application, session or issued financial/storage operations.

The [extension startup investigation](../../specs/001-jazz-clipper/reviews/extension-startup-2026-11-09.md)
records native platform limits. The current ledger retains unresolved extension
intermittency separately from passing campaigns. Earlier counts, namespaces,
preparation workarounds and timing observations remain historical Git evidence.
