# Testing and review

Follow [scope and approvals](scope.md) before adding or running implementation
tests. Identify affected tests while implementing.

Work one focused task at a time. Keep review batches small (normally 4–6 related
implementation files), and change at most one route/component per review cycle
unless the user authorizes a larger batch. Show the completed change before
starting unrelated work. Do not broaden a migration into product refactoring.

Before running affected coverage, inspect implementation, callers, shared
fixtures, schemas, actor inputs/events/reports, accessible names and UI assertions.
Update drift by understanding the contract, not by repeatedly running tests or
weakening assertions. Use the smallest meaningful checks, then broaden only for
shared changes, failures or unresolved concerns. Required checks must pass;
static types and extracted-helper tests do not establish native/race correctness.

Test user-observable behavior, native HTML state, accessibility, focus, visibility,
bounds and scrolling. Use role/label/text/native attributes; stable test IDs are
appropriate when no semantic locator fits. Do not assert computed/inline CSS,
CSS class membership or select components by styling classes. Styles may set up
a scenario. Screenshot/source-artifact comparisons can verify a documented
compatibility boundary without replacing behavior tests. Do not mirror production
implementation in an expected model or fixture.

State-machine tests preserve typed initialization/observation inputs,
scope/generation correlation, rejection before effects, cancellation/drain/rollback
and uncertain outcomes. See [generated testing](#generated-state-machine-testing)
for shared model, coverage and replay requirements.

Local-first changes need full browser-process restart with app/auth/Jazz endpoints
unreachable, retained local edits through another restart, and reconciliation.
Also test a connection that opens without answering, partial replicas and later
permission rejection. Existing/restored identities and expired credentials are
separate cases; a warm tab or fresh empty identity is insufficient.

## Generated state-machine testing

The v6 migration records share the following testing contract. These exact beta
versions qualify those records; manifests and the lockfile own installed versions,
and upgrades require review of the installed APIs.

Use the published `@xstate/test@2.0.0-beta.0` with its required peer
`fast-check@4.10.2` for generated machine coverage. These are experimental APIs;
keep exact versions and review changes on upgrade. Zod and Effect are optional,
not prerequisites. See the [model-based testing guide](https://stately.ai/docs/xstate/v6/model-based-testing)
and the README shipped with the installed test package.

Prefer `propertyTest` for varied command sequences and shrinking, and `testPaths`
for bounded reachable paths. Use an independent product contract with a real actor
or adapter as `sut`; compare observed behavior through `read` and `projectModel`.
Do not implement the SUT by copying the expected model snapshot. Declare generators
explicitly for type-only event schemas. Keep bounds, seeds and coverage thresholds
visible, and distinguish generated coverage from exhaustive proof. Shortest paths
omit ignored/self-loop commands; exercise rejection and duplicates in generated
sequences and targeted regressions.

For asynchronous actors use executed mode with generated outcomes where appropriate.
Scheduler exploration covers only work instrumented through that scheduler; it does
not prove all browser, worker, Jazz or native interleavings. Preserve integration
coverage for actual cleanup, cancellation, persistence and realm boundaries.

Use the library failure store (`failures` with a stable key) to retain shrunk traces,
ignore `.xstate-test/` in source control, and upload it on CI failure once campaigns
are enabled. Promote meaningful fixed failures into tracked regression fixtures
using `replayTest` with `expect: 'pass'`; the automatic store removes fixed failures.
Do not build another custom sequence runner or patch XState/test declarations.

## Isolated environments

Preserve user servers, browser storage, credentials and native data. When a user
server exists, use a separate checkout with separate node_modules and generated
files. Do not symlink its node_modules. A distinct port does not isolate Vite or
SvelteKit generation. Finish checks/builds before browser runs within the same
project; concurrent generation can replace a server's environment modules.

For browser consumers, changes to lazy imports or public library entry points
also need a run with a cold Vite dependency cache. A warm cache can hide optimizer reloads that replace
an active identity or worker. Use only the isolated checkout's generated cache;
retain the existing assertions against unexpected reloads.

Use disposable test authorities/profiles and app-specific agent commands. Reuse
only a server explicitly known to belong to the agent, with matching base URL,
port and reuse settings. Keep concurrent ports distinct and preserve unidentified
listeners. Finance's user app/Jazz ports 5173/5174 are specifically protected;
use its in-memory `dev:agent` setup. All user-facing servers require a named tmux window. Announce localhost/LAN URLs and bind development servers to
0.0.0.0; isolated test fixtures retain their explicit local origins.

Inspect failures, fixture state, error context and implementation before retrying.
Do not replace diagnosis with timeouts, blind retries or weakened assertions.
Respect user retry limits. A denied listener/browser startup is an environment
failure; use the permission mechanism rather than calling it a failed app test.
Missing dependencies require a frozen install, not skipped coverage.
