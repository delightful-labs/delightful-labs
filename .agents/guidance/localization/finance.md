# Finance localization conventions

Follow the shared [copy approval and ownership rules](../localization.md) before
catalog, configuration, generated-output or caller changes. Those rules take
precedence over consolidation instructions. This profile retains Finance's
approved catalog conventions; it adds no wording or generation authorization.

## Paraglide naming and presentation

Use plural-aware `nouns`, reusable `actions` and reusable `labels`. Do not keep
`labels.account` / `labels.accounts` beside `nouns.account`. Use the actual count
for quantities; a collection heading selects its grammatical form without
inventing a displayed quantity. Presentation translates and composes messages;
machines select typed keys/descriptors. Do not add controllers for message calls.

Variable-bearing keys name every displayed input consistently with placeholders
and caller arguments. Use `subject` for an entity noun, `subjects` for a plural
noun and `name` for an actual user/provider-assigned record name. Plural noun keys
remain entity names such as `nouns.account`.

| Structure                      | Approved key / inputs                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| Filter/manage/select an entity | `actions.filter_subject`, `actions.manage_subject`, `actions.select_subject` with `subject`      |
| All entities                   | `labels.all_subjects` with `subjects`                                                            |
| Entity name/type               | `labels.subject_name`, `labels.subject_type` with singular `subject`                             |
| Save feedback                  | `status.saved_subject` or `status.saved_subject_name` with `subject` and, when displayed, `name` |
| Move a named record            | `actions.move_up_name` with `name`                                                               |
| Daily total                    | `transactions.daily_total_amount` with `amount`                                                  |

Use Select for existing choices and Add for ordinary Finance record entry.
Create remains appropriate for workspace/passkey creation. Preserve contextual
validation, recovery/security instructions, proper/record names and persisted
default category names when a generic noun/template would change meaning.

Keep internal photo controls in their component catalogs, for example
`messages/photo-cropper/{locale}.json` and `messages/image-editor/{locale}.json`.
Finance owns modal titles, attachment validation, persistence feedback and other
consumer labels under `images` in `messages/{locale}.json`; consumers compose
shared format/size guidance without reaching into private component catalogs.

For an authorized catalog cleanup, inspect the whole catalog and renamed callers,
including contracts, metadata and fixtures. Remove obsolete keys, compile Paraglide,
format and check types within the user's approved scope. The
[original convention record](https://github.com/delightful-labs/delightful-labs/blob/e295804c/apps/finance/.specify/memory/localization.md)
retains the full consolidation examples.
