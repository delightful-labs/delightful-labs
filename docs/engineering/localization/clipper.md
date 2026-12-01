# Clipper localization conventions

Follow the shared [copy approval and ownership rules](../localization.md).
Keep approved messages in `apps/clipper/apps/web/src/lib/localization/en.json`,
grouped by purpose. Use the existing `action()` and `noun()` helpers for approved
common labels; retain complete sentences for statuses, errors and language-specific
grammar. Let i18next select plurals with `count`.

Clipper's workers/machines select ready-to-render feedback; components render it.
Preserve this explicit boundary rather than importing the Paraglide descriptor
convention. The earlier authorization to consolidate existing copy and establish
initial action/noun vocabulary is historical, not permission for future strings.
