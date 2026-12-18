# Local First workflow boundaries

Use the repo-level [state/resource guide](../../../../.agents/guidance/state-machines.md),
[dependency guide](../../../../.agents/guidance/dependencies.md) and
[testing guide](../../../../.agents/guidance/testing.md).
The [library constitution](constitution.md) and public contracts own its scope.

Reusable identity, workspace, form and operation lifetimes belong here; consumer
financial/capture policy and native app schemas remain in the apps. Keep generic
capability contracts typed with their actual inputs, outputs and commands. Update
an existing public owner before introducing another protocol or copying a chart.
See [consumer integration](../../specs/001-local-first-foundation/contracts/next-app.md) and the pinned-v6
[qualification record](../../specs/001-local-first-foundation/migrations/xstate-v6-design-review.md).
