# Architecture and qualification records

Repo-level [engineering guidance](../../.agents/guidance) owns current practice.
These records retain architecture decisions, investigations and version-specific
migration evidence; dated “current” checkpoints describe their recorded version,
not new instructions to rebuild superseded layers. Manifests and current source
own installed APIs. Commands retain their original project's working directory.

- [Finance runtime](../../apps/finance/specs/013-local-first-startup/README.md): current source boundaries and the
  retained Worker/SDK investigations.
- [Finance integration](../../apps/finance/specs/008-actor-orchestration/integration/finance-foundation-extraction.md),
  [form history](../../apps/finance/specs/008-actor-orchestration/workflows/forms.md) and
  [orchestration audits](../../apps/finance/specs/008-actor-orchestration/orchestration/form-audit.md).
- [Clipper technical plan](../../apps/clipper/specs/001-jazz-clipper/plan.md),
  [implementation history](../../apps/clipper/specs/001-jazz-clipper/implementation-handoff.md) and
  [Svelte/XState audit](../../apps/clipper/specs/001-jazz-clipper/svelte-xstate-research.md).
- [Local First v6 qualification](../../packages/local-first/specs/001-local-first-foundation/migrations/xstate-v6-design-review.md).
- [UI v6 qualification](ui/xstate-v6-design-review.md) and
  [Svelte migration evidence](ui/svelte-5-migration.md).

Business requirements stay with [Finance](../../apps/finance/specs),
[Clipper](../../apps/clipper/specs/001-jazz-clipper/spec.md) and
[Website](../../apps/website/specs/001-homepage-native-blog/spec.md).
Public package contracts remain with their packages. Executable probes and
captured evidence remain beside their owning tests; moved records link to them.
Active feature selectors are unchanged. The
[cleanup ledger](spec.md) records current
refactor qualification rather than duplicating it in each historical document.
