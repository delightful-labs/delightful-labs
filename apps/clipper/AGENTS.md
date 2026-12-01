# Clipper project guidance

Read the [workspace entry](../../AGENTS.md) and its shared engineering guides.
Use the local [workflow boundaries](docs/memory/xstate.md),
[runtime boundaries](docs/memory/worker-runtime.md) and
[catalog layout](../../docs/engineering/localization/clipper.md) for Clipper-specific details.

- Product scope/decisions remain in `specs/001-jazz-clipper/{spec,design-decisions,tasks}.md`.
  The [technical plan](../../docs/architecture/clipper/plan.md) and
  [implementation history](../../docs/architecture/clipper/implementation-handoff.md) live at repo level.
  Preserve accepted scope cuts and the remaining product/release backlog. Historical
  prototypes on `archive/pre-jazz-rewrite-2026-11-02` are not the implementation baseline.
- Web first use opens a usable local library without signup. Reuse its persisted
  identity; recovery is optional. A silent local identity must not expose Sign out.
- Extension capture requires a confirmed connection to an existing account. Without
  it, a trusted sign-in popup may restore that connection and continue the original
  gesture. Keep credentials out of page code and confirmed sign-in distinct from
  web no-signup behavior.
- Add Link saves the URL through the same operation that optionally accepts supplied
  content. A dedicated Worker processes missing content sequentially. Do not add a
  separate intake graph/journal or restore main-thread capture orchestration.
- Saved readers have document URLs. Keep session/capture owners in the application
  layout and qualify direct/offline reader loads. The offscreen extension owner
  retains its own capture/session lifetime.
- Use DUI defaults and inputs; keep app CSS structural, without a separate palette,
  decorative skin or font system. Clipper machines select localized ready-to-render
  i18next feedback; components render it without reconstructing workflow outcomes.
- `.specify/feature.json` selects this coordinator's active feature. Shared helpers
  run here or use `SPECIFY_INIT_DIR`; never overwrite a sibling selector.
