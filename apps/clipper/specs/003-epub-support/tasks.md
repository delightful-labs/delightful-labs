# EPUB support tasks

## Planning

- [x] Establish the exact latest main baseline and isolate existing work.
- [x] Record the selected scope: local import, reading, highlights and notes.
- [x] Record existing reader first and paging later.
- [x] Record EPUB 2 and EPUB 3 support and exact-file repeat imports opening the
  existing book with annotations and reading state preserved.
- [x] Record original-file retention and restoring/opening an exact match in Trash.
- [x] Record offline convergence to one item with both annotation sets retained and
  native reading-position conflict behavior.
- [x] Review library alternatives and current article-specific assumptions.
- [x] Place feature documents under Clipper specs and select this feature locally.
- [x] Record the initial compatibility/content/import defaults in the current
  package profile; later fidelity extensions remain separate scope.
- [x] Document a provisional ZIP/XML/HTML shortlist with versions, licenses,
  documented Worker APIs and alternatives; final selection needs comparison.
- [x] Complete targeted comparative package qualification: assess Storyteller and
  supported EPUB.js loading against utility interpretation, archive and sanitizer
  alternatives. Record three browser Workers, authored fixtures, bundle/module
  cost and advisories in [parser-comparison.md](parser-comparison.md). Corrected
  reference checks pass at ac20eca1; broader corpus/memory coverage remains B1/B6.
- [x] Review current release/default-branch activity for full engines and the
  proposed primitives; record the user's maintenance priority and EPUB.js preference.
- [x] Recommend a thin EPUB.js integration for the first release given the user's
  priority of getting the app working without exhaustive edge-case compatibility.
- [x] Prove EPUB.js in a focused real-book import/read/highlight/note slice with
  bounded failure and offline reopening before expanding parser compatibility.
- [x] Obtain production approval for the resulting dependency selection before
  changing manifests or the canonical lockfile.
- [x] Separate the reusable EPUB engine from Clipper in the plan and
  [package contract](contracts/package.md), following the 2026-12-02 direction.
- [x] Establish `packages/epub` public exports, independent build, packed/Worker
  consumer fixture and explicit CI/Clipper dependency routing in B1a.
- [x] Define data relationships, chapter locators, Worker contracts, import
  statecharts, native settlement, cleanup and measurable resource limits.
- [x] Draft records/relationship invariants and paging-independent locators in
  data-model.md; record import contracts/state flow and initial byte budgets.
- [x] Qualify native relation/transaction/payload APIs and persistent staging
  lifetime before claiming the data model is ready for implementation.
- [x] Qualify canonical offline import identity and immutable-only ensures with
  native defaults in the isolated B0 model. Production schema adoption remains B2.
- [x] Prepare B0's isolated native fixture and four scenarios for user review;
  see [native-convergence-proof.md](native-convergence-proof.md).
- [x] Obtain implementation review, execute B0 and record native results before
  treating the canonical identity/default initialization candidate as qualified.
- [x] Receive continuation authorization and attempt B0 locally; record the
  sandbox listener denial without treating it as a native storage failure.
- [x] Add a dedicated coordinator script and include B0 in existing Clipper CI
  verification so the proof executes on the normal hosted native runner.
- [x] Inspect hosted B0 results, correct raw permission keys/relationships and
  confirm all four strengthened scenarios pass on commit 4ea9f977.

## First complete book

Implement these as successive review batches. Keep schema/generated artifacts
and their native permission changes together, then review each consumer batch.
Tests follow the repository's implementation review gate.

| Batch | Deliverable | Main scope |
| --- | --- | --- |
| B0 | Native offline convergence design proof | Show supported identity/bootstrap behavior for concurrent imports and intervening edits before committing to schema or parser integration. Implementation review precedes running the proof. |
| B1a | EPUB workspace package and public contract | `packages/epub` (`delightful-epub`), independent build/exports, limits/preparation DTOs, packed Worker consumer and package/Clipper CI routing. Dependency approval precedes package edits. |
| B1b | EPUB.js integration and chapter preparation | Supported engine calls, bounded archive/resource access, versioned HTML/text/fragment preparation and focused EPUB 2/3 fixtures. Delegate format interpretation; qualify cancellation/release. Clipper provides its preparation profile. |
| B1c | Clipper parser integration | An owned parser child consumes the public package and maps bounded results/errors to Clipper's operation/generation contract, without native persistence in the package. |
| B2 | Native book records and library projection | Schema, generated artifacts, permissions, prepared-content storage and article/book read projection. Verify payload limits and cancellation/settlement. |
| B3 | Import owner and exact-file match | Worker protocol, library-owned import chart, duplicate lookup, Trash restore and original archive storage. |
| B4 | First book route in the current reader | One dedicated book route, chapter projection/lease, contents and internal-link navigation, resources and reader preferences. |
| B5 | Current position and private annotations | Versioned chapter anchors, paired progress writes, URL-independent private eligibility, highlights and book/highlight notes. Split progress and annotations into focused reviews. |
| B6 | Complete release qualification | Cold offline restart, device sync, corpus/accessibility, failures and article regressions after reviewed implementation. |

B1 checkpoint (2026-12-02): the private package, EPUB.js preparation chart and
Clipper parser entry passed package/packed-consumer/Worker qualification on
`5c500871`, including all 36 scenarios across three browsers and three real books.
See [the package evidence](contracts/package.md#b1-browser-evidence--2026-12-02).
B1a/B1b and the parser entry are complete. B1c's production supervision is now
qualified with B3; the complete import/read/annotation user flow remains open.
B2 is implemented and qualified at `e40fcd30`: all 12 native tests, 36 browser
scenarios, full web/service-worker types and 65 existing backend/collection
regressions passed. Native original-file/chapter/resource storage, canonical
identity/default initialization, unchanged-only upsert permissions and live book
metadata projections are covered; the selected maximum payload points fit one
transaction, so no independent persistent staging is introduced. See
[the B2 evidence](data-model.md#b2-native-qualification--2026-12-02).
B3 is implemented and qualified at `42213ba2`, following the user's approval of
implementation and tests. It adds the scoped Blob command, a single library-owned
import, validated canonical lookup, parser supervision, B2 storage and ordinary
Trash restoration. All 45 browser cases, 26 storage/import/lifecycle tests, full
web/service-worker types and 65 backend/collection regressions passed. The broader
Clipper tooling/build, browser, Worker/offline and packaged extension suites also
passed. See [B3's evidence and limits](contracts/worker.md#b3-qualification--2026-12-02).
B4 implements and locally qualifies the dedicated book route with shared reader
controls, bounded native chapter/resource reads, contents and internal/fragment
navigation, image URL leases and persisted preferences. All 34 native tests,
45 package/browser cases, the production real-book browser flow, nine article
reader browser regressions, 991 unit tests and 35 component tests passed, alongside
types, exports and the production build. See [B4's evidence and limits](contracts/worker.md#b4-qualification--2026-12-02).
The file-picker consumer now adds the public DUI native file input, scoped
selection/automatic opening, cancellation and Worker-selected feedback. Two actual
picker/reader browser flows, two native-input contract scenarios, all 37 native
tests, 991 unit tests and 40 component tests pass, along with all nine article
reader browser regressions and the 45 package/browser cases. See
[picker qualification](contracts/worker.md#file-picker-qualification--2026-12-02).
B5 positions and private annotations are implemented and qualified. The first
complete EPUB flow passes production cold offline restart and restored-profile
synchronization. See [annotation qualification](contracts/worker.md#b5-annotation-qualification--2026-12-03)
and [cold reader qualification](contracts/worker.md#b6-cold-epub-reader-qualification--2026-12-03).
B6 representative corpus, keyboard/mobile and failure qualification is recorded in
[the compatibility evidence](contracts/worker.md#b6-compatibility-and-failure-qualification--2026-12-03).
Broader corpus/assistive-technology work may extend that evidence; release approval
remains separate.

Each batch must leave existing article behavior usable. If B2's generated schema
and consumers cannot be kept compatible within a small review, show that concrete
dependency before expanding the batch. The first milestone requires B1 through B5;
parsing alone is not a completed EPUB feature. B0 must establish safe convergence
before B2 fixes the native schema.

- [x] Adapt library metadata projections and Document relationship reads to admit
  EPUBs without fake capture metadata; keep article intake processing article-specific.
- [x] Add bounded local archive ingestion and chapter preparation in a Worker.
- [x] Hash original archives and return existing library Documents for exact-file
  repeat imports without resetting progress, highlights or notes.
- [x] Converge two offline imports to one library item while retaining distinct
  book notes, highlight notes and overlapping highlights from both devices.
- [x] Restore a matching trashed book through the existing organization owner,
  reporting availability only after local durability and preserving interrupted-write custody.
- [x] Persist original content, chapters and resources with native permissions and
  an explicit local settlement outcome.
- [x] Expose local file selection with scoped opening, cancellation, failure
  feedback, exact-file reopening and ordinary Trash restoration.
- [x] Open a book in the existing reader and navigate its chapters and contents.
- [x] Save and restore chapter-aware positions independent of visual layout.
- [x] Extend private annotation admission and storage to books without source URLs.
- [x] Restore chapter-bound highlights and edit book/highlight notes.

## Qualification and release

Implementation tasks remain unchecked until implemented. The repository's review
and testing rules apply to each completed batch; this task list is not approval
to add dependencies, change product copy or publish a release.

- [x] Qualify the first complete import/read/highlight/note flow after cold offline
  restart, then same-account second-device synchronization.
- [x] Qualify representative books, resource/path handling and functional
  keyboard/mobile accessibility.
- [x] Qualify malformed files, excessive expansion, quota-error handling, cancellation,
  stale chapter results, account/access replacement and uncertain settlement.
- [x] Verify article capture/read/annotation/organization/offline regressions.
- [x] Complete the initial supported-format and known-limit documentation.
- [ ] Complete user release review; no merge or production deployment is implied.

## Later scope

- [ ] Add paging using the same stored chapter/text locators and annotations.
- [ ] Decide library search integration and EPUB-specific search navigation.
- [ ] Review other format/intake/publication extensions separately.
