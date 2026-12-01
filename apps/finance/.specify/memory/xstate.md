# Finance workflow boundaries

The repo-level [state/resource guide](../../../../docs/engineering/state-machines.md),
[testing rules](../../../../docs/engineering/testing.md) and
[localization boundary](../../../../docs/engineering/localization.md) own engineering practice.
Finance's [constitution](constitution.md) owns money, tenancy and provider policy.

- Keep membership, account grants, credentials and financial eligibility distinct.
  Locally known access supports ordinary offline work; an empty replica cannot
  authorize bootstrap, profile repair or replacement of a recovered identity.
- Bank operations retain credentials and issued work through their selected drain.
  Observer/availability/history failures must finish that cleanup before exposing
  recovery. A dead bank child cannot acknowledge another shutdown request.
- Finance keeps transaction-local financial checks, staged unlink/delete recovery,
  unknown-write custody, routing and legacy profile-attribution repair. Shared
  form, identity and transaction lifetimes come from Local First; keep adapters thin.
- After recovery, an initially empty workspace catalog can be incomplete. Preserve
  automatic chooser intent only for the same identity/original route; clear it on
  explicit selection, unrelated navigation, session loss or an ambiguous catalog.
  A later sole workspace may resolve that intent without waiting for remote freshness.
- Identity restoration and subsequent navigation have separate outcomes. Retrying
  navigation must not repeat the identity mutation. Inspection must exclude private
  finance data and credentials.
  Identity-changing SDK calls follow workspace drain and retain issued calls until
  settlement. Reattach the domain even when a recoverable failure keeps the same client.

Current application ownership and qualification are in the
[worker handoff](../../../../docs/architecture/finance-runtime/spec.md#application-worker-migration-handoff)
and [foundation boundary](../../../../docs/architecture/finance-integration/finance-foundation-extraction.md).
Historical v5/alpha SDK investigations are evidence, not current authoring instructions.
