# Clipper EPUB implementation plan

**Branch**: `plan/clipper-epub` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

Planning baseline: main `0d0b36bd502eb22bef669b243843b99456cf108f`.

The user selected local file import, reading, highlights and notes for the first
EPUB release. Add these to Clipper's existing private library and offline reader.
The initial planning notes below are retained for provenance. The local import,
reader, positions, private annotations and cold-offline milestone are implemented.
Current supported behavior and limits are summarized in [the package contract](contracts/package.md);
[the Worker contract](contracts/worker.md) owns qualification evidence. Production
release remains a separate review.

## Selected direction

Use the existing Clipper reader first. Add paging later, with locators and
annotations independent of visual pages. The selected release scope is local file
import, reading, highlights and notes. See [spec.md](spec.md) for requirements,
[research.md](research.md) for library findings, [data-model.md](data-model.md) for
records/locator invariants, and [tasks.md](tasks.md) for work.
The [Worker contract](contracts/worker.md) defines import outcomes and chapter
lease/measurement boundaries.

The [parser comparison](parser-comparison.md) completed targeted Chromium,
Firefox and WebKit Worker probes. The five-utility reference Worker is 163.7 KiB
gzip; that functional result does not settle the engine/dependency decision.
The user prioritizes getting the app working with ordinary books, while retaining
maintenance as a selection concern. Recommend EPUB.js behind a thin workspace
integration for the first release, with approved dependencies and a qualified real-book parser slice. The complete
import/read/highlight/note vertical slice remains implementation work. The [maintenance review](research.md#maintenance-review--2026-12-02)
records its sparse published releases. Accept documented unsupported inputs before
funding a replacement parser; the observed namespace/missing-nav probes do not
establish that owning EPUB interpretation is worth the effort. B1 still needs resource admission,
fragment rewriting, stable normalization and broader bounded-input qualification.

### First-release implementation recommendation

Use EPUB.js's supported `Book`/custom-requester path already demonstrated with
basic EPUB 2/3 in three browser Workers. Keep the existing Clipper reader and add
no EPUB.js renderer or pagination in this milestone. The small `packages/epub`
integration centralizes admitted archive reads, the engine calls and prepared
chapter output; EPUB.js performs OPF/spine/navigation interpretation. It is not a
new ebook framework or a mirror of the entire EPUB.js API.

Prove one complete import/read/highlight/note path with a small set of actual EPUB
2/3 books, chapter links and ordinary embedded images, including cold offline
reopening. Preserve the already-selected duplicate/Trash/sync requirements in the
subsequent Clipper integration batches. Do not expand compatibility research until
those core app paths work.

Document the observed prefixed-OPF limitation and refuse affected files cleanly
for the first release. Its frequency in real books is not established by one
authored probe. Use the existing bounded job/cancellation lifetime to end a parser
that stalls on malformed input; no infinite import indicator or automatic replay.
Do not add prefix-rewriting hacks, a fork or dependency patches by default.

Retain script/URL sanitization, safe resource paths, bounded expansion and safe
failure as baseline ingestion requirements. Less focus on compatibility edge
cases does not authorize executing book content or unbounded decompression.
Before shipping, establish that the used dependency paths have an acceptable
security/advisory disposition; do not infer that every nested xmldom advisory is
reachable when the qualified requester supplies its own current XML DOM.

Revisit a narrow upstream fix, a better-supported engine or custom interpretation
only when representative/user books demonstrate a blocking core requirement and
a smaller supported integration cannot meet it. Compare the concrete support
cost then. A quiet release history alone does not establish that maintaining a
replacement is less work. The broader corpus remains later qualification work.

Support reflowable EPUB 2 and 3. Exact-file repeat imports return the existing
Document in the current library, preserving its position and annotations.
Retain original archive bytes alongside prepared chapters. Restore a matching
trashed Document through the existing organization workflow, then open it.
Identical imports from disconnected devices must converge to one library item,
retaining both annotation sets. Use existing native reading-position conflict
behavior; import initialization must never act as a later reading-position edit.

## Workspace package boundary

Following the user's 2026-12-02 direction, implement the reusable engine in
`packages/epub`, provisionally `delightful-epub`, private to the workspace initially.
B1 now has a built private package and a qualified Clipper parser Worker, including
36 scenarios across Chromium/Firefox/WebKit and three real books; see the
[package evidence](contracts/package.md#b1-browser-evidence--2026-12-02).
The [package contract](contracts/package.md) separates format parsing/preparation
from Clipper's import, storage and reader domain. The existing `packages/*` glob
already admits this location; package commands and explicit CI/consumer routing
remain B1a work.

The package integrates EPUB.js's EPUB 2/3 metadata/spine/navigation and owns bounded archive access,
resource/path resolution, sanitized chapter preparation and versioned text/fragment
evidence. Clipper supplies its preparation profile and invokes the package in an
owned parser Worker. The engine does not create Workers, use Window DOM APIs or
depend on Svelte/Jazz/DLF. Clipper owns identities, native persistence, import
settlement, UI, progress and annotations; the engine emits no native record IDs.

Put the selected engine/preparation dependencies and a focused compatibility corpus in the
new package when implementation is approved. Consume its public built/packed ESM
exports from Clipper. Keep the API focused on opening/inspecting a publication,
preparing chapters, reading admitted resources and releasing the archive lifetime.
No renderer, plugin framework or publishing step is needed to establish this
boundary. Qualification must cover the package itself and its real Worker consumer.

B2 now adds native book/chapter/resource tables, original-file Assets, exclusive
Document relationships, canonical immutable-only creation, and mixed library
metadata projections. Its [native qualification](data-model.md#b2-native-qualification--2026-12-02)
passed real-book round trips, the selected payload points, both offline
synchronization orders, organization/restore, cancellation, full web types and
existing backend regressions. The [B3 review](contracts/worker.md#b3-implementation-review)
wires those records into the qualified import owner. B4 adds the shared-reader
book route, and the [picker consumer](contracts/worker.md#file-picker-qualification--2026-12-02)
now connects native File selection to import, exact-file reopening and Trash
restoration. Chapter-aware positions and annotations remain B5; full cold-offline
EPUB qualification remains B6.

## Existing integration points

| Area | Current source | Required change |
| --- | --- | --- |
| Document attachment | `apps/clipper/apps/web/src/lib/capture/document-schema.ts` and `backend/jazz/schema.ts` | The public attachment schema and native relation currently target Article. Add a real EPUB relationship and validate attachment exclusivity. |
| Content and assets | `apps/clipper/apps/web/src/lib/backend/jazz/content.ts` and `schema.ts` | Extend native storage for books, ordered chapters, resource references and bounded bytes. |
| Resume position | `apps/clipper/apps/web/src/lib/reader/schema.ts` | Current anchors describe one article text stream. Add a versioned chapter-aware variant while retaining article decoding. |
| Reader lifecycle | `apps/clipper/apps/web/src/lib/machines/reader/experience.ts` and `runtime/worker/reader-surface.ts` | Admit EPUB readers and correlate chapter requests, DOM observations and writes. |
| Routes and presentation | `apps/clipper/apps/web/src/routes/articles/[id=article]` and `lib/components/reader` | Choose stable book URLs and reuse reader controls without changing existing article links. |
| Annotations | `apps/clipper/apps/web/src/lib/annotations/schema.ts` and adjacent domain/surface modules | Scope native ranges and quote evidence to a stable chapter and content version. |
| Worker protocol | `apps/clipper/apps/web/src/lib/runtime/worker` | Extend the existing application host with typed import commands and bounded chapter projections. |

Short source paths in this table are relative to the applicable `src/lib` directory,
except the route entry's `lib/components/reader`, which is relative to `src`.
Use current source and the [runtime boundaries](../../.specify/memory/worker-runtime.md)
when older design records disagree. The latest cleanup deliberately uses native
Jazz fields: progress and its matching anchor are one current position, may move
backward, and are saved together. Preserve that behavior for books.

## Data and content design

The proposed native records are EPUB (book metadata and original-file relationship),
Chapter (EPUB relationship, stable package path, spine order, sanitized HTML, text
and normalization version), and book resources relating package paths to Assets.
Every relationship stays in the same library. Keep native foreign-key wiring
private to persistence; callers receive joined relationships. Confirm supported
Jazz relation/transaction APIs before locking the exact schema.

The proposed persisted EPUB resume variant contains a locator version, chapter
relationship, normalization version, text hash, UTF-16 offset, quote/prefix/suffix
and interaction time. Keep article version 1 decoding. A selection anchor adds
chapter-local start/end evidence. Paging later computes visual pages from this
same text location; no page number is required in persisted annotations.

Keep Document as the library item, with its existing identity, organization and
reading state. EPUB owns book metadata, the original archive, ordered spine
entries, navigation and chapter/resource relationships. Local uploads have no
required web source URL; a package identifier or filename is not a capture URL.
Use supported Jazz relationships and native owner permissions. Choose the precise
Article/EPUB relationship representation after checking the pinned schema APIs;
avoid a speculative generic document framework.

Store normalized chapter paths and stable chapter identity independently of
rendered page numbers. Preserve source bytes separately from sanitized content,
and version the normalization used for text, progress and anchors. Check native
payload and transaction limits before deciding between whole archive and chunked
resource storage. Define how interrupted imports retain or remove staged bytes;
do not introduce an application operation history to compensate for native storage.

Book positions combine chapter identity, a chapter-local text selector and content
version. Reuse quote/prefix/suffix recovery where valid. Evaluate EPUB CFI support
alongside the selected parser; do not assume a CFI remains valid after sanitization.
Choose and document a deterministic whole-book progress calculation over ordered
readable chapter text. Save its result with the matching anchor. Remote updates
must not jump the active reader.

Keep highlights and notes attached to Document. Add chapter context to anchor
evidence so repeated passages in different chapters cannot cross-match. Start with
selections inside one chapter; determine explicit behavior at chapter boundaries.
Missing or ambiguous anchors retain their notes and unresolved evidence.

## Import and reader ownership

The application Worker owns import admission and the library-bound operation.
A bounded parser child invokes the EPUB package for archive inspection, parsing,
normalization and resource validation. The main thread selects a file and transfers its bytes;
it owns only DOM, native selection, focus, scrolling and rendering. If a candidate
needs browser-only parsing, identify that limitation before selecting it.

Proposed import flow is admission → archive inspection → package validation →
chapter/resource preparation → staging → native settlement → imported. Model
refusal, retryable failure, uncertain settlement and cancellation explicitly.
Reuse the existing DLF transaction bridge and settlement owner. A successful
dispatch or staged write must not be presented as a durable import.

Bind work to account, library, operation and generation. Account/access changes
invalidate admission and reject late reports. Cancellation stops unissued work;
issued writes drain to known settlement before releasing session resources.
Retry must reconcile an uncertain operation rather than blindly duplicate it.

The existing reader owner supervises chapter loading and navigation. A chapter DOM
lease reports selection and final position before release. Rapid A → B → A
navigation must reject stale A results. Its lifetime owns object URLs and rendered
resources, releasing them on chapter replacement and final detach.

### Operation contracts

| Operation | Admitted input | Output and owner |
| --- | --- | --- |
| Import | Local File/Blob, operation identity and current library capability | Application-owned child returns an explicit refusal, cancellation, failure, uncertain settlement or local durable Document result; sync acceptance is reported separately. |
| Prepare chapters | Admitted archive, resource limits and operation generation | Parser child returns bounded metadata, chapter content and validated resource references, with cleanup ownership. It performs no account/session initialization. |
| Open chapter | Admitted Document/EPUB relationship, chapter relationship, navigation generation and optional target | Reader owner returns a bounded render projection and DOM lease; stale generations cannot attach. |
| Save location | Current chapter lease and measured UTF-16 selection/viewport facts | Worker validates the text context, computes whole-book progress and sends one paired anchor/progress mutation through the existing transaction owner. |
| Create annotation | Document, current chapter lease, measured text/range and command identity | Existing annotation owner validates chapter eligibility and commits Document-owned highlight/note plus chapter-qualified anchor. |

File/Blob cloning can retain lazy access to the original file. Avoid eagerly
copying a whole archive into multiple ArrayBuffers when a library accepts a Blob.
The importer processes bounded chapter work and reports actual bytes; decide
staging transaction boundaries from supported Jazz APIs and measured payload limits.

### Import state and interruption model

| State | Work and outcome |
| --- | --- |
| Admitting | Validate current library scope, file eligibility and limits. Refusal issues no writes. |
| Inspecting | Read container and package; choose supported format and resource policies from observed facts. |
| Preparing | Read and normalize admitted chapter/resource content under byte/time bounds; cancellation releases parser resources. |
| Staging | Acquire native transaction ownership, recheck scope and stage the selected records. Cancellation follows native abort/settlement semantics. |
| Settling | Await native durability. Preserve operation identity through uncertainty; do not report a timeout as rollback or retry by creating another book. |
| Imported | Return the durable Document relationship and release temporary parsing resources; existing sync owners handle remote acceptance. |
| Draining | On shutdown/scope withdrawal, stop new work, reconcile issued effects and release resources only with observed settlement. |

Failure and refusal retain classified facts for machine-owned localized feedback.
Do not store translated text or transient native handles as domain records. A
reader route detaching does not terminate an import already owned by the library.

## Content boundaries

Treat the archive and every embedded document as untrusted. Set measurable limits
for compressed and expanded bytes, entry count, compression ratio, chapter size,
resource size, processing time and cancellation latency before implementation.
Validate actual expansion as well as archive declarations. Reject unsafe paths,
conflicting normalized paths, external XML entities and unsupported encryption.
Distinguish font obfuscation from DRM in compatibility handling.

Resolve resource references against their chapter paths. Sanitize HTML, styles
and URLs; prevent script execution and automatic network requests from imported
content. Explicit external-link activation follows existing navigation policy.
Define supported CSS, SVG, tables, footnotes, language/direction and alternative
text behavior with accessibility fixtures. Choose rendering isolation only after
checking its effect on selection, reader styling, notes and offline resources.

EPUB's package, manifest, spine and navigation structures are defined by
[EPUB 3.3](https://www.w3.org/TR/epub-33/). Use the resource-processing and security
requirements in [EPUB Reading Systems 3.3](https://www.w3.org/TR/epub-rs-33/) to
review the supported subset and its documented restrictions.

## Delivery sequence

1. **Resolve compatibility and libraries.** Compare supported parser/renderer APIs
   against Worker execution, bounded ZIP expansion, cancellation, chapter anchors,
   accessibility, licensing and maintenance. Return a dependency recommendation,
   alternatives and concrete limitations before adding packages. EPUB 2/3 and the
   initial reader and original-file retention are selected. Set numeric limits.
2. **Define contracts and statecharts.** Specify attachment relationships, chapter
   and asset DTOs, locator versions, import terminal outcomes, transaction bounds,
   cleanup and reader leases. Keep product requirements and decisions in this feature
   spec; preserve sibling selectors.
3. **Implement the package, import and storage.** Establish the EPUB package's
   public contract and built/packed Worker consumer, then bounded parsing and
   chapter preparation. Integrate Clipper file admission separately, followed by native persistence and settlement.
   Check article compatibility and library permissions at each boundary.
4. **Implement reading.** Add a dedicated reader route, chapter navigation,
   resources, preferences and progress/resume in focused review
   batches. Keep existing article URLs functional.
5. **Implement annotations.** Add chapter-bound highlights and notes, restoration,
   unresolved-anchor behavior and same-account synchronization. Library search
   follows the first complete book milestone unless separately selected.
6. **Qualify the complete release.** After implementation review and authorization
   for its tests, run the fixture, native browser and offline campaigns below.

## Acceptance and qualification

- Import and read a multi-chapter book, including nested resource paths, fragments,
  non-ASCII filenames, images, repeated text and empty chapters. Confirm keyboard
  contents navigation, reading order, screen-reader structure and text zoom.
- Reopen a deep book URL after a complete browser shutdown with app/auth/Jazz
  endpoints unreachable. Read chapters and assets, edit notes, reopen again and
  reconcile after connectivity returns.
- Verify progress and anchor stay paired during backward navigation and concurrent
  device edits. Confirm an active reader does not jump on remote updates.
- Restore highlights to the correct chapter after typography changes, chapter
  navigation, restart and second-device sync. Preserve overlapping highlights and
  notes when anchors cannot resolve. Define cross-chapter selection behavior.
- Exercise corrupt packages, excessive expansion, invalid paths, scripts, hostile
  URLs/styles, missing assets and unsupported book formats without leaking private
  content into diagnostics or treating partial imports as success.
- Exercise cancellation, account replacement, permission loss, parser crash, quota
  failure, interrupted staging, uncertain settlement and shutdown with real native
  adapters. Verify staged-resource cleanup and rejection of stale results.
- Cover article reading/capture, organization, annotations and offline startup as
  regressions. Derive exact scoped commands from workspace tooling at implementation
  time; a type check alone does not establish the reader or offline contract.

## Decisions still open

The first reader uses the existing scrolling presentation; paging follows later.
Remaining decisions concern detailed supported content and practical limits. The
parser recommendation is in research.md; rendering isolation and exact native
schema APIs still need implementation qualification.
Public annotation sharing needs its own source/provenance design for books without
a public URL and remains outside this proposed release.


## Proposed defaults

Use contents and previous/next chapter navigation with one scrolling chapter
rendered at a time. Keep Clipper reader preferences. Later paging changes viewport
layout and navigation, while retaining the imported content and anchor formats.

Support reflowable EPUB 2 and 3; their navigation differences need explicit fixtures.
Preserve the original file for lossless reprocessing as selected by the user.
An exact-file repeat opens the existing Document. Never merge annotations based
only on title, package identifier or filename.

## Exact file matching

Compute a SHA-256 digest of the original archive in the parser Worker and store
its byte length with the EPUB relationship. The lookup key is library plus archive
digest, independent of filename or extracted content. Admit only a lookup result
whose Document and EPUB relationships are readable in that library. Return the
existing relationship before parsing and staging another copy. A failed lookup is
not evidence of absence. Inspect native local-first completeness/uniqueness APIs
before selecting the race-handling mechanism.

Serialize imports within the library owner and recheck the match at the write
boundary using the native transaction contract. This covers ordinary repeat
imports in one host; it does not establish uniqueness between disconnected hosts.
Do not add a distributed lock or merge/delete user documents to conceal that gap.
Cross-device offline duplicates must converge as required by FR-017. For a match in
Trash, invoke the existing restore operation, wait for its local durable outcome,
then open the Document. If restore fails, preserve the trashed item and report
that outcome; do not create another copy. Withdrawing the import before restore
is issued performs no mutation. Once restore is issued, drain its native outcome
even if the picker/reader closes, and suppress unwanted navigation.

The changed-file path preserves the existing Document and annotations. Any future
edition-replacement or annotation migration command is separate work. Unknown
settlement retains the original operation identity and digest for reconciliation;
never generate a new Document solely because the import timed out.

### Offline convergence design and qualification gate

Use a canonical, library-scoped EPUB Document identity derived from the
archive digest, reusing Clipper's existing `scopedId` convention. Native primary-key
upserts already exist in the pinned SDK and Clipper tag/library adapters; a native
unique constraint on digest was not established by this review. A shared content
identity alone is insufficient: annotations must associate with the same logical
Document, including before synchronization.

The [B0 proof](native-convergence-proof.md) passed all four hosted native scenarios.
It qualified immutable-only upserts with native schema defaults for mutable fields.
Production schema adoption remains B2: add a native default for Document progress 0
and preserve existing status/favorite/Trash/resume defaults. The ensure payload
contains immutable identity/relationship facts only. Never upsert a full default
Document on an empty replica; that would reintroduce the reset risk.

The proof covers identical offline creation with intervening reader/organization
edits, both authority-observed sync orders, foreign-account refusal and replica
reopen. It does not qualify browser workers, complete production permissions or
archive staging. Preserve native conflict semantics without an application merger,
timestamp reducer, distributed lock, dependency patch or lossy cleanup.

Use a versioned Document namespace such as `clipper.epub.document.1` with library
identity and full archive digest as scopedId inputs. Store the full digest on EPUB
and verify it when an existing relationship is admitted. Keep archive identity
independent of parser normalization version so reader upgrades cannot create a new
library item. Reprocessing/replacing prepared content remains separate work.

Every highlight/note keeps its own native identity. Concurrent notes about the
book are both retained and displayed; equal text is not a duplicate identity.
Linked notes retain their highlight relationships. Existing one-note-per-parent
admission must be reviewed for concurrent creation, without deleting a losing note.

Use `/books/[documentId]` as the proposed reader route and persist chapter location
in its resume anchor. Explicit contents links may carry a chapter/fragment target;
restoring the saved position must not override an explicit navigation target.

The smallest end-to-end milestone is one local book imported into native storage,
reopened offline at its saved chapter, with a restored highlight and editable note.
Only then broaden fixture compatibility and resource types. This milestone exercises
all four parts of the user-selected scope before expanding UI controls.

## Resource budgets

These are the implemented initial engineering ceilings, not a claim of universal
browser capacity or simultaneous maximum-budget compatibility. Use separate EPUB schemas; the
article pipeline's 64 KiB text limit is inappropriate for whole books.

| Input | Initial ceiling |
| --- | --- |
| Original archive | 50 MiB |
| Total expanded entry bytes | 250 MiB |
| Archive entries | 5,000 |
| One chapter source | 8 MiB |
| One prepared chapter text | 4,194,304 UTF-16 code units, matching locator/text measurement |
| One embedded resource | 20 MiB |

Count actual output while expanding, and stop before storing content beyond the
limit. Declaration checks alone are insufficient. A dedicated parser Worker can
be terminated for a processing deadline before storage begins; it must not own
native issued writes. Set parse deadlines and cancellation-latency targets from
browser measurements during the first bounded parser batch, preserving valid
large-book behavior within the chosen byte ceilings. Limit simultaneous imports
to one per library owner and process entries incrementally.
