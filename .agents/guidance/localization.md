# Localization and copy

The stricter copy/catalog approval rule applies to every project. Before adding
or changing product strings, accessible labels, plurals, keys, catalogs,
localization configuration or generated localization output, obtain explicit
user authorization. A feature request, missing translation or silence does not
supply it. Do not bypass approval with hardcoded English, inline fallbacks,
secondary catalogs or speculative variants.

First search existing messages, action templates, nouns and usage sites. Propose
exact keys, wording, interpolation inputs and plural/context forms; explain the
usage location and why existing approved messages cannot serve it. Record the
approval and keep it scoped. Permission to remove one message covers only that
removal. Authorization for existing build/test generation does not authorize
new catalog entries or wording.

Keep reusable verbs, nouns and labels consistently named with explicit displayed
inputs (`subject`, `subjects`, `name`). Use actual counts for quantities and the
localization framework for grammatical number. Do not append English suffixes or
concatenate sentence fragments. Preserve complete, translatable status/security
instructions when a generic template would lose meaning. Reuse must not mislead.

## Ownership and translation

UI receives caller-localized labels/snippets. Local First owns composition copy;
applications own domain text, navigation and app-specific explanations. Consumers
must not reach into private component catalogs or import generated modules from
another app. No shared framework, process-global locale singleton or new strings
are introduced by this guidance.

This is one monorepo rule for every app and package. A machine owns text only when
its state selects that text: for example, Save / Saving / Retry on one control,
an instruction for the current setup step, or a failure message for the selected
outcome. Define and translate that text in state metadata, state-local resolvers
or transition-owned results. Its view selector publishes ready-to-render strings
and severity. Svelte renders those strings;
it does not call translation functions, resolve message keys or reconstruct
wording from domain statuses. Message keys/descriptors may be internal machine
inputs, but are not a rendering contract that requires Svelte to translate them.

Do not replace state-dependent message selection with an exported message registry,
a presentation-side status-to-label map or a translation controller. Generic shared
machines may accept consumer-localization bindings, keeping app catalogs private;
their states still own message selection and publish translated view data.

Fixed field labels, headings, navigation text and ordinary action labels belong
outside machines, even when the screen has a workflow. Prepare them in ordinary
localization functions at the existing host, load or view-composition boundary.
Those functions may interpolate a record name or count; interpolation alone is
not workflow-state selection. A view can combine this copy with a machine's
selected messages before Svelte receives it. Do not put fixed copy in machine
context, root metadata or state schemas, add states solely to hold copy, or
instantiate a machine just to obtain labels. A locale change alone is not a
workflow-state dependency.

Preserve the active locale as an explicit runtime fact where needed. Refresh
visible and accessible text on locale changes without restarting issued work.
Transient translated view data may live in a machine; do not store UI translations
as durable workflow status or business state. Render localized text through
Svelte's ordinary text escaping, never as raw HTML.

The former Finance/Local First presentation-translation exception is superseded.
Local agent files, package memories and historical migration records cannot
restore a different boundary. They link here for shared practice.

`pnpm monorepo:check-guidance` and CI also check Finance, Clipper and Local First
Svelte sources for runtime catalog imports. Type-only text contracts and native
locale formatters remain available. Keep new localization execution with its
owning state or ordinary host/load/view-composition boundary, according to whether
workflow state actually selects the text. The import audit enforces prepared
rendering text; it does not require machine ownership of every label.

## Message naming and reuse

Use plural-aware `nouns`, reusable `actions` and reusable `labels`. Do not keep
singular/plural label aliases beside the corresponding noun. A collection heading
selects its grammatical form without inventing a displayed quantity. Use `subject`
for an entity noun, `subjects` for a plural noun and `name` for a user/provider
assigned record name. Use the localization library's interpolation and plural rules.

Existing approved template examples are listed below. Availability in another app
does not authorize a missing key or new wording in the current catalog.

| Structure | Existing template / inputs |
| --- | --- |
| Filter/manage/select an entity | `actions.filter_subject`, `actions.manage_subject`, `actions.select_subject` with `subject` |
| All entities | `labels.all_subjects` with `subjects` |
| Entity name/type | `labels.subject_name`, `labels.subject_type` with singular `subject` |
| Save feedback | `status.saved_subject` or `status.saved_subject_name` with `subject` and, when displayed, `name` |
| Move a named record | `actions.move_up_name` with `name` |
| Daily total | `transactions.daily_total_amount` with `amount` |

Use Select for existing choices and Add for ordinary record entry. Create remains
appropriate for workspaces, identities and passkeys. Preserve approved contextual
validation/security instructions, proper names and persisted default names when
a generic template would change their meaning. Product nouns and feature copy
remain domain-owned; the engineering and translation boundary is shared.

For authorized catalog cleanup, inspect keys, machine metadata, callers and
fixtures together. Remove obsolete keys and aliases within the approved scope,
run the owning compiler, and check types and formatting.

## Catalog and tooling locations

These are current integration facts, not different rules or approval exemptions.
Keep bundled resources available during offline startup. Do not add or migrate
a translation dependency without the shared dependency approval.

| Consumer | Current catalog/tooling |
| --- | --- |
| Finance | Paraglide; `apps/finance/messages/{locale}.json`, with private `photo-cropper` and `image-editor` catalogs; app image-flow copy stays under `images` in the app catalog |
| Local First | Paraglide; private composition catalogs in `packages/local-first/messages/`; public text/override contracts keep consumer catalogs separate |
| Clipper web and extension | Shared i18next catalog `apps/clipper/apps/web/src/lib/localization/en.json`; typed `t()`, `action()` and `noun()` helpers in its sibling `index.ts` |

Paraglide placeholders use `{subject}`; i18next uses `{{subject}}`. Both use the
library's grammatical-number support and explicit interpolation inputs. Existing
compiler differences do not permit different ownership or Svelte translation.
Locale propagation and SSR isolation remain explicit integration responsibilities;
do not introduce a process-global mutable locale as a workaround.

Website content and typography are owner-controlled, with the existing
homepage/embed/portrait authorizations recorded in its entry file. Catalog strings
must not introduce unapproved editorial content or a visual direction.

Keep ordinary feedback concise. A successful local save is saved; retain
local/remote/unknown settlement internally without unsolicited replication notices.
An explicit separately approved sync-status design remains its own scope.
