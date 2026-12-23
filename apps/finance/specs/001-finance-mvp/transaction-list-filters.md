# Transaction list filters and search

## Requirements

Expense and income lists support inclusive start/end dates, the overview's Last 7
days and Last 30 days presets, category, currency and text search. Initially all
dates, categories and currencies are included. Show the currency filter only when
the account-scoped list contains more than one currency. Empty date bounds are
open-ended; reversed bounds show the existing date-range error. Search ignores case and extra
whitespace and requires every word to occur across description, memo, category
name or tag names. All controls combine, within the existing workspace and account
scope. Filter before grouping, daily totals and pagination; changes reset page 1.
Filters live in URL query parameters so pagination and reloads retain them.

## Design

TransactionView retains Jazz subscriptions and URL binding. TransactionListFilters
is pure presentation and reuses DateRangeFilter. The synchronous filter helper
has no persistence, authorization, asynchronous workflow or acquired resources;
the machine-first gate does not require a statechart for this transformation.
Transfer-pair lists and the overview remain outside this focused implementation.

## Review and verification

- [x] Implement filtering, controls and expense/income integration.
- [x] Approve search localization: `actions.search_subject`, “Search {subject}”.
- [x] Review implementation before adding or running tests.
- [x] After approval, add filter-helper unit tests for boundaries, combined filters,
      whitespace/case, multiple search terms and missing optional text.
- [x] Inspect `tests/features/transaction-list.e2e.ts` and update
      `tests/transaction-workspace.e2e.ts` for filters, presets, pagination reset,
      daily totals, retained URL state and mobile controls.

Five filter-helper unit tests and eight Playwright tests pass. Four new browser
cases cover expense/income filters at desktop/mobile sizes, combined text fields,
dates/category/currency, filtered totals, presets, invalid ranges, empty results,
pagination reset/retention, reload retention and mobile overflow. Four existing
regressions cover empty lists, account/workspace changes, historical category/tag
names, currency totals and drawer pagination through selection/creation/reload.
Browser verification uses the disposable agent server at port 5186.
Svelte checking reports zero errors and warnings; test TypeScript checking,
Prettier checking and `git diff --check` pass.
Browser coverage uses real-clock relative dates and USD/TZS accounts,
matching the current account schema. Category and currency controls use the shared
`actions.filter_subject` message so their names distinguish them from editor fields.
SvelteKit shallow URL observations use `page.shallow?.url ?? page.url` so filtering
and pagination update immediately after a shallow query change.

## DUI control correction

The search field now uses DUI InputText with type search; category and currency
use DUI Select. DateRangeFilter already uses DUI InputDate and Button. The
fieldset resets its native border, margin, padding and minimum inline size; legend
padding is also reset. Accessible control names and callbacks remain the same.
After user approval, eight unit tests pass, including three component cases for
zero, one and multiple currencies. All four expense/income filter browser cases
pass at desktop/mobile sizes using the DUI controls, including single-currency
filter absence, multiple-currency visibility, the fieldset border/spacing reset
and mobile overflow assertions. Svelte checking reports zero errors and warnings;
test TypeScript, formatting and diff checks pass. The earlier four existing list
and drawer regression results above precede this presentation correction.

## Composable radio date choices

Implemented follow-up: use the merged DUI RadioGroup and RadioItem for Last 7 Days,
Last 30 Days, and a custom date range in the shared DateRangeFilter. Only the
custom choice reveals the existing start/end inputs. Presets retain inclusive
calendar-date calculations and the current callbacks; custom selection prefills
the active bounds without changing the effective range. Empty bounds continue to
mean unrestricted transaction dates. The overview keeps its initial 30-day range.

Keep the selected choice in sync with externally supplied bounds and retain an
explicit custom choice while editing, even when the bounds match a preset. This
is local input/disclosure state in the pure DateRangeFilter; it introduces no
async workflow, actor, Jazz subscription, authorization decision, or persistence.
The existing URL and overview session storage continue owning the actual bounds.

Use the packed DUI snapshot from merged UI PR #14 and remove the superseded
archive. The date choices now use `labels.last_week` (“Last week”),
`labels.last_month` (“Last month”), and `labels.custom` (“Custom”). The previous
custom and counted-day messages, including their unused day noun, have been removed.
Paraglide regeneration is authorized; other labels reuse existing messages.

Review checklist:

- [x] Create an isolated Finance worktree and feature branch.
- [x] Update the vendored DUI dependency and its lockfile peer reference.
- [x] Approve the custom-option localization and Paraglide regeneration.
- [x] Implement the shared radio choices and conditional date fields.
- [x] Review implementation before adding or running tests.
- [x] After approval, update the filter rendering/overview rendering cases and
      transaction-workspace/expense-overview browser scenarios for radio roles,
      conditional fields, preset dates, custom edits, retained bounds, and mobile
      layout; run only the relevant checks.

Implementation review: DateRangeFilter alone composes the three radio items and
conditionally renders the existing date inputs. Its derived choice recognizes
both presets from the supplied bounds; local snapshots retain the observed and
requested custom bounds while the parent propagates input changes. This keeps
the fields mounted and focused, including when edited dates match a preset. Selecting
custom only opens the inputs; it does not change the date range or reset other
filters. Preset callbacks and custom input callbacks retain their existing owners.
No actors or actor helpers changed. The user approved implementation and testing.

Affected coverage inspected and updated after approval:

- `src/lib/components/filters/transaction-list-filters.test.ts`: add radio and
  custom-field disclosure assertions alongside the existing currency coverage.
- `src/lib/components/reports/expense-overview.test.ts`: the default 30-day range
  now appears as a checked radio rather than date-input values; retain boundary
  filtering and financial-total assertions.
- `tests/transaction-workspace.e2e.ts`: replace preset button locators with radio
  locators, assert range state through the URL while fields are hidden, select
  custom before editing bounds, and cover desktop/mobile disclosure and reload.
- `tests/expense-overview.e2e.ts`: update preset roles, open custom fields before
  manual edits, and verify restored preset selection and retained actual dates.
- `src/lib/filters/transaction-list-filters.test.ts`: pure filtering logic is
  unchanged; inspect it as a related boundary-regression check after approval.

Static validation passes: Paraglide generation, application/Svelte checks (zero
errors or warnings), service-worker TypeScript checks, production build, focused
source/catalog/package formatting, and diff whitespace checks. The isolated
in-memory review server is running at `http://127.0.0.1:5192`.

Approved verification passes: 20 unit tests in the date-range controls, transaction
filter controls, expense overview, and pure transaction-filter suites; seven
Chromium browser scenarios cover three overview flows plus desktop/mobile expense
and income list filtering. Coverage includes preset selection and keyboard
navigation, hidden/revealed date fields, custom focus retention when dates match
a preset, inclusive range results, URL reload, overview navigation persistence,
invalid/empty ranges, category/currency interactions, and mobile overflow.
Test TypeScript checks, E2E scope audit, focused formatting and whitespace checks
also pass.

The browser checks caught and verified a custom-input remount/focus bug during
URL-bound date propagation. The disclosure now recognizes both the current and
just-requested custom bounds, keeping the active field mounted during updates.
Unit/static preparation also replaces SvelteKit's generated Jazz connection
settings; the isolated agent was refreshed after those checks before the final
browser run. The user's development server and data were not changed.

## Combined activity and transaction charts (December 22, 2026)

The owner approved name links from the account/category/tag management tables,
a tag dropdown, charts on the income/expense index pages and a combined activity
list on Overview. Transaction detail selection replaces the chart in the existing
workspace; the desktop list drawer remains available and mobile index pages show
the chart above the list. Native links retain workspace and URL filter scope.

The existing application worker owns observed transaction/tag facts, URL-derived
filters, grouping, pagination and chart projections. Svelte renders bounded views
and sends existing scoped filter/page intents. No new asynchronous operation,
resource lifetime or persistence owner is introduced. Existing read readiness,
failed observations and scope retirement continue to bound these projections.
Tag matching uses native tag IDs, including historical tags, rather than names.
Filters combine before pagination and reset to page one on changes.

Overview includes both transaction kinds, labels each kind, links to the matching
detail route and computes daily net totals per currency. Account name links use
an explicit account URL filter over authorized observations, replacing the sidebar's
display selection for that link. Without that filter, sidebar selection applies.
Transfers remain visible in activity; their linked rows are excluded from charts.
Each chart uses one currency at a time, offers currency selection and retains
integer totals. Empty date bounds mean all dates, matching transaction lists.
Category/tag names open the matching kind's list with that stable-ID filter.

Implementation and static verification are separate from browser qualification;
existing historical verification above does not qualify this change.

### Verification for the December 22 change

The owner authorized testing of all changes. The focused Finance run passed 185
unit/component tests in 12 files; DUI's TagManager contract tests passed all 3
cases. Coverage includes combined integer totals per currency, URL round trips,
page reset, exact tag-ID matching despite duplicate names, missing/historical
choices, account display scope, report kind selection, unavailable observations,
header composition, escaped accessible labels and default/custom DUI slots.

Native Playwright coverage used the disposable backend on port 5191 with fresh
browser contexts, preserving the protected 5173/5174 environment. The initial 20
cases passed; a final 13-case run passed after strengthening pointer, tag-pagination
and transfer checks (11 overlapping cases; 22 distinct passing scenarios overall).
Desktop/mobile checks cover the moved account trigger and modal behavior, absent
sidebar trigger, icon-only actions with translated text and decorative glyphs,
rename/cancel/archive/restore, linked names, empty/archived filter choices, chart
selection and persistent arc nodes, detail replacement, URL/reload retention,
pagination, focus, date errors and viewport bounds. Native transfer tests confirm
that activity retains linked endpoints, charts exclude both endpoints, and
unlinking restores ordinary chart totals.

Verification fixed duplicate date-range announcements by giving the index chart
one feedback owner, and kept chart keys/order stable while filtering. Account
name links retain the table's original cell semantics, avoiding unrelated changes
to existing account-table consumers. The superseded ExpenseOverview component
was removed; its rendering coverage now exercises TransactionChart.

Finance and DUI Svelte checks, test TypeScript checks, touched-file formatting
and `git diff --check` passed. Existing shared-library builds and the native
production fixture builds also passed. No production financial data or user
servers were changed.

### Dialog editing and CI follow-up

The owner requested modal editing and fixes for the PR's failing CI. Category/tag
lists opt into DUI TagManager's dialog presentation; other consumers retain inline
editing. The existing DUI Dialog owns native focus, Escape/backdrop dismissal and
teardown. TagManager owns the selected record, text draft and disclosure only.
Existing worker classification forms own reset, validation, eligibility, writes
and feedback. Opening editing sends their existing RESET event; submission still
emits the existing rename intent. Busy submission disables fields/Save without
closing the dialog or cancelling the write. Save keeps the modal open for errors
or saved feedback. Cancel/dismissal closes editing; reopening starts from the
current record name. Scope changes and record/access withdrawal close the editor.
The same feedback snippet moves between the list and dialog rather than creating
two announcement owners. No new asynchronous workflow or persistence is introduced.

The follow-up moves the transaction detail Back to List link into the existing
floating controls beside Save and retains the current workspace/account/filter
query. New income/expense forms use native autofocus on Amount, the first field;
DTO updates do not reapply focus. Browser coverage confirms focus and a memo
draft survive a new account observation at desktop and mobile sizes.

Tag autocomplete preserves its open intent across transient visual viewport
panning while hiding an offscreen popup. Finance supplies historical tag labels
through DUI's optional selectedOptions metadata, separate from eligible options.
Removing a historical selection no longer makes it an eligible suggestion. Both
regressions failed before the fix. Standalone mobile fixtures include the same
viewport metadata as the app.

Follow-up verification: 17 Finance native browser cases passed, including all
previously failing navigation, tag-history and workspace-deletion cases; 17
presentation cases passed; all 3 mobile WebKit tag regressions passed; and all 14
existing DUI tag input cases passed in Chromium/mobile WebKit. Six DUI unit tests
and four authority-confirmed workspace-deletion tests passed. Finance and DUI
Svelte/type checks, test TypeScript checks and shared-library builds passed.
The original CI workspace-deletion timeout did not reproduce in the isolated
native run; the hosted rerun remains the check for that failure.

The hosted follow-up exposed a sharing-test helper that still addressed inline
rename fields. It now uses the dialog, waits for saved feedback, dismisses it and
checks focus returns to the renamed row before archiving. Both local-first and
provider sharing scenarios passed locally through collaborator edits, access
removal and leaving; the test TypeScript check passed.

The hosted source rerun also passed the original workspace-deletion failure
(13.2s), both navigation fixes and presentation coverage. Its remaining two
application failures expected the detail Back to List link to disappear on
desktop. The income/expense tests now verify one link aligned with Save at both
390px and 1280px, preserved page/workspace navigation, and absence on index/create
pages. Both updated scenarios passed locally. Production code was unchanged by
these final sharing/back-link test corrections.

### Home Screen tag autocomplete follow-up

The owner reports iOS 26.6.2 in the Home Screen app: typing shows no suggestions
until Add Tag is pressed. The prior ordinary mobile WebKit component and real
transaction-form tests pass; those runs do not exercise an actual iOS software
keyboard. A focused geometry regression reproduces the hidden list with a
keyboard-sized visual viewport and WebKit's differing client/fixed origins
([WebKit 257375](https://bugs.webkit.org/show_bug.cgi?id=257375)). Its input stays
focused and visibly on screen, but the old clipping check hides its suggestions.

DUI owns this synchronous placement operation and its existing observer lifetime.
Focus/typing with eligible matches opens the list; viewport movement repositions
it; blur, Escape, outside interaction and tag commitment retain their existing
dismissal behavior. Positioning measures the open popup at CSS origin zero, then
converts the input bounds to that same coordinate system before clipping and
placing. This adds no browser-version detection, app state or dependency.

Verification on the follow-up: the new keyboard-origin regression failed on the
merged code (hidden suggestions while the input remained focused) and passed
after the placement correction. All 18 Finance presentation cases, all four
mobile WebKit tag cases, four real income/expense entry cases in touch Chromium
and mobile WebKit, and all 14 shared DUI tag-input browser cases passed. Finance
and DUI Svelte/type checks, test TypeScript checks, test-scope checks, shared
library packaging and the native fixture build passed. The regression models
WebKit's coordinate difference with real DOM geometry and visual-viewport
offsets; it is not a physical iOS 26.6.2 Home Screen verification. That on-device
confirmation remains pending.
