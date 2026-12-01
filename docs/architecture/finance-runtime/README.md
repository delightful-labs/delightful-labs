# Finance runtime architecture

Finance's current code uses one application Worker, with domain-specific schemas,
permissions, financial operations and provider policy retained in the app. Use
[shared engineering guidance](../../engineering/state-machines.md) and the
[Finance business boundaries](../../../apps/finance/.specify/memory/xstate.md).

- [Window client](../../../apps/finance/src/lib/runtime/worker/client.ts): native
  UI effects, bounded commands/views and DLF's shared Worker resources.
- [Worker entry](../../../apps/finance/src/lib/runtime/worker/application.worker.ts)
  and [application owner](../../../apps/finance/src/lib/machines/runtime/worker-application.ts):
  domain lifetime, scope, admission and draining.
- [Shared SDK runtime](../../../packages/local-first/src/lib/backend/jazz/session-runtime.ts):
  the existing native Jazz owner; do not recreate the superseded grants/call facade.
- [Current cleanup ledger](../../../specs/005-code-quality-jazz-adoption/spec.md):
  implemented consolidation, compatibility decisions and actual local checks.

The adjacent startup/worker designs, task records and SDK release investigations
retain historical evidence. Their old Window-owned, draft, candidate, “remaining”
and version-specific statements do not reopen completed migration work or qualify
a production cutover. Start from current code and the ledger before reusing a
proposal. The [migration task history](worker-migration-tasks.md) contains the
shared checkpoint narrative; the [session integration record](worker-session-resource-decision.md)
retains its additional evidence without copying that backlog.

Non-Markdown probes/evidence remain under the app's original spec/test directories.
Links follow those actual locations; source/schema/storage namespaces and feature
selectors did not move with the documentation.
