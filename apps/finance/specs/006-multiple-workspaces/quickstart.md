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

### Local-first identity correction: December 16

Sharing accepts native local-first/recovery-phrase accounts as well as optional
provider identities. The shared HTTP exchange carries a fresh native device proof
in its Authorization header; Finance explicitly enables Jazz's device-account
request verification. Existing domain authorization remains in the authority owner.
Native tests reject invalid proofs and account-ID mismatches, and preserve the
shared adapter's default refusal when its host has not enabled device accounts.

Local verification passes all 2,002 Finance unit/native cases, 1,508 Local First
cases, 1,014 Clipper unit/native cases and 40 Clipper component cases. App, Worker,
service-worker and test types, Local First package/publint/packed consumers,
format/lint, shared links and six-context guidance checks pass.

The complete `pnpm test:sharing` browser scenario now runs for both identity kinds.
The local-first run creates two ordinary accounts and logs each back in through
the recovery-phrase UI, without Better Auth session cookies. Both runs pass
issuance/copy, explicit acceptance, private unused-category isolation, shared
definition changes, collaborator transaction edits/deletion, access removal,
settings opt-in and voluntary departure. The provider precondition still uses the
existing disposable Better Auth fixture; it does not claim an external OAuth trip.

This caught a cold provider-startup race: a provisional device identity could
consume the fragment before Jazz selected the existing provider account. Window
cleanup now waits for the current identity's completed review. Both browser runs
pass after that correction, as do 133 affected Worker/Window lifecycle cases and
the final app type check. No provider secret or Vercel authentication setting was
changed. These are local results; the updated PR head needs its own CI and hosted
preview results.

Integration with main `5b2114ef` preserves its separate backup/restore dialogs
and SimpleFIN reconnect changes, plus this branch's translated state feedback,
related account projections and stale-page control guards. The merged source
passes 2,038 Finance unit/native cases, app/test types, seven affected backup,
restore and reconnect browser cases, and both complete sharing scenarios again.

Integration with main `3ed52e9f` preserves workspace deletion. Creation,
sharing/administration and deletion use the same Local First transaction owner,
including tracked native calls, observed read outcomes, authority settlement and
interruption custody. Finance's deletion graph includes account availability
links; ordinary grant/membership mutations and permanent definition deletion
remain restricted. New sharing issuance and pending acceptance are refused after
workspace deletion intent.

The owner confirmed that agent-created preview data is disposable. The branch's
unreleased migration history is retired; all eight migration/snapshot artifacts
from production main remain intact. A single additive migration now extends its
`fe2864dcf18d` schema. `catalogScope` and `catalogAccountId`, introduced solely for
preview compatibility, are removed from schemas, policies, backup/restore and
availability preparation. The production-upgrade fixture verifies the existing
workspace-wide definitions and financial graph instead of unpublished previews.
No user store is reset or backfilled as part of this change.

The current candidate uses Jazz `2.0.0-beta.11` in Finance, Clipper and Local First.
Its existing worker-host patch is rebased; the broker is rebuilt from the
matching modules and verified against both WASM ABIs. CI additionally exposed
repeated native authentication refusals being collapsed to one reason before
reaching a follower. The patch forwards Jazz's existing refusal epoch, allowing
its account owner and backoff to distinguish another failed credential attempt.
The actual cold-offline PDF restart/reconnect case failed within its 15-second
assertion window before that fix and passes afterward with exact remote bytes.
The assertion uses Playwright's existing `toPass` pattern to include transient
read refusal in that same window; it stages no new write. Native authority,
credential publication and renewal remain SDK-owned.
Beta.11's explicit backend clients are bound through
Local First's `backend/jazz/hosted-client` entry in both apps. Jazz owns and closes
them; request verification uses native `sessionFor`, and attributed views retain
the authority chart's explicit domain authorization.
Local qualification passes 2,047 Finance unit/native cases, 1,519 Local First
cases, 1,014 Clipper unit/native cases and 40 Clipper component cases. Finance
app/service-worker/test types and Clipper web/extension types pass. Both full
sharing browser scenarios pass on beta.11, and the merged workspace-deletion
screen completes its native purge and survives reload without recreating it.
Local First package/publint/consumers, strict lint/formatting, reproducible frozen
installation, the paired broker/WASM check, shared links and six-context guidance
checks pass. This source still requires its own hosted preview and CI results;
earlier hosted results above qualify their recorded source.

### Shared definitions and availability: December 15 implementation

PR #65 now uses shared definition IDs and native `accountCategories`/`accountTags`.
Production workspace-wide definitions retain their identities. Explicit availability
backfill derives used definitions and system categories without rewriting financial
rows. No user store has been opened or migrated. Production backfill is not an app
startup effect and remains separately authorized.

On Jazz `2.0.0-beta.10`, after integrating main's Toshl import, PDF receipt support
and shared transaction fields, local verification
passes 2,001 Finance unit/native cases, source/service-worker and browser-test
types, and native generation checks. Ten of those native cases exercise the
actual schema and policies, including prior-schema redeploy, unused scoped
entries, distinct same-name IDs, unchanged financial identities/money, private
account isolation, collaborator editing, replay and stale-source refusal.

All 277 Finance application browser cases pass, including offline inline creation,
permission checks, account creation, actual alpha.59 v1/v2 restore, 521-transaction
backups and Toshl import. Local First passes 1,506 unit/model cases, its full check
and public/packed consumers including native workers. DUI passes 134 unit/model
cases, its source check and 29 affected tag/media browser cases. Shared builds,
links and six-context guidance checks pass. Clipper also passes 1,014 unit cases,
40 component cases and its complete web browser replay.

Beta.10 also passes all 19 production PWA cases, seven production startup/offline
cases and the real-auth sharing flow locally. Hosted qualification on the beta.10
implementation passes all 107 restore-recovery cases, the feature-flag matrix,
sharing and the application/workspace suites, plus Foundation, EPUB and Clipper.
Startup's native-core failure and PWA setup failures prompted retained regular-file
diagnostics. A raw-file-descriptor check verifies that the pinned Playwright runner's
diagnostic mode gives startup workers a regular stderr file and retains native writes.

Final PR-head hosted qualification is tracked on
[PR #65](https://github.com/delightful-labs/delightful-labs/pull/65). The regression
run followed an earlier full run's 11 failures; its obsolete fixture assumptions
and restore expectations have been corrected. Native upgrade coverage also
caught stale generated bindings, now regenerated from the published schema
lineage. Check the current PR head's results before merge; historical green runs
below do not qualify a later revision.

### Historical qualification of the earlier copy model

The counts and flows below qualify the earlier copy-on-sharing implementation,
not the current shared-definition data model. They retain provenance for
unchanged sharing and resource ownership contracts.

Current beta.9 implementation qualification (local, December 12): Finance passes
1,982 unit/native cases, Local First passes 1,462, and Clipper passes 1,011. The
Finance application/service-worker/test types and Clipper web/extension checks
pass. Shared packaging, strict publint, packed consumers, formatting and lint
pass. Clipper's full `verify` also passes its 40 component cases, four native
convergence cases and production build; the three DUI manager browser cases
remain separate component evidence. The full Local First check, including
fixtures and warning rejection, passes.

The isolated `pnpm test:sharing` browser flow uses two genuine Better Auth cookie
sessions over Finance's existing native Jazz backend. It creates the account and
history through the UI, issues/copies a seven-day link, reviews without granting
access, explicitly accepts, and verifies used-category isolation. The recipient
creates categories/tags, edits and deletes another author's transaction, creates
new history, renames/deletes catalog entries and retains the deleted category's
historical name. It then exercises named access removal, settings opt-in and
voluntary workspace departure. No external OAuth-provider round trip is claimed
by the synthetic session precondition.

Finance's identity owner now attaches the common interaction and shutdown barrier;
the shared dialog binds a private Window/worker bearer and clipboard channel.
Ordinary transaction deletion has a dedicated editor child that retains a native
write through its expected tombstone and shutdown. Native coverage additionally
qualifies lost-response recovery under the original operation ID, minimal
supporting-record visibility, owner protection, digest-only offers and permanent
issuer invalidation. Shared cases cover scope withdrawal, request/clipboard drain,
secret release and offline status retention without queuing. Real HTTP cases bound
connections that never answer or stop mid-body without confirming/replaying a write.
Clipper exercises the same public interaction, HTTP and invitation owners with its
actual library/document schema in an isolated fixture; its production private
schemas remain unchanged.

Browser fixtures now use the disposable E2E-only native authority for membership/
grant preconditions, while protected-write attempts remain native client calls.
All 52 Finance permission browser cases pass locally and on CI. The production
PWA/offline, authentication and sharing jobs pass on CI. All 107 restore recovery
cases pass locally, covering Chromium, Firefox and WebKit, native admission,
interrupted writes and full browser restarts. The nine presentation cases and
the affected duplicate-name, inline-category, workspace-edit and actual alpha.59
v1/v2 archive browser cases pass locally. Legacy archive assertions explicitly
verify the new private-catalog defaults and restored initial-member pointer.
Tag drafts survive duplicate feedback and catalog refresh without losing kind or
category selections. All seven production startup cases pass locally across the
full existing suite and the corrected sign-in precondition case, including cold
offline restarts, silent negotiated remotes and rejection after local success.
A new full hosted run remains a completion gate after these CI corrections.
No production store or live credential was used; local
qualification does not imply deployment or safe-to-merge hosted checks.

Hosted runs exposed Paraglide reporting success after a plugin CDN download
failed, leaving an empty message namespace in otherwise successful artifacts.
Finance and Local First now run the same generated-export check after their
compiler command, so packaging fails immediately when required existing message
functions are absent. The tooling suite covers valid and empty compiled modules;
both real catalogs pass the check. This adds no catalog entries or dependencies.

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
