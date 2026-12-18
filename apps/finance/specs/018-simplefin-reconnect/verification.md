# Reconnect verification

User authorized implementation tests on 2026-12-15. Checks use the isolated
`fix/finance-simplefin-reconnect` worktree, Node 24.22.2 and pnpm 10.28.0.
No production data, credentials, hosting settings or user development servers
were modified.

## Passed checks

- 102 unit tests across reconnect, provenance parsing, mapping transactions,
  account mapping and bank operations. Reconnect coverage includes generated IDs,
  renamed/restored accounts, exact-name fallback, duplicate names on either side,
  workspace/currency/archive exclusions, conflicting identity/link evidence,
  old/current connections, malformed provenance, read/write failures,
  authorization and cancellation/shutdown drain.
- Finance application/service-worker checks: zero errors and warnings.
- Browser test TypeScript check.
- Changed TypeScript files and browser suite formatting; `git diff --check`.
- Monorepo dependency links and Finance browser-scope checks.
- Production E2E build with disposable in-memory Jazz and test fixtures.

The fresh checkout initially lacked cached localization plugins. Copied the
existing downloaded plugin cache and regenerated unchanged approved catalogs;
no localization source/configuration changes were needed.

## Browser coverage

Chromium runs against the isolated production preview on port 5196, with mocked
provider responses and passkeys and real application workers, Jazz and restore.

- Both browser scenarios passed (2 tests, 14.7 seconds).
- Passkey replacement and generated-ID reconnect preserve renamed accounts and
  retained links.
- Restored-backup exact-name reconnect restores the real alpha.59 v2 archive
  through the UI, pins navigation to that restored workspace, and reconnects Bank
  and Cash. Account IDs and transaction rows remain unchanged; exactly two links
  are saved and only claim/discover provider requests occur.

The first restored-workspace browser attempt exposed an unscoped URL in the
existing test setup helper, which returned to the default workspace. The helper
now accepts the intended workspace explicitly; the test asserts navigation to the
restored workspace before connecting. No product routing change was required.
The disposable preview was stopped after verification.

Browser coverage does not claim physical-passkey or live-provider compatibility.
