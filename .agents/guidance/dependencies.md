# Dependencies, boundaries and tooling

Use Node 24.22.2 and pnpm 10.28.0 with the root workspace/lockfile. Obtain explicit
user approval before adding a new third-party dependency: state its purpose and
alternatives. A package mentioned in a plan is not approval. A user request to
install a named package supplies authorization. Frozen installation of already
approved dependencies and ordinary documented checks is distinct from adding a
new dependency. Do not force unrelated upgrades to make workspace wiring pass.

Use strict types in new/changed application and library code. Do not introduce
`any`, TypeScript assertions (including `as`/`as const`), switch or case clauses.
Use unknown with narrowing, discriminated unions, generics, satisfies and typed
adapters. Use functions, closures and plain records; do not introduce application-
owned classes/inheritance. Keep required variant-specific fields explicit. Existing inherited
Spec Kit tooling remains tooling; this rule does not authorize a mass rewrite.
Pin/review beta APIs and use installed documentation. Do not patch XState or its
public declarations. Existing qualified SDK/auth patches retain their ownership.
Prepare a solution using supported APIs without new dependency patches first.
Discuss a patch only after identifying a concrete limitation of that solution;
simpler application coordination alone does not make a patch the default.

The current qualified family is XState `6.0.0-beta.1`, its Svelte binding
`6.0.0-beta.0`, generated testing `@xstate/test@2.0.0-beta.0`, and Jazz
`2.0.0-beta.11`. Manifests/lockfile own installed versions. Historical v5/alpha
records are provenance; recheck installed docs and native qualification on upgrade.

## Prefer native library behavior and small integration surfaces

The user reiterated this direction on 2026-11-17: Jazz is under active
development. Use Svelte, XState and Jazz as intended and keep SDK-specific
integration concentrated, so an upstream change has few application contact
points. Keep adapters thin and app schemas/permissions native; do not mirror
the SDK, build a universal facade or replace a library lifecycle with our own.
Reuse existing application workflows and native library facilities before
introducing another protocol or owner.

A missing SDK feature or an edge-case discovery is not automatically a task to
implement compensating infrastructure. Record the limitation, affected behavior,
version and evidence; defer it when current product requirements allow waiting
for upstream. Additional code needs a concrete application requirement that
cannot wait and the smallest supported solution. Do not build speculative
fallbacks, retry layers, compatibility frameworks or exhaustive defenses around
every SDK gap. On upgrades, look for custom code that native APIs can remove
before extending existing wrappers. Preserve actual data and settlement
requirements without generalizing them into hypothetical requirements.

## Shared version ownership

The root `pnpm-workspace.yaml` catalog owns exact runtime and shared tool versions.
Workspace dependencies use `catalog:` for those entries; library peer ranges still
express compatibility rather than selecting another installed runtime. Update the
catalog and lock together, qualify both app adapters and retain SDK-owned internal
dependency resolution. Do not pin a consumer independently to hide integration drift.

## Package integration

At existing Zod boundaries, infer DTO types and compose canonical fields with
pick/omit/extend/shape instead of redeclaring constraints. Retain whole-record
refinements at the appropriate boundary and keep relationship/eligibility policy
in named domain guards. Preserve error mapping and representation-sensitive bounds;
do not expose rejected input or raw parser errors in product responses/diagnostics.

Consume UI and Local First through supported public workspace exports. UI owns
generic presentation; Local First owns reusable identity/workspace/operation
foundations; apps own domain schemas, policies and operations. Keep app domains
out of shared foundations. Clipper extension-to-web sharing uses explicit public
exports from the existing private package; server and test modules stay private.
New/reworked boundaries need public contracts before adoption.

Peer-specific injected copies preserve consumer Svelte/SDK identities. Run
`pnpm build:libraries` after shared package edits and `pnpm monorepo:check-links`
after install. Keep the canonical lock's coherent SDK contexts; do not suppress
branded-type errors with casts. Verify packed exports as well as workspace links.
Remove superseded active artifacts with a qualified replacement; retain unrelated
historical/provenance fixtures and imported Git history.

## Formatting and project commands

Use each project's existing formatter/configuration, format only touched files,
and avoid unrelated rewrites. These are scoped tool choices, not competing
strictness rules:

| Project               | Tooling and entry                                                  |
| --------------------- | ------------------------------------------------------------------ |
| Website               | Existing two-space/double-quote/semicolon conventions; app scripts |
| Finance               | Its Prettier config; `finance:*` or app scripts                    |
| UI                    | Its Prettier/Svelte config; `ui:*`                                 |
| Local First           | Oxfmt/Oxlint with Svelte formatting; `dlf:*`                       |
| Clipper web/extension | Oxfmt/Oxlint with Svelte formatting; `clipper:*`                   |

Keep Svelte script/markup/CSS readable with multiline declarations and separation
between CSS rules. Never turn off Svelte formatting to make a migration pass.
Root default dev/check/test/build commands still invoke the website. Scoped
commands and release identities remain independent; no additional task
orchestrator is introduced.
