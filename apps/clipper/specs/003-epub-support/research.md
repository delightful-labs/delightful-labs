# EPUB integration research


Source review on 2026-12-01 identified the following choices. The subsequent
[browser comparison](parser-comparison.md) supplies versioned integration evidence
and the dependency recommendation below; it does not qualify the production reader.

| Approach | What it provides | Fit for Clipper |
| --- | --- | --- |
| EPUB.js | Archive/package reading plus rendering, CFI locations and annotation hooks. BSD 2 Clause license. | Its default archive implementation calls Window APIs, but the supported custom requester with zip.js and xmldom works in Workers for basic EPUB 2/3. The tested release fails prefixed OPF metadata and does not settle missing navigation; see the measured comparison. Its renderer remains a later option. |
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
new renderer. The recommended ZIP/XML/HTML stack is below. Its targeted Worker
comparison passed; production integration and dependency approval remain outstanding.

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

Alternatives considered: Foliate would introduce Window/DOM dependencies into
import; EPUB.js's supported custom loading path is Worker-compatible but has
the observed compatibility failures below. Readium still needs a local archive
path; a new Window parser conflicts with existing Worker ownership. A hand-written ZIP, XML or HTML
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
The subsequent approval authorizes temporary candidate installation and the
[isolated comparison](parser-comparison.md), not production dependency adoption.
No candidate has been added to the application. Package count alone is not the decision criterion:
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
generations. The hosted comparison resolves the installed candidate to
`@storyteller/epub@1.1.1`, whose MemoryAdapter succeeds on the EPUB 3 probes and
explicitly rejects EPUB 2. Do not combine APIs from different documentation
generations. Local registry DNS remains unavailable; hosted npm supplies the
exact installation evidence.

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

## Functional comparison recommendation, reopened for maintenance review

The following was the recommendation from the functional probes. It is not a
final adoption decision: the user subsequently prioritized regular maintenance
and identified EPUB.js as the leading reuse candidate. The maintenance review
below adds evidence missing from the initial decision; assess reuse/repair costs
before choosing package internals or adding production dependencies.

Recommend the five exact pins in the shortlist for B1: zip.js 2.25.1, saxes 6.0.0,
hast-util-from-html 2.1.0, hast-util-sanitize 5.0.2 and hast-util-to-html 9.0.7.
The [measured comparison](parser-comparison.md) records all eleven candidates,
three native browser Worker engines, bundle/module costs, registry advisories,
negative outcomes and the corrected rejecting reference checks. This replaces
the initial assumption that documentation alone established the selection.

Neither tested full parser covers the selected EPUB 2/3/namespace behavior
unchanged: Storyteller's browser reader rejects EPUB 2; EPUB.js's supported custom
loader works in Workers but fails prefixed OPF and does not settle missing nav.
Do not introduce patches or ad hoc prefix replacement. This makes package-owned
interpretation of the supported OPF/spine/NCX/nav subset an explicit maintenance
cost, with upstream parser reevaluation appropriate when those gaps close.
The [package boundary](contracts/package.md) places this reusable work in
`packages/epub` (`delightful-epub`), with Clipper as the first consumer. The five
dependencies belong there; Clipper owns its preparation profile and application
integration rather than importing the parser utilities directly.

zip.js wins here on its supported Blob/indexed entry/cancellable sink boundary,
despite fflate's substantially smaller bundle. HAST wins on a shared final tree
for HTML, stored text and fragment evidence, despite sanitize-html's smaller
bundle. saxes supplies namespace identity with the smallest tested XML primitive.
The combined research Worker is 163.7 KiB gzip, with 29 included package names;
these are measured adapter costs, not a promised production bundle budget.

The corrected HAST schema and body selection passed all reference checks. B1 must
still implement archive-local resource admission, fragment-ID rewriting, bounded
XML/HTML handling and stable text normalization. The tiny authored corpus does
not replace representative books, memory/large-input measurements, archive abuse
coverage or complete import/read/annotation qualification. No production package
has been added; approval is required before editing manifests or the lockfile.

## Maintenance review — 2026-12-02

Version lookup and functional compatibility did not establish maintenance quality.
Check published releases, default-branch fixes, maintainer response and dependency
security separately. A repository push can be to any branch and does not prove
that a fix is available in the installed npm version. The dates below come from
upstream APIs/tags, rather than relative dates in cached search snippets.

| Candidate | Observed release/development activity | Implication |
| --- | --- | --- |
| EPUB.js | npm still tags 0.3.93 as latest. Its version-bump commit is 2022-02-15. The latest default-branch merge is 2026-03-24; two fixes for memory leaks and mobile scroll jitter merged that day. GitHub's latest Release object is v0.3.88, dated 2020-07-01, distinct from npm's later versions. | There is maintenance activity, but this is not evidence of regular current package releases. Establish how an adopted fix reaches a pinned consumable release. |
| Readium TS | Navigator 2.17.0 released 2026-11-25; 2.16.0/2.16.1 released 2026-11-20, with several other component releases in November. | Stronger recent release cadence; local archive ingestion and fit with Clipper's existing reader remain to be qualified. |
| Storyteller EPUB | The upstream EPUB 1.1.1 tag is dated 2026-11-18, and npm publishes @storyteller/epub 1.1.1. | Recent versioned activity, but the tested browser EPUB 2 restriction still applies. Other Storyteller app releases do not by themselves establish EPUB-library maintenance. |
| Foliate JS | Latest default-branch commit is 2026-05-01, following April changes. | Some development activity; it is not a regular stable-release alternative on the reviewed evidence. |
| zip.js | v2.25.1 released 2026-11-29, following 2.25.0 on 2026-11-12 and 2.24.0 on 2026-10-16. | The proposed archive primitive has an observable recent release cadence. |
| HAST HTML parser / serializer | from-html 2.1.0 released 2026-11-06; to-html 9.0.7 on 2026-11-18, following 9.0.6 on 2026-10-29. | Recent releases, but assess each utility individually rather than treating the entire ecosystem as one cadence. |
| HAST sanitizer | 5.0.2 released 2024-10-25; preceding releases are in 2023. | The proposed sanitizer does not meet a claim of frequent recent releases. Quiet mature code is not automatically abandoned, but security support must be assessed. |
| saxes | Latest default-branch commit is 2025-10-14. The five newest commits inspected update development dependencies. | Do not present the XML recommendation as regularly receiving functional maintenance without further evidence. |

Primary evidence: EPUB.js [npm tags/version history](https://www.npmjs.com/package/epubjs?activeTab=versions),
[0.3.93 version commit](https://github.com/futurepress/epub.js/commit/0963efe979e34d53507fee1dc10827ecb07fdc75),
[latest default-branch merge](https://github.com/futurepress/epub.js/commit/eee359d0790002115a1156a9833c54f4bcd44c1d),
[memory-leak PR](https://github.com/futurepress/epub.js/pull/1414),
[scroll-jitter PR](https://github.com/futurepress/epub.js/pull/1417),
[GitHub releases](https://github.com/futurepress/epub.js/releases);
[Readium releases](https://github.com/readium/ts-toolkit/releases),
[Storyteller tags](https://gitlab.com/storyteller-platform/storyteller/-/tags),
[Foliate history](https://github.com/johnfactotum/foliate-js/commits/main/),
[zip.js releases](https://github.com/gildas-lormeau/zip.js/releases),
[HAST parser releases](https://github.com/syntax-tree/hast-util-from-html/releases),
[serializer releases](https://github.com/syntax-tree/hast-util-to-html/releases),
[sanitizer releases](https://github.com/syntax-tree/hast-util-sanitize/releases)
and [saxes history](https://github.com/lddubeau/saxes/commits/master/).

Treat EPUB.js as the user's preferred reuse candidate. Its functional breadth and
future paging fit warrant a focused supported-integration/upstream-fix assessment,
but its published-release cadence is a real concern under the new maintenance
criterion. Do not equate popularity with ongoing support or promise that branch
fixes are included in npm 0.3.93. Compare that adoption/support cost with Readium
and with owning an EPUB engine before implementation. The separate workspace
package can encapsulate a third-party engine; it does not require reimplementing
EPUB interpretation. The five-utility fallback needs the same maintenance review.

## First-release recommendation after effort/scope review

The user clarified that getting the app running with ordinary books takes
priority over exhaustive compatibility edge cases. Recommend EPUB.js for the
first-release vertical slice, inside the thin workspace package. We have evidence
that its supported custom requester reads basic EPUB 2/3 in real Workers. The
two authored failure probes justify bounded refusal and documented limitations;
they do not establish that replacing the engine has a better cost/benefit ratio.
The prevalence of the namespace case in actual books has not been measured.

Keep basic ingestion safety and the existing Clipper reader/annotation/storage
work. Do not start a fork, add parser patches or implement replacement OPF/NCX/nav
interpretation to satisfy a synthetic edge case before the core app works. A
small real-book vertical slice establishes practical fit. Only reconsider the
engine if actual books block a core requirement and the smaller supported route
cannot meet it. Production dependency approval still precedes installation; sparse
release cadence is an explicit tradeoff, not a claim of regular package updates.
