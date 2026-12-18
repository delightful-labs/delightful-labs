# Kiswahili support

User request: translate all language files required by Delightful Finance for use
in Swahili and add a language switcher to Settings. Tanzanian usage is the target;
questions about idiomatic wording go to a native Tanzanian reviewer.

## Behavior and implementation

- Bundle `en` and `sw` in Finance's main, photo-cropper and image-editor catalogs.
- Bundle `sw` in Local First's recovery catalog and accept explicitly supplied
  supported locales in its public recovery message factory. Preserve JavaScript
  boundary validation and host-owned locale isolation.
- Use the existing DUI Select within the drawer's Settings section, independently
  of workspace loading and permissions. Offer native language names with `lang`
  attributes: English (`en`) and Kiswahili (`sw`).
- Use Paraglide's existing cookie strategy and default document reload. Selecting
  the current language does not reload. Selection is a browser preference, not a
  shared workspace setting. Keep the current URL and workspace selection.
- Restore document `lang` and `dir` on mount because prerendered/cached shells
  start in English. Existing date and money callers use `getLocale()`.
- Translate labels and default-name messages without rewriting existing
  user-assigned or persisted names, account records, recovery phrase contents,
  money, or currency. Preserve security meaning and interpolation inputs.
- Keep existing UI primitives and styling. No new dependencies, financial
  workflows, schemas, permission changes or process-global library locale.

## Review and validation

The user's request explicitly authorizes translation catalogs, locale configuration
and generation. New switcher copy was separately submitted for approval:
`labels.language`: English `Language`, Kiswahili `Lugha`; native option names
`English` and `Kiswahili`. The user explicitly approved adding those strings in
the follow-up, and the Settings switcher is now applied.

Static work: inspect all keys, plural branches, interpolation variables, catalog
compilation, touched-file formatting, package output and types.

After implementation review approval, add/run focused checks:

- Local First recovery unit coverage: Swahili strings, locale isolation, overrides
  and unsupported JavaScript locale rejection.
- Finance browser coverage: English → Kiswahili → English through Settings;
  persistence after reload and navigation; native keyboard access and document
  language; unchanged workspace/account IDs; both languages' accessible labels.
- Offline cached shell restart with Kiswahili selected, recovery and editor labels,
  date/money formatting, and unchanged stored financial values.
- Inspect navigation.e2e.ts focus order because Settings gains a focusable control;
  ui-integration.e2e.ts manifest assertions and workspace settings fixtures.

## Tasks

- [x] Translate all four required catalogs and register `sw`.
- [x] Extend recovery locale support and repair cached-shell document language.
- [x] Apply approved Settings switcher copy and implementation.
- [ ] Native Tanzanian language review (see native-review.md).
- [x] User authorized testing with “do tests”; added affected unit/browser coverage.
- [x] Run focused unit tests.
- [x] Execute browser scenarios after the user updated sandbox permissions.

## Static validation record

- All four catalog pairs have matching keys, plural branches and interpolation
  variables (403 variants including the Finance schema metadata entry and language label).
- Both Paraglide projects compile with their existing cached plugins. The first
  isolated attempt could not fetch CDN plugins; compilation was repeated after
  copying only the existing plugin cache, without changing plugin configuration.
- UI and Local First package builds and publint pass. Workspace link validation
  passes after packaging (the initial unbuilt checkout had no UI dist output).
- Touched files pass their respective Prettier/Oxfmt checks and `git diff --check`.
- Applied the reviewed Settings switcher patch after copy approval; removed the
  temporary patch artifact.
- The user approved implementation testing in the follow-up: “do tests”.
- Recovery unit tests: 6 passed, including Swahili text, independent locale calls,
  override isolation and unsupported locale rejection.
- Finance unit tests: 39 passed across catalog completeness/generation, money and
  install-manifest suites.
- Browser-test TypeScript check and disposable production E2E build pass.
- Added mobile/desktop language switching, retained records, localized recovery,
  and cold offline browser-restart scenarios in tests/localization.e2e.ts.
- Updated Settings keyboard navigation coverage to include the language control.
- The first Playwright attempt could not start its server because the sandbox
  denied local listeners. The user then updated permissions, allowing the same
  isolated test command to run without application or assertion changes.
- All 10 selected browser tests pass: mobile and desktop language switching,
  preference persistence, preserved records, localized recovery controls, cold
  offline browser restart, drawer behavior and keyboard focus order.
- Combined focused coverage: 45 unit tests and 10 browser tests passed. Native
  Tanzanian wording review remains outstanding.

Browser command (from apps/finance, after preparing the isolated E2E build):

```sh
FINANCE_E2E_PORT=5196 FINANCE_E2E_PREBUILT=true pnpm exec playwright test tests/localization.e2e.ts tests/navigation.e2e.ts --project=application --workers=1
```
