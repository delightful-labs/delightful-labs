# Clipper logical data model

**Annotation design update:** [The current model review](annotation-model-review.md)
records user-approved local Highlight/Note shapes, native Jazz text/history/ranges
and deletion, and the reviewed storage layout. It supersedes older annotation
proposals below where they differ; application implementation remains unfinished.

**Updated**: 2026-11-12. Logical model for the full accepted product, not a claim that every row below exists. Native schemas and owner policies are implemented in `apps/web/src/lib/backend/jazz`; PR #19 now includes independent note entities, linked revisions and note-keyed recovery drafts. Highlight entities/workflows, the note editor and AT Protocol integration remain unimplemented. See tasks.md and the handoff for other implementation evidence.

## Identity and authorization

Every source-of-truth row carries or inherits an enforced `libraryId`/owner relation. The library belongs to one DLF/Jazz account. Every client read/write and native asset relationship must enforce the same owner server-side; UI filters are insufficient. Tags, annotations, attachments and assets cannot reference another owner's rows. No public grants or collaborative roles are introduced.

## Records

| Record | Important fields | Relationships / invariants |
| --- | --- | --- |
| Library | ID = authenticated account UUID, immutable owner ID and bootstrap format 1 | One canonical root per account; idempotently ensure only this immutable payload. Empty replicas never trigger another identity or random root ID; mutable data/migrations are separate. |
| Document | Jazz identity, library, sourceUrl?, readingProgress, resumePosition?, status, favorite, attachment? | One current saved reading position: a native scalar fraction (initially 0, bounded to 0–1) and its matching optional native JSON anchor. Save them together; no observation history or historical maximum. Library and attachment are Jazz relationships. Jazz owns creation metadata. |
| Article | title, excerpt?, author?, publishedAt?, language?, site?, source?, html, text | Article attachment with its own content and metadata. Site is a Jazz relationship. |
| Site | origin, name?, favicon? | Reused within the owning library by normalized origin. Favicon is an Asset relationship. |
| SourceIdentity | ID, libraryId, normalized accepted URL key, documentId, evidence kind/time, redirect target? | Preserve raw observed aliases separately. Revalidate shortening destinations. Duplicate reconciling must retain annotations and captures. |
| Representation | ID, documentId, kind source/reader, normalizationVersion, selectorVersion, textHash, textLengthCodePoints, native sanitized payload, heading/footnote metadata | A successful reader snapshot is fixed in MVP. Source representation may retain selectors/quote/provenance rather than a full duplicate raw page. No historical revision UI required. |
| Asset | ID, documentId, sourceURL, mediaType, byteCount, width/height?, content fingerprint when needed, native byte payload, processingVersion | Content-addressed only within owner scope; reference tracking prevents deleting bytes needed by another retained record. |
| Highlight (annotation) | ID, libraryId, documentId, originalQuote, createdAt, deletedAt?, defaultColor? | Independent entity with its own stable identity and explicit Document association. One color in MVP, optional metadata supports future colors. One logical annotation can have multiple rendered spans and representations. Overlaps never merge. No resize command. |
| Anchor | ID, annotationId, attachment relationship, selectors, normalizationVersion, status resolved/ambiguous/unresolved, derivedFrom? | W3C-compatible quote exact/prefix/suffix and code-point start/end; optional internal DOM path. Original selectors immutable. Deriving a reader anchor does not overwrite source evidence. No candidate repair workflow. |
| Note | ID, libraryId, documentId, optional highlight link, content, editedAt, deletedAt? | Independent entity with its own stable identity. Document association is a relationship rather than the note's identity. One active editable note per parent remains a cardinality rule; concurrent creation needs separate reconciliation. Plain text, linkification at view. Retain conflicting text until reconciled rather than last-write overwrite loss. |
| NoteRevision | ID, libraryId, noteId, text, causal parent revision IDs, editedAt | Current immutable full-text conflict storage. Content belongs to an independently identified note; revision IDs and timestamps cannot replace the note's identity. Concurrent heads are retained until explicitly reconciled. |
| Tag | ID, libraryId, displayName, normalizedKey, deletedAt? | Trim outer whitespace; case-insensitive identity. Proposed Unicode NFC + locale-independent fold/version; implementation must qualify non-ASCII collisions before schema lock. Rename collision fails clearly rather than silently merge. |
| TagAssignment | ID, tagId, targetType article/highlight, targetId | Unique relation, no inherited parent/child assignment. Global deletion removes/hides assignments including Trash. |
| ReadingPosition | version, offset, quote, prefix, suffix, interactedAt | One current Document-owned resume anchor, initially absent, with matching scalar progress. Replaced on save using native Jazz conflict resolution. No independent identity, per-device records, observation set or application timestamp ordering. Apply on opening; remote changes never jump an active article. |
| ReaderPreferences | ID, account, theme Light/Dark/System, fontFamily, fontSize, lineSpacing, readingWidth | Shared preferences with local cached value. No named presets, width matching, custom font upload, or per-device overrides. |


## Accepted Document model (2026-11-12)

This decision supersedes the earlier Article-as-primary-object and independent immutable-Document library-item descriptions. The native schema now implements the Document/Article split using named Jazz joins and a fresh baseline. Browser qualification is tracked in tasks.md; historical entity descriptions above are superseded by this section.

```ts
type ReadingStatus = 'inbox' | 'later' | 'archive'

type Document = {
  library: Library // Jazz relationship
  sourceUrl: string | null // Original URL supplied when saving
  readingProgress: number // Required, initially 0, bounded to 0–1
  resumePosition: ReadingPosition | null
  favorite: boolean
  attachment: Article | PDF | EPUB | null // Jazz relationship; PDF/EPUB deferred
} & (
  | { status: ReadingStatus }
  | { status: 'trashed'; previousStatus: ReadingStatus }
)

type Article = {
  title: string
  excerpt: string | null // Retain the parser description for library previews
  author: string | null
  publishedAt: string | null
  language: string | null
  site: Site | null // Jazz relationship
  source: CaptureSource | null
  html: string // Sanitized captured HTML
  text: string // Extracted readable text
}

type Site = {
  origin: string // Normalized origin; subdomains remain separate
  name: string | null
  favicon: Asset | null // Jazz relationship
}

type CaptureSource = {
  resolvedUrl: string // URL that returned the captured content after redirects
  canonicalUrl: string | null // Accepted publisher declaration
}

type ReadingPosition = {
  version: 1
  offset: number
  quote: string
  prefix: string
  suffix: string
  interactedAt: Date
}
```

**User-confirmed correction (2026-11-12):** Restore the original Document/Article
separation. Document contains saved-item state and an actual attachment relationship;
article metadata belongs to Article. Article does not extend Document. There is no
application-facing attachmentId, representationId or contentRepresentationId, and no
redundant `kind: 'article'`. Jazz owns record identity and creation metadata. Backing
foreign-key columns required by Jazz belong to persistence wiring; callers consume
relationships through joined records. Site and favicon are reusable relationships
within the owning library, with cross-library references prohibited.

**Approved URL semantics:** Document.sourceUrl preserves the originally supplied URL,
including meaningful query parameters and fragments. Capturing, redirecting or observing
a canonical declaration does not overwrite it. Each attachment can carry CaptureSource,
so these fields also apply to future PDFs and EPUBs. CaptureSource is a shared field
shape, not a requirement for another table. Uploads can have no web source. resolvedUrl
replaces the ambiguous finalUrl name. canonicalUrl is a publisher declaration that can
inform duplicate detection; it is not record identity and cannot automatically merge
Documents or annotations. Site follows the captured/resolved origin, not a cross-domain
canonical hint. Replacing an attachment may change its capture evidence while retaining
the Document's identity and reading state. PDF/EPUB ingestion remains deferred.

ReadingPosition.interactedAt is a Date in the domain model. Serialization boundaries
must explicitly encode/decode it when their transport does not preserve Dates.

Saving creates the Document with progress 0 and a null resume anchor in the same owned transaction. Jazz `$createdAt` records creation. Content attachment, failure, retry and re-clipping preserve Document identity and its current reading state. Required numeric progress reaches library/reader contracts without consumer defaults. Progress and the anchor represent the same saved position; both may move backward. The November 30 owner decision below supersedes the former independent furthest-progress rule.

A trashed Document requires previousStatus. Non-trashed variants omit it; restore returns to previousStatus and removes the Trash-only field. This union replaces separate logical Trash/status flags while keeping the user's previous reading status recoverable.

Notes and highlights associate with the Document; anchors reference the attachment representation. The library lists Documents only, not independent attachment/content rows. Multiple formats of a book are separate Documents under this single-attachment decision. Source-identity deduplication must preserve user records and annotations. Legacy record conversion is not required for the disposable development baseline.

Development data is disposable. The user authorized a fresh current-schema baseline,
removal of historical migrations/snapshots and no legacy conversion. Reset incompatible
development databases explicitly; normal startup must not silently erase data. Runtime
conversion and concurrent offline progress qualification remain unfinished.

### Single saved reading position (owner decision 2026-11-30)

The owner rejected furthest-ever progress and observation histories. Keep the
existing Document fields as one saved position: native scalar `readingProgress`
and a single native JSON `resumePosition` anchor. This specification replaces
the previous cleanup plan. The working branch implements it; qualification is
recorded in the [cleanup ledger](../../../../specs/005-code-quality-jazz-adoption/spec.md).

- **Replace on save:** progress and anchor come from the same measurement and
  are written together in the existing owned transaction. Reading backward
  replaces the previous position; no `Math.max` or monotonic merge remains in
  storage, queued writes, live projections or UI consumers.
- **Native storage and sync:** use one `s.float()` and one validated nullable
  `s.json(...)` anchor with native Jazz conflict resolution. Remove grow-only
  sets, decimal-string codecs, observation sorting, per-device position records
  and custom timestamp/operation-ID conflict selection. No new SDK patch,
  dependency or reconciliation actor is required.
- **Existing ownership:** the worker reader owns measurement admission, live
  position, debounce, persistence and settlement. Viewport adapters report
  geometry/location; library and reader project the same current progress.
  Preserve scope checks, access policies, uncertain-write handling and shutdown.
- **Creation and content:** initialize progress to 0 and anchor to null for all
  saves, including URL-only items. Attaching content or retrying capture preserves
  current reading state. Quote/context restoration remains supported; a percentage
  alone does not replace the resume anchor.
- **Reset:** Clipper has no production data and old clients need no support.
  Remove obsolete schema/codec paths without migration, backfill or dual writes.
  This authorization does not apply to Finance data.

Acceptance must prove that reaching 80%, then saving at 20%, produces 20% in
both reader and library and resumes at 20% after restart. Cover immediate live
updates before debounce, final-position flush, attachment/retry preservation,
invalid input, scope changes and permission failures. Qualify independent offline
device saves, full process restarts, reconnect and convergence under native Jazz
conflict resolution without asserting an application-selected maximum or timestamp
winner. Verify remote updates do not scroll an already-open reader. Replace old
maximum-retention tests with this behavior; retain local/remote/unknown settlement
coverage. No PDF/EPUB or content-refresh work is added.

## AT Protocol identity boundary

Research follow-up (2026-11-07): [AT Protocol highlights and notes research](../../docs/atproto-research.md)
compares public Lexicons, private Spaces, anchoring, offline reconciliation and DLF/backup ownership.
It consolidates accepted publication behavior, with unapproved mechanics kept separate.
The 2026-11-16 review supersedes custom companions with direct `at.margin.note`
reuse; separate private Jazz identities do not require separate public records.
Jazz upgrade and backend hosting are being handled independently; this research
does not authorize implementation or migration.

AT Protocol support is confirmed product intent; the original planning conversation did not carry it into this specification. Notes and highlights therefore need their own records and identities, with explicit Document relationships, regardless of the eventual AT storage/publication choice. The Document must not be the only address through which an annotation can be retrieved. A note attached to a highlight has its own identity, not the highlight's identity.

AT Protocol addresses records with an AT URI containing repository identity, collection and record key. A version-specific strong reference additionally carries a CID; record address and content version are different concepts. See the official [data repository guide](https://atproto.com/guides/data-repos) and [AT URI specification](https://atproto.com/specs/at-uri-scheme). DLF owns shared identity integration and the broader cross-app AT Protocol boundary, starting with identity. Clipper domain IDs must remain independent of DIDs, provider subjects, AT record keys and content-version identifiers. No Lexicon namespace, record-key format, source-of-truth or publication lifecycle is selected here; those choices are not prerequisites for modeling independent local entities. A portable article reference also needs design because a private Jazz article ID alone is not an externally resolvable source reference.

Notes and linked note revisions have independent identities and explicit Document associations. Recovery drafts are keyed by note identity and removed only after exact durable acknowledgment. Legacy article-keyed revision import and draft conversion are removed with the disposable-data baseline. Retaining full-text revision history versus another qualified conflict-safe text model remains an implementation decision to review; AT Protocol integration does not require exporting the internal revision graph. Clipper consumes DLF identity capabilities rather than adding an account-linking system.

## Device-local records (not synced authority)

Add Link immediately creates a Document and optionally attaches supplied Article content through the same operation. Native `libraryDocuments` joins to `articles`; Article stores HTML/text and joins to reusable `sites`. Capture processing state is separate from saved-item state. The old snapshot, representation and article-source tables are removed. A dedicated worker processes missing-content Documents serially. No separate intake graph or IndexedDB journal is selected. See [durable-capture-design.md](durable-capture-design.md). Pre-session external intake remains a distinct future boundary.

- Availability ledger keyed by account/representation/asset: native row availability and local write settlement; derive offline-complete only when required native text/byte values are locally available.
- Chromium source references: at most eight small Chrome-storage records containing version/ID, tab/document, URL and ready/issued phase, with account ID on issued markers. They hold no article HTML or credentials and are not a second article database. The trusted offscreen runtime waits for identity, serializes saves and never replays issued references. Pre-session mobile-share handoff remains a separate future qualification; never silently attach old-account work to a new account.
- Worker search checkpoint: account, schema/index versions, source sequence/hash and serialized index. Discard/rebuild on mismatch; maintain separate default/Trash scopes without losing retained text.
- Note drafts use independent note identity, local edit sequence, draft text, base revision IDs and exact durable acknowledgment. Parent association comes from the note entity. Never clear on an unconfirmed persistence result.
- Same-profile web capture uses Web Locks; Chromium extension launch/save queues and offscreen lifetime are implemented. Future asset coordination still needs qualification. A local lock/lease is not a global lock, and does not authorize replay of an uncertain native operation. No separate durable checkpoint store is selected for PWA capture.

## State and durability rules

A document is link-only when no usable text exists, partial when captured content is known/suspected incomplete, and readable when text is locally persisted. Asset completeness is separate. A failed image does not downgrade readable text to failed capture. Schema availability, local persistence, remote acceptance and runtime lifecycle are separate dimensions, not duplicate booleans that reconstruct actor state.

Write confirmation uses alpha.59 local durability waits. Global acceptance may be pending offline; rejection later must produce recoverable status and retain note drafts. A transaction groups related logical rows where supported; external asset acquisition is staged outside it. Local commit outcome uncertainty is reconciled by stable operation IDs before retry, not replayed blindly.

Concurrent duplicate captures may temporarily produce provisional records offline. On sync, a deterministic canonical identity winner (stable document ID ordering under verified identity key) gathers aliases/annotations without erasing source snapshots. Recheck invariants at writes and preserve unresolved merges for retry. Exact server constraints/transaction support must be qualified before this algorithm is considered implementation-ready.

## Anchor normalization contract

`clipper-text-v1`: visible readable text nodes in document order; exclude reader controls and hidden/non-content nodes; normalize line endings; decode HTML entities through inert parse; define deterministic separators for paragraph/heading/list boundaries and `<br>`; preserve internal text meaning. Each separator maps to a boundary in the final sanitized DOM. W3C offsets count Unicode code points; conversion maps to DOM UTF-16 offsets without splitting surrogate pairs/graphemes. Rules require fixture proof before v1 freeze.

Source-page capture has its own projection and scope. Its offsets are never applied blindly to the extracted projection. Match exact quote/context against target projection, validate unique result, persist derived anchor under target representation. Multiple plausible results → ambiguous; no exact reliable result → unresolved. Keep saved quote and notes readable in either outcome.

## Trash, permanent delete, and Undo

Trash preserves the full document graph with prior status; default searches filter the graph by parent document lifecycle. Restore clears Trash and returns prior status, tags, favorite and position. No expiry. An attempted duplicate of trashed source offers Restore, never auto-restores.

Permanent deletion requires confirmation naming article plus annotations; commit a durable owner-scoped deletion marker first, hide content immediately, then clean dependent rows/assets/index entries idempotently. Offline devices must honor the marker on reconnect instead of resurrecting data. Server/backup erasure guarantees are not claimed without provider policy verification.

Only highlight-delete Undo is in MVP. Keep a local bounded operation record containing highlight ID, note and tag/anchor references. Proposed 10-second availability, accessible dismiss/Undo, expiry does not delete unrelated annotations. Restoration preserves identities; intervening permanent parent deletion or authorization loss prevents restoration with a clear outcome. Broad tag/status/bulk Undo remains deferred.

## Partial capture retry boundary

Retry may enrich an incomplete initial capture under its existing document. Stage candidate text, verify durability and evaluate whether annotations already depend on the partial representation. Without annotations, replace the incomplete provisional representation before marking capture complete. With annotations, preserve their original quote/context and representation; never discard it while deriving the completed representation. This narrow initial-capture repair must not become general refresh/history UI; if implementation cannot maintain it safely, retain partial content and expose failure instead of corrupting annotations. This interaction remains an explicit proof case.

Native storage boundary (PR #5): Jazz owns byte representation, transfer and storage integrity. Clipper owns bounded domain validation, parent relationships, publication and uncertain-operation reconciliation. The initial publication transaction inserts snapshot, asset and document atomically after its operation journal; no application-level blob parts or compression protocol is selected.
