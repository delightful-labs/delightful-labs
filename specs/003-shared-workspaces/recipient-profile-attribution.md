# Recipient profile attribution repair

## Requirement and diagnosis

A shared organization membership can have no profileId (the schema makes it
optional), or retain an outdated link. Members and viewers own the profile that
needs linking, but the integrity assessment only offers repair to owners and
admins, leaving recipients in partial integrity indefinitely.

Allow each recipient to link their existing membership to their own profile.
Preserve membership identity, organization, user, role and accountAccessMode.
Do not create membership, grant access or link another user's profile.

Current main already permits this restricted self-attribution in its Jazz policy.
Keep that policy, including its nullable profile link and authority-managed
membership/grants, unchanged. Only remove the role restriction in the assessment.
No schema fields, dependencies or product wording change.

## State and resource ownership

Retain the worker-owned workspace-integrity owner, bound to one database,
identity, workspace and profile. The existing coordinator reads local records,
assesses suspected repairs, confirms them with the configured authority, then
invokes the existing transaction owner. Missing or ambiguous profiles and
memberships retain their unavailable/conflict outcomes. No authority means no
repair write; ordinary local access keeps its existing policy.

After validating the unique current profile and existing membership, assessment
chooses complete when the link matches and repair otherwise, for all roles.
The transaction rechecks records and the confirmed plan, stages only profileId,
commits and waits for local persistence. Cancellation, replacement, shutdown,
rollback and unresolved settlement retain their existing owners and outcomes.
A role change alone does not prevent self-attribution; membership loss or a
changed repair target still prevents the write.

## Verification

The user approved implementation and regression testing on 2026-12-26, then
requested a PR. The branch was updated onto current main before publication;
its earlier alpha.67 qualification is historical, not current SDK evidence.
Current main selects Jazz 2.0.0-beta.11 and XState 6.0.0-beta.1.

Coverage includes assessment and coordinator repair for every role; missing and
outdated member/viewer links; authority confirmation, revocation, ambiguity,
plan changes, shutdown and settlement; real Finance policy rejection of foreign
profiles, other memberships, role escalation, account access expansion, and
user/workspace replacement; and preserved member/viewer finance permissions.
Browser cases use separate owner and recipient identities, verify accepted
repair, reload persistence, notice removal and member writes versus viewer
refusal. Existing access and owner-repair scenarios provide compatibility checks.

Verified on main baseline 40c9f340 using Node 24.22.2 and pnpm 10.28.0:

- 349 tests passed across integrity assessment/coordinator/transaction/owner,
  native Finance permissions and the worker application integration:
  `pnpm exec vitest run src/lib/machines/workspaces/workspace-integrity*.test.ts src/lib/permissions.test.ts src/lib/machines/runtime/worker-application.test.ts`.
- 12 Chromium browser cases passed, including both recipient roles, the existing
  nine access scenarios and legacy owner repair:
  `FINANCE_E2E_PORT=5198 pnpm exec playwright test --config tests/config/playwright.workspace.config.ts tests/permissions.e2e.ts tests/multiple-workspaces.e2e.ts --grep 'profile attribution|workspace access:|repairs profile links'`.
- Finance check completed with zero errors and warnings; test TypeScript,
  generated Jazz artifacts, workspace library packaging and dependency links,
  guidance/link checks and touched-file formatting passed.

The native policy fixture uses beta.11's device-account sessions and seeds
authority-managed grants. Finance localization output was regenerated after
rebasing before final type and unit checks. Member/viewer finance checks retain
current main's distinction between permitted transaction writes and restricted
account settings; repair does not expand either capability.

Tests used an isolated checkout with its own dependencies/generated output and
disposable Jazz/browser identities. Browser coverage is Chromium, not all-engine
qualification. Production and protected user data remain unchanged.
