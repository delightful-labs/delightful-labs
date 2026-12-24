# Amount input grouping

## Requirements

- Show comma thousands separators while typing transaction and transfer amounts.
- Keep bindings and FormData as ungrouped decimal strings, preserving exact integer minor-unit conversion.
- Preserve empty drafts, unfinished decimals, decimal zeros, currency precision, native validation, default/reset behavior, disabled fields and accessible labels.
- Preserve cursor/selection during edits; deleting beside a comma deletes the adjacent digit. Defer formatting during IME composition.
- Accept correctly grouped pasted values; retain malformed or ambiguous grouping as invalid input.
- Keep the existing currency label and English-style decimal entry convention. Add no dependencies or visible copy.

## Design

DUI owns opt-in `InputCurrency.grouping`, string-only grouping helpers and editing behavior. A named hidden input supplies the canonical form value synchronously, including to ancestor input listeners. The visible text input owns validation and focus. Finance opts in at transaction and transfer callers and supplies a grouped display pattern. Canonical `parseAmountMinor` remains strict and unchanged.

## Checklist

- [x] Implement the shared opt-in input and document its public contract.
- [x] Enable transaction and all transfer amount fields with currency-aware display patterns.
- [x] Obtain implementation review before adding or running implementation tests, as required by the repository testing guide.
- [x] Add unit coverage for exact grouping, malformed paste and display/canonical patterns.
- [x] Add browser coverage for typing, insertion/selection, deletion at separators, paste, composition, immediate FormData, required/pattern validity, reset, disabled fields, bindings and edit defaults.
- [x] Run affected checks, package libraries and verify Finance integration with isolated dependencies and test storage.

No production data, catalogs or persistence schemas change. Finance enables grouping in its shared `TransactionFields`, which also supplies saved-transfer amount displays.

## Verification

The user authorized tests on 2026-12-24. Completed in the separate worktree with Node 24.22.2, pnpm 10.28.0 and frozen dependency installs. Configured localization plugins needed network access for generation; library packaging and Finance checks then passed without diagnostics.

- DUI: 21 focused unit tests passed (grouping helpers and existing currency input).
- Finance: 55 money unit tests passed, including grouped display patterns for USD, JPY, KWD and TZS; canonical parsing still rejects commas.
- Browser input coverage: 29 passed across desktop Chromium, mobile Chromium and mobile WebKit. One native clipboard permission check is skipped on WebKit because Playwright only supports that permission API in Chromium; input replacement and grouping validation still run on WebKit.
- Finance: 7 workflow tests passed on disposable port 5193: expense/income entry, repeated offline edit saves and reload, same-currency and cross-currency transfers, desktop/mobile sidebar links and saved amount display. Persistence assertions verify exact integer minor units for grouped input.
- DUI and Finance Svelte/type checks passed with zero errors or warnings; Finance test TypeScript check passed.
- Shared library packaging, package lint, workspace identity/link checks, Storybook build and Finance production E2E build passed.
- Formatting and whitespace checks passed.

The branch was rebased onto main `57884628` before PR creation. Qualification uses the current shared `TransactionFields` implementation and current lockfile-pinned dependencies. Valid grouping is removed from the bound value even when native currency-precision validation rejects the draft; no validation is relaxed.
