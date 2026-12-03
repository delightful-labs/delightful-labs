# EPUB Worker contracts

Design contract for [the feature](../spec.md), extending the existing application
Worker protocol and reader leases. Exact TypeScript/Zod declarations follow native
API qualification. These are internal command names, not proposed product copy.

The [workspace EPUB package](package.md) owns format interpretation and bounded
chapter/resource preparation. This document describes Clipper's host protocol.
Its parser child invokes package exports with limits/profile/cancellation and
adds operation/generation correlation. The package receives no account/library,
Document/Chapter IDs or native transaction handles and does not create Workers.
Map normalized package paths and preparation versions into admitted Clipper
relationships at the application boundary. Localized feedback and persistence
settlement remain Clipper responsibilities.

## Scope and correlation

Use the existing account/library binding and command envelope. Every report is
correlated with that binding, import operation identity and generation. Reader
reports additionally identify the admitted Document, chapter and DOM lease.
Validate file metadata and all untrusted payload bounds at the receiving boundary.
Reject stale reports before any render, mutation or navigation effect.

Native sessions, transactions and handles never cross into UI domain state. Clone
File/Blob references through postMessage where supported. Keep hashing, extraction,
validation, preparation and native writes in their owning Workers.

## Import commands and outcomes

### B3 implementation review

The user approved this implementation and its tests on 2026-12-02. The library
owns a single invoked import operation; its generation increases on admission.
The parser uses DLF's browser job owner, with a 45-second host deadline and
termination acknowledgement before completion. Hash/read/preparation results
are checked against withdrawal and the captured library binding before advancing.
Storage and ordinary organization children use DLF's owned-operation controller:
withdrawal forwards SHUTDOWN and keeps the invocation alive until settlement.
Unknown settlement prevents another import in that library owner. The terminal
projection carries operation identity and an available Document ID for B4; B3
does not navigate or introduce product messages.
The library's draining state also suppresses an already-queued successful child
completion after Cancel. Unknown settlement keeps its identity instead of being
relabelled cancelled; receipts are still handed to the existing sync observer.

After B2, add one library-owned finite import operation to the existing Worker
protocol. This batch wires the Blob command, canonical exact-file lookup, the
qualified parser child, native storage and ordinary Trash restoration. It does
not add product copy, a file-picker component or the book route; those remain B4.

The operation's states are admission → hashing → local matching → existing-book,
restore or parsing → storage preparation → native storage/settlement → terminal
report. Bind the whole operation to the current account/library, operation ID and
generation. Admit one import at a time; a second command must not replace an
issued operation. Hash the original bytes in the application Worker before
starting the parser. Derive the same library-scoped Document identity as B2;
matching a readable exact archive skips both parsing and replacement writes.

Invoke the existing organization owner for a matching book in Trash. Wait for its
local durable result before reporting an available book. A restore failure must
not select the new-book path. A new file uses the actual B1 parser Worker through
an owned child, then calls B2's transaction stage with the retained original bytes.
The parser's hard host deadline/termination concerns only unissued preparation;
it cannot acknowledge cancellation of native writes.

Cancellation, scope replacement and shutdown withdraw delivery/navigation first.
Before storage, abort/drain the parser and discard transient results. Once a
restore/storage operation is issued, keep its native owner alive, forward the
withdrawal and consume its actual settlement. Preserve unresolved transaction
custody and the original operation identity; do not replay automatically. Reject
late parser reports before storage admission. Qualify exact repeats without
annotation/position resets, Trash restoration, malformed/stalled parser failure,
stale reports, cancellation on both sides of commit and scope replacement.

### B3 qualification — 2026-12-02

The [focused hosted job](https://github.com/delightful-labs/delightful-labs/actions/runs/46931259011/job/143640505840)
passed on `42213ba2`, including the library's queued-completion cancellation guard:

- All 45 browser cases passed across Chromium, Firefox and WebKit: the existing
  36 parser/corpus cases and nine nested application/parser Worker cases covering
  preparation, invalid input and cancellation. The nested fixture deliberately
  stops at the storage boundary; it does not claim browser-native persistence.
- All 26 storage/import/lifecycle tests passed across five files. These include
  B2's 12 native tests; ten import scenarios with production native transactions,
  exact repeats preserving progress and a note, ordinary Trash restore and its
  failure, stale/malformed reports, stalled parser termination, scope loss, and
  cancellation before/after actual commit; three library admission/drain/race
  tests; and generated late-read/withdrawal coverage.
- Frozen installation, package and packed-consumer checks, shared builds, workspace
  links, both focused type checks, full web/service-worker checks (zero Svelte
  errors/warnings), and all 65 backend/collection regressions passed.

The [broader Clipper run](https://github.com/delightful-labs/delightful-labs/actions/runs/46931259144)
also passed tooling/types/build, web browser, Worker/offline/sample-data and
packaged extension suites. Local focused lint/types, the four new lifecycle/
library tests and 37 existing library/workspace tests passed separately.

B3 and production parser supervision are qualified at these boundaries. Picker,
book navigation, EPUB positions/annotations and the complete cold-offline user
flow remain B4–B6. No deployment or release is included.

### File-picker consumer — 2026-12-02

The user's continuation after the qualified B4 route proceeds with local file
selection and its implementation/tests. Keep the existing library import chart
as the sole operation owner: idle → importing.active → importing.draining when
withdrawn → idle after known settlement, or unknown with replacement blocked.
No second intake chart, parser or persistence owner is introduced.

DUI adds a public single-file `InputFile` with caller-localized label, bindable
`File | null`, native attributes/callbacks and native reset synchronization. Reuse
its existing InputWrapper and file-input attachment; no preview, upload, type
validation or app policy belongs in the primitive. Clipper uses one such control
in the library, with `.epub,application/epub+zip` as a picker hint. The Window
forwards the selected File and a gesture-generated operation UUID, then clears
the native selection so choosing identical bytes again remains possible. Domain
limits, hashing, duplicate matching, parsing and storage remain in Workers.

The library projects import/cancel capability, a ready-to-render message and an
available-book href. Its importing state selects `Importing book`; terminal
failures reuse `book unavailable`, the existing save-limit message, or the
existing uncertain-save message. Cancellation is explicit and becomes disabled
while the issued operation drains. The existing client receipt mask also masks
import/cancel controls until dispatch acknowledgement; acknowledgement is not
settlement. Native handlers consult that current projection before forwarding.

Only the still-mounted picker attachment that initiated a matching operation
may automatically navigate to its available href. Cancel, unmount and account/
library replacement withdraw that attachment's navigation intent. Unmount does
not cancel a library-owned import. A returned attachment must not navigate for an
old result; an ordinary Open book link remains available for known success,
including interrupted router navigation. DOM/router work stays in the Window;
message/outcome selection stays in the Worker. Svelte's observation effect reads
the Worker projection and handles the local gesture binding untracked, without
feeding its own reactive input back into the observation cycle.

The user's existing subject-string direction applies here: add
`actions.import_subject = Import {{subject}}` and
`actions.importing_subject = Importing {{subject}}`, with the existing book noun.
Reuse Cancel and Open book. No new dependency or native schema is needed.

Qualification covers the public native input contract, current client receipt
masking, scoped picker dispatch/reset/cancel/navigation, native failure feedback,
and the actual file selection → Worker import → book route flow with exact repeat
and Trash restoration. Existing book-reader and article regressions remain in
scope. B5 positions/annotations and B6 cold-offline EPUB qualification remain open.

### File-picker qualification — 2026-12-02

The native picker consumer is implemented with the public DUI `InputFile` and
the existing Worker import owner. The previous browser test gesture host has
been removed; the ordinary book-reader browser scenario now selects actual Files
through the library control. Local qualification passed:

- Two Chromium native-input contract scenarios: label focus, required validation,
  FormData submission, replacement, parent-driven selection/clearing, native reset,
  disabled successful-control behavior and 375px layout bounds. The Storybook
  fixture uses UI's public entry; its full build passes. The Clipper browser flows
  consume the built public package export.
- Nineteen focused component tests across the picker, library and native client,
  including scoped File dispatch/reset, duplicate navigation suppression,
  cancellation racing with queued success, remount/account binding withdrawal,
  retained Open book links, and receipt masking before Worker capabilities resume.
- Six library import-owner tests select busy/failure/unknown feedback and the
  available href, mask repeated cancellation during drain, preserve unknown
  identity and suppress already-queued success on cancellation. All 37 native
  storage/import/reader tests across seven files pass.
- Two production browser flows: real File selection → application/parser Workers
  → native storage → reader; chapter/image/contents/fragment navigation and
  preferences; exact bytes under another filename reopening the same Document;
  automatic ordinary Trash restoration; invalid-file feedback, native selection
  clearing and explicit retry. The existing mobile keyboard checks remain.
- All nine existing article-reader browser regressions; all 991 Clipper unit tests,
  40 component tests and four native convergence tests; full web/service-worker
  and extension types with zero Svelte errors/warnings; Clipper verification and
  production build; all 131 DUI unit tests, clean DUI types, touched-file ESLint
  and formatting; shared package/packed exports, workspace links and guidance.
- All 45 EPUB package/import-boundary cases across Chromium, Firefox and WebKit,
  including the three real-book corpus and installed-tarball consumer.

This qualifies the file-selection consumer, not B5 progress/annotations or B6's
complete cold-browser EPUB flow. There is no new dependency, native schema,
backend deployment or public package release.

| Command | Payload | Contract |
| --- | --- | --- |
| IMPORT_EPUB | File/Blob and operation identity | Admit one import under current library scope. Existing owner queues bounded work; the Window bridge does not choose import stages. |
| CANCEL_IMPORT | Operation identity | Before writes, cancel and release transient work. Once a write/restore is issued, withdraw further intent and drain its actual outcome. |
| SHUTDOWN | Existing host shutdown scope | Stop new admission, drain issued effects and release parser/native resources through existing host custody. |

| Report | Meaning |
| --- | --- |
| RECEIVED | Dispatch acknowledgement only. |
| Import progress | Bounded completed-entry/byte observations and machine-selected localized status; not evidence of storage durability. |
| Existing book | Readable admitted relationship for exact bytes. If trashed, report success only after ordinary restore is locally durable. |
| Imported locally | Document/content relationships required for local reading are durable. Remote acceptance is a separate existing sync observation. |
| Refused | File or format is not admitted; no native mutation was issued. |
| Canceled | Unissued work stopped; any issued native effects have known settlement. |
| Failed | Classified known failure with safe diagnostic metadata and any required recovery identity. |
| Uncertain settlement | An issued native effect lacks a definitive outcome. Retain custody and operation identity; do not replay as a new import. |

Outcomes are chosen by the owning chart once and projected to UI. Parser failures
cannot acknowledge rollback of an independently owned transaction. A canceled
operation cannot later navigate merely because a late result arrived.

## Chapter commands and projections

### B5 position implementation — 2026-12-02

Migration finding: Jazz 2.0.0-beta.7's `migrations create` refuses changing the JSON
Schema of `libraryDocuments.resumePosition`; it cannot preserve existing values
while widening that column. Do not remove schema history, reset the column or
patch the dependency to bypass this refusal. The smallest supported recommendation
is a nullable EPUB resume field on the same Document, retaining the existing
shared progress field/writer/transaction flow and the unchanged article field.
The user approved this choice: add nullable `epubResumePosition` on the same
Document row. Existing article positions remain in `resumePosition`; the Worker
projects the applicable field into the common Document DTO. Native migration and
integration qualification remain required before this batch is complete.

The user's continuation after confirming the shared article/EPUB schema proceeds
with saved positions and their tests, before the annotation batch. Retain article
resume version 1 and its collapsed code-point coordinates. Add an EPUB version 2
with chapter ID/path, preparation version/hash and prepared UTF-16 coordinates.
Both variants use the shared Document readingProgress field, common resume DTO,
reader observation, debounced writer, native transaction owner and settlement.
The writer selects the applicable resume column and writes it with progress in
one transaction. Neither variant erases or converts the other stored field.
No new table, progress store, dependency or product wording is introduced.

The book reader's existing read flow adds a scoped chapter-metrics read before
selecting the target. Native selected chapter text yields bounded length/hash/ID
facts in the Worker, without changing immutable content or adding a length column.
Only those small facts and the current chapter reach the reader; the archive and
other chapter text never reach the Window. Missing metrics withdraw progress
capability rather than authorizing content repair. Explicit chapter/fragment
targets precede resume; otherwise admit a matching version-2 chapter anchor or
the first linear chapter. Opening and restoring never issue a position write.

Extend the existing transferred reader-surface lease with request UUID,
generation and chapter ID. The host and library validate that identity against
the admitted book before forwarding Worker-owned chapter/text/length facts to
the existing reader-experience child. That child retains these facts through
viewport close, final measurement and native write settlement, including A→B→A
replacement. Old route cleanup cannot detach a replacement attachment. The
Window still owns only native DOM indexing, layout, scrolling and focus.

The shared viewport has an explicit prepared-text coordinate mode; article mode
is unchanged. Prepared DOM indexing follows the existing readableText projection,
including structural newlines and UTF-16 units. The Worker checks measured extent
and quote/context against the admitted chapter text before creating version 2.
Calculate linear progress as `(preceding text units + measured offset)/total`,
using the current chapter's extent at its observed end. Nonlinear/textless content
does not overwrite the linear resume location or complete a book. Preserve explicit
fragment scrolling on initial attachment and reflow from the observed local anchor.

The shared native writer rechecks the book/chapter/library relationship and
version/hash inside its existing transaction before staging the paired fields.
Existing article writes and version-1 JSON remain compatible. A reader starts
from one admitted resume snapshot; later remote observations update shared data
without moving its active viewport. Cancellation/scope loss drain issued writes
through existing ownership. Unknown settlement cannot be replayed as a new write.

Qualify Unicode/newline coordinate agreement, native paired writes and foreign
chapter refusal, stale attachment/final-result races, backwards reading, chapter
and fragment precedence, typography reflow, immediate detach/reopen, restart and
remote observation, with article regressions. Full cold-offline EPUB plus private
highlights/notes remains subsequent B5/B6 work.

### B5 private annotation implementation — 2026-12-03

Continue within the approved local import/read/highlight/note scope. Reuse the
Document-owned highlight/note tables, annotation chart, native ranges, note editor,
draft recovery and transaction/settlement owner. No new dependency, copy, sharing
format or annotation store is introduced.

The library admits book annotation commands against the current request UUID,
generation and chapter identity, using the book reader's existing attachment
selector. OPEN and HIGHLIGHT receive the Worker-owned chapter reference and exact
prepared text; stale commands and closes cannot affect a replacement chapter.
Article commands keep their current DOM-text coordinates. Book DOM selection and
highlight painting use the prepared UTF-16 index already used for book positions.

The shared annotation chart retains the selected chapter with OPEN. Its existing
observation/fingerprint lifetime restarts per chapter and rejects old generation
reports; its existing queued preparation → transaction read → eligibility → stage
→ commit/local settlement → receipt flow retains issued edits on navigation.
Queued highlights retain their original chapter reference. Direct notes remain
book-wide; attached notes remain highlight-owned. Current-chapter highlights are
selected only from that chapter and matching preparation/hash. Never resolve an
anchor against another chapter, even if its quotation is identical.

SDK finding: beta.7 refuses required → optional changes to `highlights.source`.
The user directed using an empty string everywhere for an absent book source.
Keep `highlights.source` unchanged and store/expose `""` directly for book highlights,
book notes and attached book notes. There is no empty-string-to-null conversion,
invented URL or second highlight table. Existing article source behavior remains
compatible.

Add an optional chapter relation to existing immutable highlight anchors, retaining
the existing range JSON unchanged. The native domain rechecks parent book/chapter,
preparation/hash and exact chapter text before inserting an EPUB highlight. Native
permissions check that a non-null chapter belongs to the highlighted Document.
Article source anchors and public sharing retain their existing contracts. Book
annotation UI reuses existing controls but does not offer public publication.

Qualify native private create/edit/delete/restore, foreign chapter and stale scope
refusal, two-chapter rendering, exact-file preservation, draft/settlement drain,
offline replica convergence and real-book browser use, with article regressions.
Full cold offline browser and complete device annotation flow remain B6 until
executed. The SDK rejected correlated multi-hop parent checks. The additive migration
`c8f9d08bfdaf → d2c88f38884b` retains explicit optional Document/EPUB/chapter
references on the existing immutable anchor. Three native existence predicates
check those relationships on their first tables, without a custom query engine or
dependency patch. Existing anchors default those added references to null. Native
create/restore and foreign-chapter refusal pass with these permissions; no backend
deployment or stored-value conversion was performed.

### B5 annotation qualification — 2026-12-03

The complete local import/read/highlight/note milestone is implemented. Local
qualification passes:

- All 41 native EPUB tests across eight files, including private create/edit,
  delete/restore, `""` source preservation, exact chapter/hash/text qualification,
  foreign-chapter refusal at both domain and permission boundaries, and A→B→A
  stale command/close refusal. A pending highlight preparation keeps its original
  chapter when navigation replaces the active reader.
- Two persistent replicas import the same archive offline and create separate
  overlapping highlights, book notes, attached notes and different saved positions.
  Both replicas and the authority close; local data survives reopening while the
  authority is stopped. In both synchronization orders the result is one book with
  both annotation sets and a native winning anchor/progress pair. No custom
  conflict reducer, cleanup deduplication or zero-reset write is introduced.
- Four real-book picker/reader browser scenarios, including private annotation
  painting, edits, chapter filtering, reload and repeat-import preservation;
  four article annotation and nine article reader browser regressions.
- Prepared UTF-16 selection across blocks, inline elements and surrogate pairs;
  all 996 unit tests and 40 component tests; 45 EPUB package/Worker cases across
  Chromium, Firefox and WebKit; four independent native convergence cases.
- Clean web/service-worker and extension types, native storage fixture types,
  production builds, packed exports, lint/format, workspace links and guidance.

Pending native migration chain:
`d2fa2be63a46 → 096bca89d5f1 → c8f9d08bfdaf → d2c88f38884b`.
The new migration adds only optional anchor references; it does not alter source
strings or existing range JSON, and no production migration was applied by this
work. Broader corpus/accessibility review and release sign-off remain open.

### B6 cold EPUB reader qualification — 2026-12-03

The production flow exposed two concrete gaps: the shell allowed article routes
but not book routes/chapter queries, and a restored profile could read an incomplete
initial chapter-metrics result. Add exact book UUID navigations with at most one
`chapter` query to the public-shell key; non-navigation requests, unknown queries,
authorization/range headers and private responses remain refused. No private book
response is cached by the service worker.

Use the existing native local-first `firstLoadRemoteWaitMs: 5000` option for chapter
metrics, chapter and resource reads, matching the already-qualified Document read.
Explicit local-first otherwise defaults that first-load wait to zero in beta.7,
which let the freshly restored profile choose a title page before metrics arrived.
The SDK skips this wait offline/disconnected; no custom fetch/retry/cache layer or
required remote preflight is introduced.

All 13 production offline browser scenarios pass. The EPUB scenario imports pinned
Alice bytes, creates a private book note and chapter highlight/note, saves a passage,
clears HTTP cache and closes the whole browser process. With the application/auth
server and Jazz authority stopped, two fresh browser processes load from the public
service-worker shell, restore the passage and annotations, and retain an offline
Unicode note edit through the second restart. The second restart also opens an
explicit chapter query. After reconnection, an independent browser profile restores
the account and reads the saved book and edited annotations. Native source fields
remain `""`. Existing article, linked/existing/expired-auth, recovery and shell-update
scenarios pass in the same suite. This is local qualification, not deployment.

### B6 compatibility and failure qualification — 2026-12-03

The representative application corpus now includes pinned Alice, IDPF Moby-Dick
(144 prepared chapters) and IDPF Children's Literature. Two additional browser
scenarios exercise the latter books through real keyboard-triggered file chooser
selection, metadata and decoded cover/title-page images, keyboard contents/chapter
navigation, 320px-wide reflow at the largest reader font size, Tab entry into
controls, Escape dismissal/focus return, keyboard note editing and retained notes
after reload. The four existing Alice scenarios also pass. The book navigation
landmark now takes the existing localized `book` noun; article navigation retains
its default label. This is functional keyboard/mobile qualification, not a claim
of complete screen-reader conformance.

Failure evidence is kept at the owning boundaries:

| Boundary | Qualified evidence |
| --- | --- |
| Parser admission | All 45 package/Worker cases across three browsers include malformed archives, hostile markup, path/resource rules, actual expansion/size refusal, cancellation and bounded known engine failures. |
| Parser supervision | Native import tests reject malformed/stale operation/generation reports and terminate a stalled parser at the host deadline before storage. |
| Scope and cancellation | Native import/storage cases drain cancellation before/after commit; generated import and reader campaigns cover late replies, replacement and scope loss. |
| Partial/native access | Reader cases refuse foreign document/chapter/resource access and report missing chapter/resource data without repair. Annotation cases enforce chapter ownership/hash/text and reject stale A→B→A commands. |
| Storage quota | A quota-error injection on the second native upsert follows a real staged write. The production import/storage owners return `storageFailed`, no receipt, and roll back every book/asset/chapter/operation row. This checks the failure protocol, not physical exhaustion of a browser disk. |
| Uncertain settlement | Existing native transaction and library-owner cases retain unresolved custody, expose no available result, and block automatic replacement/replay. |
| Local durability and sync | The production cold-restart/restored-profile flow and both persistent replica synchronization orders are recorded above. |

The complete native EPUB suite now has 42 passing tests in eight files. All nine
article reader browser scenarios pass after the shared navigation-label change,
alongside the production build, full types and lint/format/link/guidance checks.
Existing article/worker/extension/offline regressions for `52ce660e` also passed all hosted
checks, alongside foundation/UI and Finance consumers. The supported-format summary
is now current in [the package contract](package.md#current-supported-profile).
Release approval remains separate from these checks.

### B5 position qualification — 2026-12-02

The approved additive migration and common reader integration are implemented.
Native generation is reproducible; the pending chain is
`d2fa2be63a46 → 096bca89d5f1 → c8f9d08bfdaf`. Existing article JSON is unchanged.
The new field defaults to null without any reset, conversion or dependency patch.

Local qualification:

- Three production picker/reader browser scenarios pass. The new real-Alice flow
  measures a chapter while scrolling, observes a native version-2 anchor and
  whole-book progress, preserves the passage through font/viewport changes,
  reopens the bare Document URL at that passage, saves backward movement, and
  gives explicit chapter/fragment navigation precedence over the saved location.
- All nine article-reader browser regressions pass, including typography,
  independent remote observations and persisted article locations after restart.
- All 38 native storage/import/reader tests across seven files pass. New coverage
  verifies paired book-anchor/progress writes, backward progress, native live
  observation, matching resume selection, repeat-import preservation, and refusal
  of mismatched chapter/path/hash and version-1 writes to books. The existing
  persistent two-replica scenarios now save through the shared writer, close both
  replicas and their authority, reopen offline, then verify the saved field and
  shared progress converge in either synchronization order.
- All 45 package/browser cases across Chromium, Firefox and WebKit and the packed
  consumer pass. The four independent native convergence scenarios pass.
- Prepared UTF-16/newline/Unicode coordinates and measurement qualification pass.
  The shared reader regression verifies a retiring chapter's late final result
  retains its original chapter identity and paired write through local settlement
  before releasing its surface.
- The Clipper unit/component suites, web/service-worker and extension types,
  packed shared exports, lint/format and production build pass. Exact suite counts
  are recorded in the PR alongside the final commit.

This is saved-position qualification. EPUB private highlights/notes, full cold
browser-process restart with the app/auth/Jazz endpoints unreachable, and the
complete same-account device annotation flow remain B5/B6. Native replica restart
is not claimed as that complete browser flow. No backend deployment was made.

### B4 reader implementation review

The user's continuation after B3 starts the book-reader batch. Add one
`/books/[id]` route, reusing the existing reader typography, settings drawer and
account/library ownership. The picker remains a separate consumer batch; saved
positions and private annotations remain B5. No new dependency or native schema
change is planned. The user approved proceeding with reusable subject-based
strings and reader tests on 2026-12-02, directing “Opening book” rather than
“Opening saved book”.

The existing library owns a book-reading child. OPEN_BOOK admits a Document ID
and optional archive chapter path/fragment under its current binding. It also
admits the route attachment's request UUID: CLOSE_BOOK must match that request,
so a late old-route cleanup cannot close a newly opened chapter/book. The chart
owns idle → reading Document → selecting a valid spine target → reading chapter →
indexing prepared resource references → reading those resources → available or
unavailable. Each new target increments a generation and withdraws the previous
projection. Scope loss, CLOSE_BOOK and shutdown suppress stale completion. Reads
are local-first and use the existing connection observation where available;
missing content is not permission to create or repair a book. The chapter must
match its parent, canonical spine entry and preparation version before rendering.

Use a small package export backed by its existing HTML parser to inspect only
prepared resource references. The selected native read stays constrained to this
library/book and those paths. Project one chapter and its validated raster bytes,
not the archive or every chapter. DOM insertion re-sanitizes persisted markup,
namespaces IDs and rewrites admitted chapter links to explicit book URLs. The
component's DOM lease owns image Blob URLs and revokes them on chapter replacement,
route/account replacement and destruction. That lease carries the Document,
chapter and generation; delayed callbacks cannot act on another lease.

Contents and previous/next links use the admitted canonical spine. Query targets
precede the default first linear chapter; fragment scrolling occurs only after
the matching DOM lease is ready. Reader preferences keep their current owner.
This batch does not attach the article measurement/annotation surface or write
article-shaped positions for a chapter. It adds no progress display before B5.

Approved reusable wording (i18next uses `{{subject}}` for interpolation):

| Key | Wording | Use |
| --- | --- | --- |
| nouns.book_one / nouns.book_other | book / books | Subject and title fallback |
| nouns.chapter_one / nouns.chapter_other | chapter / chapters | Navigation subject |
| actions.opening_subject | Opening {{subject}} | Worker-selected loading feedback: Opening book |
| status.unavailable_subject (existing) | {{subject}} unavailable | Worker-selected failed/missing-content feedback |
| actions.previous_subject / actions.next_subject | Previous {{subject}} / Next {{subject}} | Native chapter links |
| actions.manage_subject | Manage {{subject}} | Book row action-menu label |

Reuse approved Table of contents, Reading controls, Show controls, library,
theme/font preferences and retry labels. Existing article-specific status/title
messages cannot describe a local book accurately.

Qualify native chapter/resource scope and partial reads,
generated target replacement/stale completion, direct book URLs, chapter/fragment
links, image URL release, persisted preferences, keyboard navigation and article
reader regressions. Complete cold-offline EPUB use remains B6.

### B4 qualification — 2026-12-02

The reader batch implements the reviewed contract above. Bounded chapter text is
admitted at the command boundary so the reader can reject invalid archive-path
syntax with the approved unavailable feedback before any native read. Canonical
paths remain required for storage queries and available chapter payloads. Book
URLs have a dependency-free helper; the existing article route validator retains
its native Node import contract and the extension retains its bundler contract.
The existing Vite dependency list now includes the public EPUB exports, avoiding
a dependency-discovery reload during a live lazy parser operation.

Local qualification passed on Node 24.22.2 / pnpm 10.28.0:

- All 45 Chromium/Firefox/WebKit package and parser/import-boundary cases, plus
  the independent installed-tarball consumer exercising `delightful-epub/prepared`.
- All 34 native storage/import/reader tests across seven files. B4 adds reads of
  Alice, Moby-Dick and Children's Literature, foreign-library refusal, missing
  chapter/resource refusal, invalid-path refusal before native IO, and generated
  attachment replacement, late completion, stale close and scope loss. The generated
  campaign uses seed 61203, 100 runs and at most 16 commands with declared state,
  event and transition coverage thresholds; it is not exhaustive scheduling proof.
- A Chromium browser imports the pinned Alice archive through the production
  application Worker, parser Worker and native storage, opens its library link,
  decodes a retained raster, changes chapters, confirms old image URL release,
  follows internal/fragment links, navigates contents/previous/next, retains font
  preferences after reload, repeats the import without duplicating the Document,
  navigates contents by keyboard at 390 × 844, and receives unavailable feedback
  for an invalid explicit chapter target.
- All nine existing article-reader browser regressions, including typography,
  keyboard navigation, focus mode, progress, device settings and offline restart.
- All 991 unit tests and 35 component tests, four native convergence tests, full
  web/service-worker and extension types with zero Svelte errors/warnings,
  format/lint, packed shared exports, production build, shared library builds,
  workspace links and guidance checks.

The ordinary browser suite discovers the new book-reader scenario. EPUB's focused
CI job discovers the new native tests and executes the packed-consumer/corpus
checks. Native test fixtures must be generated after running ordinary Playwright
tests, whose output-directory cleanup removes prior `test-results` artifacts.

At the B4 route checkpoint `871faf19`, this completed the read-only chapter route.
That checkpoint's browser import used a test gesture host for the production
command and did not qualify a file-picker UI or B5/B6 behavior. The picker is now
qualified separately [above](#file-picker-qualification--2026-12-02). Chapter-aware
saved position, private highlights/notes and complete cold-offline EPUB use remain
later batches. The pending B2 native schema migration is unchanged; this batch
includes no backend deployment or public package release.

| Command | Payload | Contract |
| --- | --- | --- |
| Open book | Document relationship and optional explicit chapter/fragment target | Admit a readable EPUB. Explicit targets precede saved resume. |
| Open chapter | Chapter relationship and new navigation generation | Resolve within the admitted EPUB and return bounded HTML/resource descriptors. |
| DOM attached | Chapter and lease identity | Bind measurements and selections to this precise chapter generation. |
| Reading measurement | Lease plus measured text/offset/end facts | Validate normalization/hash context and compute paired progress/location. Import completion is not a measurement. |
| Highlight selection | Lease, measured text and UTF-16 start/end | Prepare and persist through existing annotation owners with chapter qualification. |
| Reader detach | Lease and final native measurement | Stop render delivery, save the valid final position, then release native DOM/resources. |

Use the existing notes commands with Document/highlight identity. Add enough
chapter context to the preparation boundary; do not require a fake source URL.
The book projection exposes every retained note from converged imports. Publication
actions retain their separate provenance eligibility.

## Future paging

The UI may later project the admitted chapter into pages. It still reports the
same measured text coordinates and lease identity. Page boundaries and page counts
are transient presentation data; switching mode cannot rewrite content identities,
create replacement notes or require migrating existing anchors.
