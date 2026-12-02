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
