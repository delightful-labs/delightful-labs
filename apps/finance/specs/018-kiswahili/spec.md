# Kiswahili support

Translate every language catalog required by Delightful Finance and add a language
switcher to Settings. Target everyday Tanzanian Kiswahili; retain a native-review
question list for financial terminology, security instructions and noun agreement.

## Behavior

- Bundle `en` and `sw` in Finance's main, photo-cropper and image-editor catalogs.
- Bundle `sw` in Local First's recovery and sharing catalogs. Its public recovery message
  factory accepts explicitly supplied supported locales, validates JavaScript
  callers and preserves host-owned locale isolation.
- Use DUI Select in the drawer's Settings section, independently of workspace
  loading and permissions. Offer English (`en`) and Kiswahili (`sw`) with native
  language names and `lang` attributes. Label the control Language / Lugha.
- Save the browser preference through Paraglide's existing cookie strategy and
  use its default document reload. Selecting the current language does not reload.
  Keep the current URL and workspace selection.
- Restore document `lang` and `dir` on mount because prerendered/cached shells
  start in English. Existing date and money callers use `getLocale()`.
- Preserve financial values, account records, recovery phrase contents, currency,
  and existing user-assigned or persisted names. Changing the language does not
  translate old category or workspace names.
- Preserve security meaning, message keys, plural branches and interpolation
  inputs. Include current attachment/PDF, backup and deletion wording.
- Keep existing UI primitives and styling, public package boundaries and the
  existing financial workflows, schemas and permissions.

The user explicitly authorized translation catalogs and language configuration,
approved the new Language / Lugha labels and native option names, and authorized
implementation testing. Native wording review remains outstanding; see
[native-review.md](native-review.md).

## Verification

The focused checks cover:

- Catalog key, plural-branch and interpolation parity for all five catalog pairs;
  generated Swahili messages, noun forms and editor controls.
- Recovery text, independent locale resolution, overrides and unsupported locales.
- Existing money and install-manifest regressions.
- Mobile and desktop English → Kiswahili → English selection, preference
  persistence, retained records, localized recovery controls and document language.
- A full browser-process restart offline with the saved Kiswahili preference,
  cached page shell and original account record.
- Settings keyboard focus order, drawer dismissal, viewport changes and navigation.

Shared package builds, workspace-link validation, Finance and browser-test type
checks, and touched-file formatting supplement the automated behavior checks.
The integration baseline is `b22d5d0a` (main including shared invitations and Jazz beta.11).

Against that baseline, 60 focused unit tests and all 10 selected browser tests
pass. Shared library builds, Finance type checks, browser-test type checks, the
isolated production E2E build, workspace links and touched-file formatting pass.
The integration translates sharing controls and supplies the host locale to the
sharing label/action factories. Recovery retains its explicit localized message
binding through the shared component's machine-owned presentation API.
