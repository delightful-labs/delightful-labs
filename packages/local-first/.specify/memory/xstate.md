# Local First workflow boundaries

Use the repo-level [state/resource guide](../../../../docs/engineering/state-machines.md),
[dependency guide](../../../../docs/engineering/dependencies.md) and
[testing guide](../../../../docs/engineering/testing.md).
The [library constitution](constitution.md) and public contracts own its scope.

Reusable identity, workspace, form and operation lifetimes belong here; consumer
financial/capture policy and native app schemas remain in the apps. Keep generic
capability contracts typed with their actual inputs, outputs and commands. Update
an existing public owner before introducing another protocol or copying a chart.
See [consumer integration](../../docs/next-app.md) and the pinned-v6
[qualification record](../../../../docs/architecture/local-first/xstate-v6-design-review.md).
