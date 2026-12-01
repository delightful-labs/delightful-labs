# Local First localization conventions

Follow the shared [copy approval and ownership rules](../localization.md) and
[Paraglide naming conventions](finance.md#paraglide-naming-and-presentation).
Use workspace nouns and creation wording; Finance's domain nouns and ordinary
record-entry wording are not library requirements. Reusable short templates must
still work grammatically in every supported locale.

The library owns internal controls, instructions, errors and accessible labels
for identity/workspace compositions. Consumers own app navigation, domain text
and operation explanations. UI receives caller-localized strings/snippets.
Keep component catalogs private; shared public labels require an explicit
supported contract. Do not import Finance's generated module or catalogs.

Presentation translates/formats reactively. Machines emit typed outcomes or
message descriptors and never retain translated strings. Locale changes update
visible and accessible text without restarting operations. Do not add controllers
merely to relocate message calls.

Before introducing catalog integration, settle packaging, generation, consumer
overrides, locale propagation/SSR isolation and supported locales. These rules
do not select a global locale singleton or impose routes/middleware on consumers.
For authorized changes, inspect renamed contracts/metadata/fixtures, compile
Paraglide and check types with the owning project's formatter. The
[original record](https://github.com/delightful-labs/delightful-labs/blob/e295804c/packages/local-first/.specify/memory/localization.md)
retains the Finance/UI adaptation provenance and examples.
