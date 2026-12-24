# Implementation progress

Branch: `plan/finance-remembered-selections`, based on `e7b8f5e7`.
The user approved starting implementation of the plan and subsequently explicitly
authorized testing this storage batch with “do tests.”

## Batch 1: native storage and durable contracts

Implemented as the adapter/contracts slice explicitly allowed in task 2. Actor
adoption will be a separate review batch because it changes the order editor,
record lifecycle, actor reports and shutdown ownership together.

| File under `src/lib/`                   | Change                                                                                                                                                                                                                |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contracts/preferences.ts`              | Typed record codecs and bound storage contracts for account order, last workspace and account filter; found/missing/invalid outcomes. New preference values have version 1 envelopes.                                 |
| `runtime/worker/preferences-store.ts`   | One IndexedDB adapter for all record kinds. Owns selected native transactions, returns write receipts at transaction completion, aborts on callback/setup failure, handles blocked opens and closes late connections. |
| `runtime/worker/account-order-store.ts` | Existing production/fixture order API delegates to the shared adapter. Its previous native implementation is removed. Missing/invalid orders still yield the existing empty-array default.                            |

The database/version/object store and existing order key/value format are
unchanged. New preference key tuple lengths differ from order keys. There is no
data migration, dual write, new package, localization generation or deployment.
Workspace and filter descriptors are defined; their runtime owners are not wired
yet, so this batch does not enable remembered selections.

The small order entry point remains until worker-host and fixture factories
adopt the full preferences contract. It owns no native I/O or persistence
lifecycle and will be removed at that adoption, rather than left as a permanent
compatibility layer.

## Checks

- Installed the frozen workspace dependencies offline in this isolated checkout
  with Node 24.22.2/pnpm 10.28.0 and lifecycle scripts disabled. No user server or
  sibling checkout's dependencies/generated files were modified.
- Strict standalone TypeScript check of `preferences.ts` and
  `preferences-store.ts` passed (strict, exact optional properties and unchecked
  indexed access enabled). This is a focused contract/native-adapter check, not
  an application or behavioral qualification.
- Touched-source Prettier formatting and whitespace checks passed.
- Initially `pnpm monorepo:check-links` could not complete: the fresh isolated install had
  no built `delightful-ui/dist/index.js`. The missing outputs have since been
  generated and the checks passed; see the full qualification below.
- After the user's explicit test authorization, added and ran the focused suite:
  `pnpm exec vitest run --config vitest.preferences.config.ts` with Node 24.22.2.
  All **47 tests passed in four files**: seven codec cases, 16 existing order
  editor/persistence regressions, and 24 native cases (eight in each of Chromium,
  Firefox and WebKit). No production-code corrections were necessary.
- Native cases cover existing order records and physical writes; independent
  record/namespace/identity/workspace scope; abort after successful put; a genuinely
  blocked upgrade; refused opens that later acquire a native connection; invalid
  records remaining unmodified; decoder failure; native version/open failure;
  and worker-issued writes retained through two complete browser-process restarts.
  Non-restart cases also check connection release by deleting their disposable database.
  The late-success case injects a blocked signal but retains a real native open;
  the upgrade-blocking case uses IndexedDB's actual blocking behavior.
- Cold-reopen coverage uses a retained disposable browser profile, writes from a
  real worker, closes that browser process, reads in a new process, makes an
  offline local edit, closes again and verifies the edit in a third process.
  The fixture loads its own module before enabling offline mode. This qualifies
  preference storage, not the unimplemented full Finance/auth/Jazz offline flow.
- The initial test fixture transform required a standalone tsconfig because this
  checkout lacks generated `$app/tsconfig`. The fixture now uses its own config
  and needs no catalog generation or full shared-library build.
- The sandbox denied the disposable native listener; the authorized tests passed
  with escalation using ephemeral loopback ports and isolated profiles. No user
  server/storage was accessed. Fixture servers, browsers and profiles are cleaned
  up by the suite.
- The standalone strict check of the codec tests, native adapter and test config
  also passed. Initially a wider TypeScript check traversed unbuilt Local First
  outputs and missing generated app declarations. Those outputs have since been
  prepared and the complete application/test checks passed as recorded below.

## Output repair and full qualification

The user explicitly directed fixing the missing outputs rather than stopping at
them. Built the existing UI and Local First packages with the workspace scripts,
then generated Finance's existing localization modules and SvelteKit declarations.
No catalogs, wording, dependency versions, or production configuration changed.

The first sandboxed localization generation reported success despite failed
compiler-plugin downloads. Repeated generation with approved network access so
the configured plugins loaded successfully, then rebuilt the Local First package
and its injected consumer outputs. Subsequent generation/checks succeeded without
the plugin warnings.

Passed with Node 24.22.2 and pnpm 10.28.0 in the isolated checkout:

- `pnpm build:libraries` (UI and Local First packaging and package lint);
  Local First was rebuilt after successful plugin loading.
- `pnpm --filter delightful-finances prepare` (existing catalogs and app types).
- `pnpm monorepo:check-links` (all workspace consumers resolve coherent peers).
- `pnpm finance:check` (zero Svelte errors/warnings and service-worker TypeScript).
- `pnpm --filter delightful-finances check:tests` (the complete test TypeScript
  project, including the native preferences fixture).
- `FINANCE_PREVIEW=true FINANCE_EPHEMERAL_JAZZ=true pnpm finance:build`
  (Jazz generated-schema consistency, SSR/client production bundles, prerender,
  service-worker build and local adapter output; no deployment).
- `pnpm exec vitest run --config vitest.worker-application.config.ts -t
'isolates native preference transactions|orders accounts through the worker controls'`
  from Finance: **six affected production-worker integration tests passed**, two
  per Chromium/Firefox/WebKit. The other 66 cases were intentionally excluded by
  the selector. This uses the actual application worker and shared UI, beyond
  the earlier 47-test storage/editor suite.

The missing-output blockers are resolved. Generated files remain isolated and
ignored by Git; no user server or data was modified. No additional production
source fixes were required. The feature's remaining actor/navigation integration
is still separate from this qualified storage batch.

## Next batch

Extract the common record lifecycle and adapt account order to it, preserving
editor behavior and actual drain receipts. Then move the preferences owner into
the application, add persisted filters, and extend existing workspace navigation
with the remembered candidate. The complete acceptance checklist remains in
`tasks.md`.
