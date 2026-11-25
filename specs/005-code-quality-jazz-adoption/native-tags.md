# Native tag vocabulary and membership

The subsequent [native resume batch](native-resume.md) is now complete and
qualified. The sequencing statements below describe this tag batch at
`e8c86e75`; current next work is R02 projection measurement and optimization.

Status: implemented and qualified on 2026-11-25, following commit `7bf0e781`. Scoped user
authorization includes implementation and tests. No deployment or data disposal.

## Representation and cutover

Add `tags(libraryId, key, name)` and
`documentTags(libraryId, documentId, tagId, assigned)` with native relationships.
One stable UUID identifies a library/key, and one identifies a document/tag pair.
Reuse Clipper's existing SHA-256/truncated UUIDv8 policy with distinct versioned
JSON-array domains. Preserve article IDs byte-for-byte. Use supported native
transactional upserts, never query-then-insert uniqueness. No new dependency.

The public beta.1 exports provide upsert, but no general scoped-ID derivation.
The existing article identity digest is extracted into `capture/scoped-id.ts`;
its old input domain and output are unchanged. Tag domains are
`['clipper.tag.1', libraryId, key]` and
`['clipper.document-tag.1', libraryId, documentId, key]`. JSON arrays avoid
delimiter ambiguity, the first 128 digest bits receive UUID version/variant bits,
and `tagVocabularyId`/`tagIdentity` are the only domain-ID constructors.

Keep Unicode NFC/full folding `cf-1.1.2`, 64 code-point bounds, one shared spelling,
AND filters, and vocabulary after removal/Trash. Normal edits update one native
membership boolean. Reuse an observed vocabulary spelling; unseen concurrent
creation and same-membership edits use Jazz's native conflict resolution. There
is no application UUID/time precedence, rename UI, or active tag history writer.

Old clients continue to retain/write historical rows, but updated clients are
required for edits after cutover. No dual-write protocol is selected. Immutable
legacy operations remain stored and are read only during finite initialization.
Import historical vocabulary and effective causal membership heads into locally
missing native rows, including false assignments. Never overwrite an observed
native membership/name. Do not infer global absence from a partial replica;
later bindings may import newly known associations, and only locally known
document parents admit membership import. Native concurrent writes/imports use
native conflicts; no remote preflight or global absence claim.

## Ownership before effects

Library collection initialization remains owner of readiness and issued-write
drain. Extend its finite initialization domain: read native organization and tag
facts -> read retained history -> derive import identities -> assess missing
patches -> PREPARED -> await DLF STAGE -> native staging -> receipt. DLF owns
acquisition, commit, local durability, rollback and uncertain custody. No child
actor is manually started from an async I/O leaf. Scope is checked at admission,
completion and commit; shutdown waits actual settlement before observations.

Organization command owner snapshots input, obtains operation UUID, admits scope,
prepares tag association IDs, then invokes the existing owned transaction. The
domain reads document and vocabulary in that transaction, checks parent/scope,
and stages the selected scalar or native membership. Shutdown during preparation
drains preparation without opening a transaction; issued transactions retain
existing DLF cleanup and receipt behavior.

Collection owns one native tags-with-memberships subscription alongside captured
documents, waits for both observations, and projects DTO tags/vocabulary. No
legacy live subscription or causal winner projection remains. Existing library
row observations drive search invalidation and form selection; fake data writes
the same native model. Owner and same-library reference policies apply to both
tables. No UI copy, dependencies, SDK patches or new persistence engine.

The transaction domain makes vocabulary read, missing-vocabulary creation and
membership staging explicit states. The selected creation and membership writes
share one transaction. Updating an observed membership does not rewrite its
vocabulary name. The retired `projectTags` live causal projection is deleted;
`capture/legacy-tags.ts` retains only the parser and effective-state calculation
needed for finite import.

## Contract and enforcement map (R10/R11)

| Contract | Owner/enforcement |
| --- | --- |
| NFC, full case folding, key version, name bounds | Canonical `capture/tags.ts`; command admission, native DTO decoding and composed legacy schema |
| One association identity | Versioned scoped digest plus native primary row ID/upsert; no query-based uniqueness claim |
| Membership boolean, UUID and relationship types | Native schema/generated bindings |
| Owner privacy and same-library document/tag references | Native read/insert/update policies; native policy tests |
| Vocabulary retention | Delete denied for both tables; unassignment changes only `assigned` |
| Known native values survive initialization | Missing-row selection inside the initialization transaction; no default membership rows from absent history |
| Native spelling and membership conflicts | Jazz beta.1; persistent two-replica qualification, with no assumed UUID/timestamp winner |
| Search/filter/form consistency | Native tags-with-memberships observation -> library rows -> existing search invalidation and canonical single-selection diff |
| Write admission, local receipt, rejection and shutdown | Existing library/owned-operation/DLF transaction charts |

The native string DSL does not express the Unicode key/name relationship or a
cryptographic ID equation. Those remain narrow application contracts; owner
policies are not advertised as enforcing them against arbitrary raw owner SDK
writes. No schema transform or dependency patch is introduced to emulate that.
Native identity tests cover the supported application writers, including racing
first creation. No table/history deletion, history truncation, rename product
flow, index change or large-library performance claim is included.

## Qualification

All final checks passed with Node 24.22.2 and pnpm 10.28.0 in the isolated review
worktree. `origin/main` was refreshed and remains included at `455b1ca4`.

| Command | Final result |
| --- | --- |
| `pnpm verify` | Vendor/format/lint, web/extension/service-worker types, Svelte zero errors/warnings, 1,014 unit tests, 34 component tests, production build |
| `pnpm test:e2e` | 71 cases across all 11 suites; no exclusion or retry campaign |
| `pnpm test:offline` | Both production builds and all 12 browser cases |
| `pnpm test:extension` | All 12 packaged extension cases on the first full run |
| `pnpm test:worker` | 32 worker browser cases and 6 native handover cases |
| `pnpm test:fake-data` | Both browser cases |

Native tests qualify one row per canonical association, equivalent Unicode
spellings, vocabulary after the final removal, independent Trash, same-library
references, foreign reads/writes and denied deletion. Import tests qualify
effective legacy heads, removed vocabulary, preserved native name/membership,
later-known associations and refusal of malformed history before staging. A
native transaction test deliberately supplies one incomplete local document
observation: vocabulary imports, membership waits for a known parent, and a later
binding imports it. This is a controlled observation boundary, not a claim to
exhaustively enumerate partial-replica schedules.

`tags-migration.test.ts` opens the immutable full old schema from `a5bcd96a` in a
persistent native client, writes local-only legacy assignments/removal, closes
the store, and opens the current schema with the authority unreachable. It
imports effective state without query warm-up, makes a native edit, reopens the
old schema and queues another historical edit, then reopens current again. The
native selection and old rows survive. The generated fixture remains unchanged;
the migration's partial witness is not used as an old application schema.

The persistent two-replica campaign independently creates the same unseen
Unicode tag/membership, edits different keys and makes opposite edits to an
existing membership. Both disks close/reopen offline before reconnecting. Real
remote-tier reads establish one vocabulary row and membership per key, surviving
independent edits and native name/membership convergence. It accepts either
native conflict winner; it does not infer ordering from clocks or UUIDs, or
acceptance from merely opening a connection.

The production shell campaign now removes a tag and adds another with both
servers stopped, then closes/restarts the entire browser a second time. It
checks retained chips, reconciles to an independent restored profile and checks
exact authority membership booleans, retained vocabulary and zero new legacy
operation rows. Existing search, Unicode form diffs, filters, Trash/restore,
cache rebuilding, partial/unanswered startup, later permission rejection,
annotations, reader and extension scenarios all pass.

Final logs are `/private/tmp/clipper-tags-{final-verify,e2e,offline,extension,worker,fake-data}.log`;
the focused native log is `/private/tmp/clipper-tags-native-final.log`.
`git diff --check` passed. All owned fixture listeners were drained. No production
schema publication, deployment, data reset, push or merge occurred. The next
model batch is nullable native JSON resume position; projection/index work waits
for that final model.

Supported API reference: [Jazz writes](https://jazz.tools/docs/writing/writing-data)
and the installed `jazz-tools@2.0.0-beta.1` transaction declarations. Conflict
qualification must use the pinned runtime; current online docs alone do not
establish its ordering.
