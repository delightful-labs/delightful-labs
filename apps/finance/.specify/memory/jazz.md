# Finance schema and permission boundaries

Use native Jazz schemas and generated row types. The repo-level
[state/resource guide](../../../../.agents/guidance/state-machines.md) and
[dependency guide](../../../../.agents/guidance/dependencies.md) own SDK usage;
Finance's [constitution](constitution.md) owns money, tenancy and provider secrets.

- Preserve Finance data and compatibility. New write transforms validate existing
  name/currency/avatar rules without rewriting historical reads. Client transforms
  do not enforce policy against arbitrary clients; native amount bounds and access
  policies remain authoritative. Restore validates before target writes; approved
  target-name trimming does not change source archives or archived source bytes.
- Checks carry organization/account scope even when detached. Transaction Check
  references must match both. One working foreign-key predicate does not establish
  support for arbitrary sibling comparisons or negative relationship queries.
- File reads require transaction access and a matching file/transaction attachment.
  Native file bytes share that access. Never replace these checks with parent existence,
  broad organization access or an unrelated attachment.
- Transfers require write access to both endpoint accounts and matching endpoint
  facts. Keep marker immutability, provider provenance and referenced-endpoint
  deletion protection. Native atomic writes and policy expressiveness are distinct.
- Manual transaction insertion has the approved account-based authorization exception
  for forward transfer markers. Standalone manual orphan markers are therefore an
  application integrity boundary; provider inserts have no such exception.
  Transfer insert accepts matching endpoint facts with both markers linked or both
  clear, avoiding circular authorization. Keep the three-row create/link atomic.
- Unlink/delete retain staged marker clearing followed by relationship/selected-row
  deletion. Preserve partial success, recoveryRequired and actual settlement. A
  minimal fixture accepting one final-state bundle does not relax full-app policy.
- Bank-log retention takes its authority snapshot outside the exclusive transaction,
  then rechecks locally available matching attempt/result identities inside it.
  Partial local knowledge cannot authorize deletion. Terminal logs stay immutable;
  uncertain confirmation retains the issued write and never causes blind replay.
- Server-facing acquisition and foreground local reads have different purposes.
  Independent acquisition is not permission to block ordinary offline work, infer
  completeness from counts, or sweep all financial/attachment data at startup.

Business-policy evidence: [transfer authorization](../../specs/010-transfer-linking/transfer-creation-permission-investigation.md),
[bank-log verification](../../specs/014-bank-sync-log/verification.md), and the
[current cleanup ledger](../../../../specs/005-code-quality-jazz-adoption/spec.md).
Older SDK experiments remain in Git and spec 013; their version-specific failures,
benchmarks and proposed worker workarounds are not current platform requirements.
