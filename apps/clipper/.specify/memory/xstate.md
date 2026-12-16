# Clipper workflow boundaries

Use the repo-level [state/resource guide](../../../../.agents/guidance/state-machines.md),
[dependency guide](../../../../.agents/guidance/dependencies.md) and
[localization boundary](../../../../.agents/guidance/localization.md).
Product behavior remains in [the Clipper spec](../../specs/001-jazz-clipper/spec.md).

- Article intake saves the URL through the same operation that can accept supplied
  content. Article coordination and image processing retain their Worker owners.
- Library, reader, annotation and image operations use the existing
  [transaction bridge](../../apps/web/src/lib/machines/storage/domain-transaction.ts)
  and [domain model](../../apps/web/src/lib/machines/storage/domain-model.ts).
  Domain charts retain eligibility and selected mutations; DLF owns native settlement.
  Queued storage mutations acknowledge STAGED before producing their receipt;
  terminal output cannot depend on a final-state entry effect having run.
- [Draft mutation](../../apps/web/src/lib/notes/draft-mutation-machine.ts) keeps its
  IndexedDB comparisons/writes atomic. Extension notifications validate sender and
  capture scope before private reads and acknowledge only completed display.
- Clipper machines select ready-to-render feedback through i18next. Components
  render that feedback; they do not reconstruct workflow status from domain flags.

See [runtime boundaries](worker-runtime.md) for account, capture and close policy.
Historical migration syntax and qualification stay in Git and the product records.
