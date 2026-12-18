# Delightful Labs workspace

Start here for every task, then read the applicable local entry and active
feature. The [migration record](specs/002-monorepo-agent-guidance/implementation.md)
tracks source imports and qualification; it is not permission for production cutover.

## Read by task

| Task | Authoritative shared guide |
| --- | --- |
| Scope, review, approvals, feature selection or conflicts | [Scope and approvals](.agents/guidance/scope.md) |
| Workflows, async effects, persistence, actor/resource lifetime | [State machines](.agents/guidance/state-machines.md) |
| Product wording, labels, messages, catalogs or locale callers | [Localization](.agents/guidance/localization.md) |
| Components, styling, native behavior or accessible interaction | [Accessibility and CSS](.agents/guidance/accessibility.md) |
| Tests, fixtures, browser environments or verification claims | [Testing](.agents/guidance/testing.md) |
| Types, dependencies, package boundaries, install or formatting | [Dependencies and tooling](.agents/guidance/dependencies.md) |
| PRs, CI selection, package releases or hosted changes | [Review and releases](.agents/guidance/releases.md) |

The user explicitly directed the stricter engineering rules to apply to all
projects. These guides own shared practice; weaker historical wording is not an
exception. Existing task-specific user approvals retain their scope and precedence.
Shared engineering guidance has one monorepo owner. Local entries link to these
guides and retain product/domain constraints and integration facts; they must not
define different translation or workflow ownership rules. Catalog locations and
formatter commands do not change that boundary. No constitution is globally adopted.
Amend a common practice in its shared guide and update affected links in the same review.

## Shared implementation rules

Never hand-write SVGs, SVG paths, or inline SVG markup. Use DUI's `Icon`
component with premade icon components from the existing icon library
(`tdesign-icons-svg`). This rule applies across all workspace apps and packages.

When an app needs a capability missing from DUI, propose a supported DUI API
change instead of adding an app-level workaround. The monorepo allows the shared
primitive and its consumers to be updated together. Keep reusable behavior in DUI
and domain behavior in the app.

## File placement

Technical designs, SDK investigations and migration evidence belong under the
owning feature's `specs/<feature>/`; the [record index](specs/005-code-quality-jazz-adoption/technical-records.md)
locates retained records. Dated records do not override current shared guidance.

- Do not create `docs/` directories anywhere in this repository.
- Keep agent instructions in `AGENTS.md`, `.agents/` or the existing scoped
  `.specify/memory/` files. Shared engineering rules live in `.agents/guidance/`.
- Keep requirements, plans, research, designs, reviews and verification evidence
  under the owning feature's `specs/<feature>/`. Update an existing record before
  adding another. Keep historical evidence clearly marked as historical.
- Link to shared rules and completion records instead of copying them into local
  guides or specs. Retain local requirements, qualification results and short
  historical warnings beside the records they qualify.
- Do not commit scratchpads, session summaries, ad hoc progress reports or
  standalone planning files. Use the conversation or temporary files for scratch
  work; retain only durable decisions and evidence in the owning spec.
- READMEs, installed agent skills/templates, GitHub PR templates and existing
  Storybook MDX entries serve their specific tooling/onboarding roles. They are
  not alternate homes for feature plans or agent reports.

Run `pnpm monorepo:check-guidance` after changing guidance or moving records.

## Project context

- Website: [apps/website/AGENTS.md](apps/website/AGENTS.md), owner-controlled
  typography/content and its local feature selector.
- Finance: [apps/finance/AGENTS.md](apps/finance/AGENTS.md), its constitution,
  money/tenancy/provider policies and local feature selector.
- Clipper web and extension: [apps/clipper/AGENTS.md](apps/clipper/AGENTS.md),
  its product/account/worker/extension contracts and coordinator feature selector.
  Both sibling app directories inherit that entry.
- UI: [packages/ui/AGENTS.md](packages/ui/AGENTS.md), generic presentation and
  version-qualified component/machine docs; it has no separate feature selector.
- Local First: [packages/local-first/AGENTS.md](packages/local-first/AGENTS.md),
  its scoped constitution, foundation contracts and local feature selector.

- Tags: [packages/tags/README.md](packages/tags/README.md), shared tagging domain
  rules and native mutation staging for Finance and Clipper; generic UI stays in DUI.

## Working in the workspace

Use Node 24.22.2 and pnpm 10.28.0. Root default dev/check/test/build commands invoke
the website; scoped commands are in [README.md](README.md). Use supported workspace
exports and run `pnpm monorepo:check-links` after installation. CI selection is
conservative for root, unknown or shared dependency changes.

Follow the shared [server and environment rules](.agents/guidance/testing.md#isolated-environments)
for development servers and disposable test fixtures.

Root `.specify/feature.json` selects migration work. Shared Spec Kit skills,
templates and helpers have one root owner. Run them from the target project or
set SPECIFY_INIT_DIR to its absolute path; never overwrite a sibling's selector.
The root constitution template is not active policy. Source history, inventories
and per-rule dispositions remain in the migration records.
