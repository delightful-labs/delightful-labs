# Workspace validation

Read [spec.md](spec.md) for product behavior, [plan.md](plan.md) for current architecture, and the
[operation contract](contracts/workspace-creation.md) for navigation and recovery behavior.
Follow the repository implementation-review gate before adding/running tests for a new change.

Finish static/unit generation before starting browser tests: both regenerate shared environment files.

```sh
pnpm check
pnpm check:tests
pnpm exec vitest run src/lib/machines/workspace-creation-operation.test.ts src/lib/machines/workspace-creation.test.ts src/lib/machines/workspace-creation-persistence.test.ts src/lib/machines/workspace-creation-reconciliation.test.ts src/lib/machines/workspace-creation-transaction.test.ts src/lib/machines/workspace-initialization.test.ts src/lib/machines/workspace-startup.test.ts src/lib/machines/workspace-navigation.test.ts src/lib/machines/workspace-integrity-assessment.test.ts src/lib/machines/workspace-integrity-transaction.test.ts src/lib/machines/workspace-integrity.test.ts src/lib/machines/workspace-integrity-owner.test.ts src/lib/machines/readiness.test.ts
pnpm exec playwright test --config playwright.multiple-workspaces.config.ts
pnpm exec playwright test --config playwright.workspace.config.ts
```

The browser configs start `pnpm dev:agent` at http://localhost:5180 with disposable in-memory Jazz.
Announce the URL first. Do not reset, stop or reuse persistent development data on 5173/5174.
Run only the cases relevant to a focused change; the commands above are the broader workspace suites.

Coverage includes duplicate names; one shared selector/switch command; independent query scope,
history and reload; input discard/filter reset; accessible creation progress; warm-offline creation;
journal recovery without replay; original-ID retry; missing-marker rejection without backfill;
profile-only integrity repair; lost membership without resurrection; and current server authorization.
Follow-up cleanup checks passed their targeted suites, not a final full application/PWA rerun.

Production compilation and shell/offline checks use `pnpm build` and `playwright.pwa.config.ts` with
a disposable Jazz server. Follow that config's preview setup; a build without a reachable Jazz URL
proves compilation only, not fresh-identity runtime behavior. Builds/tests do not deploy migrations.
Local success means local durability; server-policy assertions require authoritative reads/waits.

## Sharing qualification target

Current beta.9 implementation qualification (local, December 12): the Finance
suite passes 1,968 cases, Local First passes 1,447, and Clipper passes 1,010 plus
40 component cases. Finance/Local First/DUI source checks, Finance browser-test
types, Clipper web/extension checks, native Jazz generation, shared package/
consumer checks and guidance checks pass. DUI's three focused manager browser
cases pass, including protected system rows and deletion confirmation.

Native Finance coverage exercises HTTP issue/review/explicit acceptance/access
removal/status, first-sharing used-entry isolation, seven-day digest-only offers,
minimal supporting-record visibility, ordinary catalog permissions and retained
category deletion without losing history. Native Clipper qualifies the same
shared HTTP and invitation owners with its real library/document schema in the
isolated fixture. Private production Clipper schemas are unchanged.

This is a backend/catalog qualification result, not complete MVP acceptance.
The sharing UI, its private worker transport and full owner/recipient browser flow
remain required. Historical browser fixtures that directly create or modify
memberships/grants need trusted fixture setup under the new administration
boundary before their runtime results can qualify this feature. No production
store or live credential was used, and no deployment or ready-for-review claim
is implied.

These are planned checks, not passing results or commands to run against user
stores. Implement/review the beta.9 candidate and affected sharing slices before
new runtime tests under the shared testing rules. Use disposable native authorities
and independent identities, not only mocked permission helpers.

- Qualify beta.9 compatibility with existing data, patched dedicated-worker/web/
  extension topology, offline reopen, concurrent tabs and Vercel handover.
- Compare the reviewed fixed-bundle/account-scope matrix against native permission
  advice and direct read/insert/update/delete outcomes. Advice can be unavailable
  or superseded and cannot replace authority acceptance. Ordinary offline edits
  remain locally usable without online administration or remote permission advice.
- Accept an account offer as a new member and as an existing collaborator; preserve
  unrelated grants. Refuse forged grants, codes, recipient identities and direct
  collaborator invite/delegation/revocation requests in the first release.
- Race independent acceptances, access reductions and owner removals. Enforce single
  consumption, permanent offer invalidation after inviter loss/restoration and at
  least one accepted owner. Pending owners and creator provenance confer no access.
- Interrupt before commit, after issuance and after server acceptance but before
  response. Reconcile by authenticated operation evidence; do not automatically
  replay, infer no-write from a missing local row or report false cancellation.
- Prove selected-account privacy through direct queries, related files/catalogs/
  author profiles, search, balances and counts. Check transaction edit versus
  delete/account-settings/catalog rights, transfer boundaries and full history.
- Revoke/leave with another device offline: do not promise cached-data erasure;
  observed loss withdraws application capabilities and authority rejects queued
  unauthorized writes as appropriate on reconnect. No provider credential is shared.
- If E2EE is chosen, qualify native key delivery/rotation and device recovery,
  account-specific spaces, key-pending behavior and removal with offline devices.
  Otherwise encryption is not part of this release's acceptance claim.
- Run the same public workflow with a Clipper library/document native binding under
  the shared cross-app structure gate, plus affected actual web/extension worker/
  native regressions. Keep fixture-only sharing-policy extensions isolated from
  production private libraries. A notebook or unrelated app fixture is supplemental;
  similar interfaces over duplicated orchestration do not establish reuse. Record
  exact shared imports, app leaves, removed duplicates and product reasons for differences.
