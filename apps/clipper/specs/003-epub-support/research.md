# EPUB integration research


Source review on 2026-12-01 identified the following choices. Upstream branch
sources establish integration concerns, not a qualified package/version selection.

| Approach | What it provides | Fit for Clipper |
| --- | --- | --- |
| EPUB.js | Archive/package reading plus rendering, CFI locations and annotation hooks. BSD 2 Clause license. | Its archive implementation directly calls `window.decodeURIComponent` and `window.URL`; it is not an unchanged Worker importer. Its renderer remains an option if dedicated ebook presentation is selected. |
| Readium TypeScript toolkit | Publication models, locators and browser navigation. BSD style licensing. | A useful renderer/model candidate, but the reviewed web architecture starts from a publication manifest/resources. A local EPUB archive ingestion path still needs design; do not assume the Navigator imports local archives. |
| foliate-js | Modular EPUB loading, pagination, progress, search and annotation rendering. MIT license. | A credible dedicated reader option. Its EPUB implementation constructs `DOMParser` and accesses DOM interfaces, so it is not directly usable as a browser Worker importer. Its README explicitly describes unstable APIs and no releases. |
| Existing Clipper reader with ZIP/XML libraries | Reuses current preferences, selection measurement, native highlight rendering, notes and Worker ownership. | Best initial direction if the product wants Clipper-style scrolling. Requires Clipper to interpret the supported EPUB package/navigation subset and prepare chapters; this maintenance cost must be explicit. |

Sources: [EPUB.js archive implementation](https://github.com/futurepress/epub.js/blob/master/src/archive.js),
[EPUB.js manifest](https://github.com/futurepress/epub.js/blob/master/package.json),
[Readium Web architecture](https://readium.org/ts-toolkit/),
[Readium Publication model](https://github.com/readium/ts-toolkit/blob/develop/shared/src/publication/Publication.ts),
[foliate-js overview](https://github.com/johnfactotum/foliate-js/blob/main/README.md),
[foliate-js EPUB implementation](https://github.com/johnfactotum/foliate-js/blob/main/epub.js)
and [license](https://github.com/johnfactotum/foliate-js/blob/main/LICENSE).

The existing-reader approach uses `@zip.js/zip.js` as the recommended archive candidate.
Its supported API accepts streams and an AbortSignal for entry decompression.
Use a bounded output sink to count actual expanded bytes; cancellation alone is
not a decompression budget. Investigate `saxes` for namespace-aware package/XML
parsing in the Worker. It explicitly does not parse malformed HTML; the HAST
utilities recommended below cover chapter HTML parsing and sanitization.
The existing server-side JSDOM/DOMPurify article extractor is not a browser Worker
solution. No package or compatibility shim is installed here.

Sources: [zip.js streams](https://github.com/gildas-lormeau/zip.js/blob/master/README.md),
[entry cancellation API](https://gildas-lormeau.github.io/zip.js/api/interfaces/ZipFileEntryGetDataOptions.html)
and [saxes scope](https://github.com/lddubeau/saxes/blob/master/README.md).

### Concrete changes revealed by source review

The library API exposes `LibraryArticle[]` and its reads return `CaptureDocument`.
`captureDocumentRecord` requires exactly one capture row, with the same ID as its
Document. Introduce a library projection that admits both articles and EPUBs;
keep capture records and missing-content article processing specific to articles.
Do not fabricate a capture URL or schedule book imports on the article queue.

Annotation creation currently requires a source string in both domain guards and
native persistence, and its eligibility read joins an Article attachment.
Private EPUB annotations need eligibility based on the admitted book/chapter
relationship, even when no public URL exists. Update that guard and persistence
contract together. A local filename, ISBN or blob URL must not be used as a fake
public source. Keep public publication eligibility separate from private editing.

The existing DOM bridge measures UTF-16 offsets and uses native CSS Highlights.
Keep this text-unit contract explicit when adding chapter locators; do not switch
to code-point offsets without conversion. Chapter text hash plus normalization
version qualifies the evidence, while chapter identity limits where recovery may
search. Layout changes must not change these stored text coordinates.


## Research conclusion

The user selected the existing reader first and paging later. Prioritize a bounded
Worker importer and reuse Clipper presentation and annotation behavior. Keep
EPUB.js, Readium and foliate-js as evaluated alternatives; none is selected as a
new renderer. The recommended ZIP/XML/HTML stack is below; native browser
qualification and approval to add dependencies remain outstanding.

## Provisional dependency shortlist

This shortlist is not a final package decision. The first research pass checked
documented APIs, licenses, versions and the fit with Worker ownership, but did not
run a comparative EPUB corpus, measure browser bundles/memory or exhaust supported
full-parser integration paths. The expanded review below takes precedence over
any earlier implication that the five-package set was already established as best.

Versions and licenses checked with `pnpm view` on 2026-12-01. These are proposed
exact pins, not installed dependencies or claims of browser qualification.

| Package | Version | License | Responsibility |
| --- | --- | --- | --- |
| `@zip.js/zip.js` | 2.25.1 | BSD-3-Clause | Read a Blob archive, enumerate entries and decompress to bounded streams with AbortSignal cancellation. |
| `saxes` | 6.0.0 | ISC | Parse container, OPF and EPUB 2 NCX as namespace-aware XML. |
| `hast-util-from-html` | 2.1.0 | MIT | Parse chapter/navigation markup into a plain syntax tree without browser DOMParser. |
| `hast-util-sanitize` | 5.0.2 | MIT | Apply a reviewed allowlist to the chapter tree. |
| `hast-util-to-html` | 9.0.7 | MIT | Serialize the sanitized tree for the existing reader. |

Use the direct HAST utilities rather than installing the full unified/rehype
pipeline. Their published docs include browser usage; the importer still needs
an actual Vite/browser Worker check before adoption. `hast-util-from-html` uses
parse5. Avoid its isomorphic alternative, which selects browser DOM APIs.
Keep source package parsing separate from chapter HTML preparation so EPUB XML
namespaces and navigation attributes are interpreted before HTML normalization.

Use the same tree to derive chapter text and sanitized HTML. Resolve archive-local
links/resources to admitted paths and explicit references. Preserve a mapping from
original fragment IDs to sanitized IDs; sanitizer clobber protection can rename
IDs. Run sanitization after content transformations, and do not add unchecked
markup afterward. Native resource URL binding is limited to admitted assets.

Initial Clipper typography allows a small structural HTML subset and avoids
publisher stylesheet parsing. CSS preservation would require its own parser and
URL policy; this recommendation does not silently add custom CSS sanitization.

Alternatives considered: EPUB.js/Foliate would introduce Window/DOM dependencies
into import; Readium would still need a local archive path; a new Window parser
would conflict with existing Worker ownership. A hand-written ZIP, XML or HTML
parser/sanitizer is not recommended. The application must still implement the
bounded EPUB package/spine/navigation interpretation; these utilities are not a
complete EPUB library.

Sources: [HTML parsing utility](https://github.com/syntax-tree/hast-util-from-html),
[sanitizer](https://github.com/syntax-tree/hast-util-sanitize),
[HTML serializer](https://github.com/syntax-tree/hast-util-to-html), and the ZIP/XML
primary sources above. Registry metadata supplies the exact package pins/licenses.

## Native offline convergence findings

The user selected one library item after disconnected exact-file imports sync,
with both annotation sets retained. Local lookup is insufficient. Jazz documents
known-ID upsert and offline mergeable transactions; serializable transactions
require authority acceptance and cannot provide accepted offline uniqueness.
See [writing data](https://jazz.tools/docs/writing/writing-data) and
[transactions](https://jazz.tools/docs/writing/transactions).

The pinned installed beta.7 declarations expose transaction upsert with a partial
payload and insert with caller-supplied ID. Its column-builder docs state that
insert/restore apply schema defaults; safe create-only mutable defaults on upsert
were not established. Clipper already uses scopedId for canonical tags and native
upsert for canonical library roots. These support investigating canonical import
identity but do not prove initialization preserves remote user edits.

The [native design proof](native-convergence-proof.md) subsequently passed all four
hosted scenarios. Adopt its immutable-only canonical ensure/native-default boundary
for B2 rather than a custom duplicate merger or timestamp reducer. This qualifies
the isolated native mechanism, not browser execution or the complete production
schema/permission design.

## Expanded parser comparison

The user's question about package selection prompted this deeper source review.
No dependency installation is authorized by that question, and no candidate has
been added to the application. Package count alone is not the decision criterion:
the EPUB-specific code and transitive dependencies also matter.

### Archive extraction

| Candidate | Evidence relevant to Clipper | Assessment |
| --- | --- | --- |
| zip.js | Blob readers, Web Streams output and AbortSignal entry cancellation are documented. Supports indexed archive entries. | Strong provisional fit for bounded lazy resource extraction. Establish actual Worker bundle, allocation overhead and cancellation behavior before selection. |
| fflate | Pure JavaScript, streaming ZIP extraction and asynchronous termination are documented. | A serious alternative, especially for small bundles. Compare entry lookup, actual output-byte enforcement and entry-name handling with zip.js. Do not assume zip.js is faster or smaller. |
| JSZip | Its documentation states that async extraction materializes full results, with lower-level chunk/pause interfaces available. | Viable for bounded small inputs, but a less direct fit for our preferred Blob/streaming extraction boundary. This is not a claim that it cannot stream. |

[fflate documentation](https://github.com/101arrowz/fflate/blob/master/README.md),
[zip.js documentation](https://github.com/gildas-lormeau/zip.js/blob/master/README.md)
and [JSZip limitations](https://github.com/Stuk/jszip/blob/main/documentation/limitations.md)
support this comparison. zip.js publishes its own
[benchmarks](https://github.com/gildas-lormeau/zip.js/blob/master/BENCHMARKS.md);
those are maintainer-run Node workloads, not Clipper browser measurements.

### XML and EPUB interpretation

| Candidate | Benefit | Cost or remaining question |
| --- | --- | --- |
| saxes | Strict XML parsing with namespace support enabled explicitly; no automatic DTD entity acquisition. | SAX events leave OPF, NCX, metadata and navigation interpretation to Clipper. The library does not bound event payload sizes itself. |
| fast-xml-parser | Convenient document-to-object API and browser support. | Evaluate namespace identity and preservation of order before adopting its object model for EPUB. Entity handling and numeric coercion need explicit configuration. |
| @xmldom/xmldom | JavaScript XML DOM with namespace APIs; distinct from relying on the browser's Window-only DOMParser. | A whole XML tree rather than SAX events. Could reduce integration code with a full EPUB parser; not an HTML sanitizer. |
| Storyteller EPUB library | Its publisher documents browser reading with MemoryAdapter and higher-level metadata/manifest/spine APIs. Also documents EPUB 2 upgrading. | A previously missed full-parser candidate. The documented upgrade examples use writable/filesystem operations, while browser MemoryAdapter is read-only. EPUB 2 handling entirely inside a Worker remains unverified. Confirm the currently published package name/version: sources show both @storyteller/epub and @storyteller-platform/epub. |
| EPUB.js with custom loading | Public Book options accept requestMethod, and open supports OPF/directory input. Source selects NCX or EPUB 3 navigation. | Reassess using an archive-backed requester and replacements disabled, without invoking its renderer/default ZIP loader. Native Window calls in the default archive path alone do not prove this supported integration impossible. Module imports, XML DOM behavior, cancellation and rejected navigation loads need an actual Worker spike. |

Primary sources: [saxes capabilities and limits](https://github.com/lddubeau/saxes/blob/master/README.md),
[fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser),
[Storyteller's browser/XML/upgrade announcement](https://storyteller-platform.dev/blog/20261001_epub_v1/),
[Storyteller package documentation](https://gitlab.com/storyteller-platform/storyteller/-/raw/main/libraries/epub/README.md),
[EPUB.js Book loading](https://github.com/futurepress/epub.js/blob/master/src/book.js),
[resource replacement](https://github.com/futurepress/epub.js/blob/master/src/resources.js)
and [navigation parsing](https://github.com/futurepress/epub.js/blob/master/src/navigation.js).

Storyteller's announcement and retrieved repository README describe different API
generations. Treat that discrepancy as unresolved version evidence; do not combine
their APIs into an invented integration. Registry lookup from the local shell
failed because registry.npmjs.org could not resolve during this review.

### HTML preparation

| Candidate | Fit | Tradeoff |
| --- | --- | --- |
| HAST parsing/sanitization/serialization | DOM-independent tree processing; one final sanitized tree can supply both reader HTML and its text/fragment mappings. | Three direct packages plus transitive dependencies. Browser docs support evaluating it, not a claim of measured Worker compatibility or security superiority. |
| sanitize-html | Parses and sanitizes without a browser DOM; supports bundled browser usage. | Its current docs primarily target Node, use htmlparser2 and flag browser limitations around style parsing. Compare a restricted no-publisher-CSS configuration rather than dismissing it. |
| Existing DOMPurify | Reuses an already selected sanitizer with broad browser testing. | Requires a DOM. Current server JSDOM usage does not make it a browser Worker sanitizer; any supported DOM adapter or narrow Window integration needs explicit architectural evaluation. Do not substitute an unqualified DOM shim. |

Sources: [HAST HTML parser](https://github.com/syntax-tree/hast-util-from-html),
[HAST sanitizer](https://github.com/syntax-tree/hast-util-sanitize),
[current sanitize-html docs](https://github.com/apostrophecms/apostrophe/blob/main/packages/sanitize-html/README.md)
and [DOMPurify's DOM requirements](https://github.com/cure53/DOMPurify/blob/main/README.md).
The old standalone sanitize-html repository is archived because the project moved
to a monorepo; that is not evidence that maintenance stopped.

## Package decision still required

Before asking to install a final stack, qualify one full-parser route against the
five-package fallback. Compare EPUB 2 NCX and EPUB 3 navigation, nested resource
paths/fragments, metadata namespaces, cancellation, actual expansion bounds, and
sanitized HTML/text consistency. Build using Clipper's Vite Worker configuration;
record exact package versions, compressed output sizes, dependency graph, corpus
results and current advisories. A maintainer benchmark or npm download count alone
does not establish the choice.

Current confidence: zip.js and the HAST utilities have a reasonable documented
fit; saxes is reasonable only if Clipper truly needs to interpret EPUB itself.
Prefer a supported full EPUB parser if qualification shows it reduces custom code
while meeting both format versions, Worker placement and resource bounds. No final
winner is established by the research so far.
