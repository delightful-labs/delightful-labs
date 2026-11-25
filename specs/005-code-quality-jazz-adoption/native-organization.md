# R12 native organization

The subsequent [native tag batch](native-tags.md) is now implemented and qualified.
Statements below about retaining the tag-history workflow describe this earlier
organization batch at `7bf0e781`; current tag commands use native membership rows.

Status: implementation and scoped qualification complete. The user continued the authorized
implementation-and-test sequence on 2026-11-25. The completed preference batch
remains in the same worktree, with its own qualification record.

## Contract and cutover

Add nullable native `readingStatus`, `isFavorite` and `trashed` columns to
`libraryDocuments`. The successor favorite column distinguishes imported/new
values from the old writer's `favorite` column. Each command changes exactly one
field. Trash and restore change only `trashed`, preserving reading status,
favorite, tags, progress and content. Native Jazz resolves same-field conflicts;
independent fields do not share a conflict register.

Keep the public Document DTO, including its discriminated trashed shape. One
record projection derives it from native fields for every collection, direct
reader, annotation eligibility and extension consumer. While a successor field
is null, use its legacy document value as a read-only fallback. Do not persist a
fallback inferred from absent/partial history. New documents initialize all
three fields; new sample data writes native values directly.

| Field | Canonical contract | Native enforcement |
| --- | --- | --- |
| `readingStatus` | Existing `documentReadingStatusSchema` (inbox/later/archive) | Generated enum plus library owner/parent policy |
| `isFavorite` | Boolean | Generated boolean plus library owner/parent policy |
| `trashed` | Boolean | Generated boolean plus library owner/parent policy |

Null is the additive upgrade sentinel, not an application command. Creation
initializes all three fields. Existing legacy status/previous-status policy is
retained with the old schema; native mutations do not update that tuple.

Retain old columns and immutable history. A finite local import selects effective
legacy causal heads only for still-null fields. It never overwrites an observed
native value or declares that a partial replica has complete history. Later
bindings can import later-known heads for still-null fields. As with preferences,
the selected default is no dual-write compatibility: updated clients are
required for native organization edits. Old-column/log edits do not replace a
selected successor value. No production cutover or real-data modification is
authorized by this local implementation.

## Ownership before effects

The library's collection lifecycle owns identify → finite initialization → live
collection observation. Initialization uses the existing DLF owned-operation
and domain-transaction owners. Its domain chart reads local documents, skips
history if no fields need import, reads immutable legacy history outside the
native transaction query scope, selects missing-field patches, stages the
unconditional patch batch, and waits for actual local settlement. Global
receipts go to the existing sync owner and do not gate local readiness.

Shutdown before admission stops initialization; shutdown after acquisition
drains issued native work before releasing the library. An unavailable/failed
import publishes existing collection failure feedback rather than opening a
second transaction or replaying an uncertain import. Ordinary mutations retain
their current parent/scope checks, receipts and issued-write drain. Scalar
organization commands no longer observe history; tag commands retain their
existing history workflow until the separate tag batch.

## Required evidence

- Canonical enum reuse, generated additive migration and native private policies.
- Effective legacy import, concurrent legacy heads, missing/partial history,
  already selected native values and old-client writes after cutover.
- Cold old-schema persistent client upgrade with retained local-only edits.
- Two offline replicas, disk reopens, independent Trash/status/favorite edits,
  native same-field convergence and unchanged tags/content/progress.
- Library initialization failures, early commands, shutdown/read/local-settlement
  drain, stale scope and late observations.
- Static checks, unit/component/native suites, web, worker, packaged extension,
  sample-data and production offline restart suites. The documented baseline
  annotation remove/re-add failure stays separate and its assertions unchanged.

## Qualification results

| Check | Result |
| --- | --- |
| `pnpm verify` | Passed: vendor/format/lint, strict web/extension/service-worker checks, 1,008 unit tests, 34 component tests and production build |
| Cold persistent old-schema upgrade | Passed without query warm-up or authority; local-only legacy history imported and retained through old-schema writes and multiple reopens |
| Two offline persistent replicas | Passed: independent status/favorite/Trash, same-status conflicts, preference conflicts and progress; both disks reopened before actual authority reconciliation |
| Import/owner behavior | Passed: causal effective values, empty/partial history, later-known fields, selected native values, malformed history refusal, early-command rejection, local drain, scope expiry and later authority rejection |
| Worker / handover | Final source passed 32 browser tests and 6 native handover tests |
| Web | 71 unique cases passed: the 70-case campaign plus all 4 annotation cases on the final source, including the formerly failing remove/re-add case |
| Packaged extension | Final full run: 12 passed; see cold-toolbar qualification note below |
| Sample-data startup / restored clients | 2 passed |
| Production offline | Both builds and all 12 browser tests passed, including direct authority-native favorite reconciliation after two offline restarts |

The original offline oracle expected an organization-history row. It now polls
the authority's native `isFavorite: true` value for the exact document and also
asserts that no organization-history rows were created. Strict checks pass for
that updated test. The prior annotation failure was rechecked after the shared
query correction: all four unchanged annotation cases pass, so no web case is
left unqualified. The historical main-branch reproduction remains in
[validation.md](validation.md). Final annotation output is in
`/private/tmp/clipper-organization-annotations-final.log`.

Tag vocabulary/membership replacement is next. Resume-position representation
and the later projection/index measurements remain separate batches. These
changes are uncommitted; no publishing or production data operation was run.

This run re-fetched `origin/main` at `455b1ca4dec38b6413d191e8596117538ce958b4`;
the feature branch includes it. No dependency or patch was added.

## Browser query-composition correction

The unchanged tag/filter reload case exposed row withdrawal after removing the
organization-history subscription. The saved-content observer initially returned
two records after reload, then one and zero. A separate authority read still
found both documents with the expected native values and capture metadata. The
initializer completed normally; disabling it did not resolve the failure.

The interaction involves the second pending-extraction query, which constrained
`attachmentId` inside an included Document. The final implementation keeps the
existing metadata-root graph for complete saved records and uses that same
native query for pending extraction. The queue selects `attachmentId === null`
from the observation before decoding pending records. This removes a duplicate
filtered-include definition while retaining metadata admission and strict record
validation. It adds no cache, query warm-up, retry, timeout or SDK patch.

Alternative document-root and relationship-hop shapes did not pass both cold
reload and restored offline-profile scenarios; they are not retained. An extra
current-value subscription was also removed. This evidence is scoped to the
installed beta.1 query composition, not a claim to have proved an SDK root cause.
Both original browser scenarios pass unchanged with the shared captured-document
query; the full final-source campaigns below qualify the complete flows.

Temporary diagnostics and softened diagnostic-only projections were removed.
Evidence is in `/private/tmp/clipper-organization-count-diagnostic.log`,
`/private/tmp/clipper-organization-authority-diagnostic.log` and the paired
`/private/tmp/clipper-organization-shared-query-{account,discovery}.log` files.
The native delayed/mismatched metadata regressions in `document-records.test.ts`
and the original browser assertions remain intact.

## Cold extension-toolbar qualification note

The first packaged run passed 11 cases but timed out before the first bar in
the successive-toolbar case. Its existing sanitized trace showed completed
library disposal and a connection notification without an offscreen receiver;
that notification already has an explicit non-fatal path. The failure did not
reproduce in the unchanged isolated toolbar test, and the next full packaged
run passed all 12 cases unchanged. No timeout, assertion, extension logic or
retry behavior was changed. This records the transient result rather than
claiming that its underlying cause was fixed. Logs:
`/private/tmp/clipper-organization-extension-first.log`,
`/private/tmp/clipper-organization-extension-targeted.log` and
`/private/tmp/clipper-organization-extension.log`.
