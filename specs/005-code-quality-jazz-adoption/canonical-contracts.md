# R10/R11 canonical contracts and enforcement

## Investigation and design before implementation

Jazz beta.1 generates stored row/insert/update types, relationships, enums and
named transforms. It does not generate equivalent textual form validators,
expanded discriminated projections, released backup allowlists or untrusted
Worker/HTTP runtime parsers. Keep those boundaries explicit and compose the
shared predicates rather than constructing a universal schema adapter.

| Declaration                                                                                 | Kind and decision                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Finance `queries.ts` account/category/tag/transaction/transfer/check and organization types | Already `RowOf` generated tables/projections; retain. Organization deliberately omits operational restore metadata.                                                                                                                                                                  |
| Finance `validation/{accounts,categories,tags,identity,checks,transactions}.ts`             | Runtime domain/form/command inputs; retain `pick`/`extend`, centralize shared names, date-only values, workspace kinds and starter-category fields.                                                                                                                                  |
| Finance `contracts/worker-*.ts`                                                             | Bounded transport projections and commands, including strings, snapshots, bigint totals and discriminants; retain runtime validation.                                                                                                                                                |
| Finance `backup/workspace.ts`                                                               | Released field allowlist with source audit metadata, remapped references and separately encoded attachments; retain versioned format. Add restore preflight for canonical write fields before any target write; do not rewrite source archives or constrain export of legacy values. |
| Clipper `capture/{document,article,capture-document}-schema.ts`                             | Expanded joined DTOs, native organization adaptation and tagged readiness/content shapes; retain runtime schemas, generated types at typed DB calls. These are not stored-row mirrors.                                                                                               |
| Clipper `backend/jazz/document-record.ts`                                                   | Validates an unknown expanded graph, library binding, required attachment, native resume conversion and single capture metadata; retain.                                                                                                                                             |
| Clipper image/annotation row schemas                                                        | Runtime bounds/projections at DB, Worker and content-processing boundaries, with opaque native anchor source and conditional fields; retain parsers rather than replacing them with erased TS types.                                                                                 |
| Clipper `contracts/articles.ts` library status                                              | Remove repeated status literals; derive the active status from canonical document schema.                                                                                                                                                                                            |
| Clipper native status/preferences/tags/resume                                               | Prior R09/R12 batches already derive enums and use native fields/JSON/arrays, with generated DB types. No new parallel schema registry.                                                                                                                                              |

## Invariants and enforcement plan

| Invariant                                                        | Canonical predicate                                     | Application boundaries and native layer                                                                                               | Authority                                                                                                                                                                                                          |
| ---------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nonblank normalized account/category/tag/workspace/profile names | Shared trimmed nonempty name schema                     | Composed forms/commands and named write transforms; nullable profile remains optional. Identity read transforms preserve legacy rows. | Product input normalization, not an access rule. No claim of server trimming.                                                                                                                                      |
| Workspace kind                                                   | One constant enum                                       | Zod workspace/backup values and native organization/restore metadata enum                                                             | Native enum                                                                                                                                                                                                        |
| Account/workspace selectable currency                            | Existing USD/TZS account enum                           | Forms, native write transform, restore preflight                                                                                      | Native account matching enforces transaction currency/account agreement; no false claim that transform validates arbitrary clients.                                                                                |
| General persisted financial currency                             | Existing ISO currency validator                         | Transaction/check/transfer/import/backup paths and named transform                                                                    | Existing reference/currency agreement policies retained. General currency differs intentionally from selectable account currencies.                                                                                |
| Nonnegative safe minor units                                     | Existing safe integer contract, explicit shared maximum | All financial inputs and bigint named transform                                                                                       | Add supported native `gte`/`lte` policy checks for transaction insert/update and nullable legacy transfer amount fields. Prove serving-authority rejection with a client that deliberately bypasses app transform. |
| Date-only calendar values                                        | One ISO date validator                                  | Check/transaction forms, imports, backup and existing named date transform                                                            | Product date validation remains application-side. Relationship/financial authorization remains policy-owned; no unsupported server regex facade.                                                                   |
| Check number, external ID, provider count and provenance         | Existing dedicated predicates                           | Existing composed domain forms/imports/native transforms; IDs are not entity names                                                    | Existing check/reference/source immutability policies                                                                                                                                                              |
| Avatar bytes/type and paired upload/remove                       | Existing profile validator and enum                     | Existing profile workflows; canonical optional byte write transform for bounds                                                        | Identity access and native MIME enum; pair eligibility remains selected profile operation                                                                                                                          |
| Tenant/access/reference/transfer/attachment integrity            | Existing domain guards and full native policies         | Domain charts recheck within owned transaction                                                                                        | Existing membership/grant, same-tenant, matching reference, immutable endpoint and attachment-link policies remain authoritative                                                                                   |

Adding string/byte transforms changes write behavior, not stored column types.
Reads preserve historical values and existing replicas; no mass normalization,
record removal, schema cutover or archive rewriting. New writes trim names and
reject blank/oversize inputs. Restore validates all affected fields before
allocation/staging; errors must never report success. Native transaction failure
coverage must prove previously staged changes are not committed. Old clients can
still send raw product strings; server financial range/access constraints apply
independently of client transforms. No arbitrary-client authorization guarantee
is attributed to client-side validation.

## Implementation notes and retained boundaries

Account membership access now shares one enum across native schema, Worker and
backup contracts. Starter categories and embedded Check inputs compose their
existing canonical schemas. Native name and avatar transforms use the pinned
SDK's nullable wrapper (which skips null/undefined) and preserve identity reads.
Native transaction and nullable legacy-transfer ranges use `ValueHandle` and
supported comparison policies; no declarations or SDK runtime are patched.

The frozen pre-auth migration fixture originally imported the complete current
transform registry. Jazz correctly rejects new implementations its old schema
does not declare. Its import now selects a typed historical subset in a fixture
module; its compiled storage schema, source identity and permissions are retained.
This preserves the old-to-new authentication migration test rather than silently
regenerating the old fixture as the new schema.

Some plain stored strings intentionally remain: batch names can be absent/empty;
provider metadata, filenames and external identifiers have distinct semantics.
Selectable currency columns and Clipper image-status strings are not changed to
new stored enum types. Such conversions require a separate supported migration /
coexistence plan and offer no justified data cutover in this cleanup. Their
canonical application predicates/parsers remain; native enum use in existing
status/preferences and other newly authored fields is retained. This is not a
claim that unimplemented enum conversions have shipped.

The [stored-declaration comparison](evidence/canonical-stored-compatibility.json)
finds identical normalized stored schemas before/after named-transform adoption;
scalar optional shorthand and transform metadata are normalized explicitly.
This complements the native historical-read, rollback and authority tests. It is
not a production deployment or proof over every possible replica history.

The profile attribution fixture now represents unnamed profiles with nullable
absence, matching the existing public form conversion and canonical predicate.
Broken-image bytes remain nonempty invalid PNG data, so fallback and URL cleanup
behavior retain their original assertions.

### Explicit restore label behavior

An explicit restore creates new target rows and applies the same native write
transforms as forms/imports. Valid padded entity labels are trimmed on the target;
existing source rows, archive bytes and archived source-history payloads remain
unchanged. Reject blank labels before staging. The real alpha.59 v1/v2 fixtures
contain one tag named `  exact tag  `: the target expectation is explicitly
`exact tag`, with an independent assertion retaining the original source label.
Every other released financial field, mapped relation, audit/source record and
attachment byte retains its exact equality assertion. Do not add a custom raw
writer or validator bypass solely to reproduce padding in newly restored rows.
