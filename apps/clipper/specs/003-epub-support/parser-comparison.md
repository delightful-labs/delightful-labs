# Parser comparison experiment

The user approved an isolated comparison and temporary package installation on
2026-12-01. This authorizes the research fixture and its execution, without adding
production dependencies. Candidate adapters live under
`tests/epub-parser-comparison/`. A temporary branch-only research job in the
Clipper workflow ran independently of the full app browser suite; it was removed
after recording the evidence so normal CI does not reinstall unselected packages.

Run from the Clipper coordinator with its frozen workspace dependencies and
Playwright browsers installed:

```sh
node tests/epub-parser-comparison/run.mjs
```

The runner installs candidates in an OS temporary directory, disables install
scripts, records exact resolved versions/integrities and the temporary lock hash,
and deletes that directory afterward. Application manifests and the canonical
lockfile stay unchanged. JSON evidence and the temporary lock are CI artifacts.

The disposable research harness is separate from the web app's checked source
graph: candidate dependencies exist only in the temporary installation, and
neither application type resolution nor app exports can import them. No existing
type-check configuration is changed. Syntax/format/lint checks cover the harness;
Vite and actual browser execution cover its candidate imports.

## Comparisons

- Full EPUB APIs: EPUB.js public `Book`/custom requester/replacements-disabled
  integration with zip.js and an explicit XML DOM, and Storyteller's browser
  MemoryAdapter. Neither gets global Window/DOM shims or dependency patches.
- Utility baseline: zip.js, namespace-aware saxes, and direct HAST utilities.
  This small research adapter interprets enough OPF/NCX/navigation to expose the
  application-owned work; it is not a production EPUB parser.
- Archives: zip.js bounded output/pre-aborted and mid-read cancellation, fflate
  streaming extraction with early input stop, and JSZip's whole-result async baseline. This does not
  qualify JSZip StreamHelper or fflate asynchronous inflate.
- XML: saxes and xmldom namespace queries against fast-xml-parser's preserved
  QName/object representation. A QName object is not automatically a namespace
  query; this experiment does not implement a namespace resolver for that model.
- HTML: HAST and sanitize-html using a comparable small structural allowlist,
  with publisher CSS disabled. The browser independently reparses output and
  reports active elements, text, IDs and link targets.

Fixtures are authored for this experiment: reflowable EPUB 2 NCX, EPUB 3 nested
navigation, prefixed OPF names, a conflicting title namespace, Unicode, reversed
spine order, archive-local image/fragment paths, missing navigation, a 4 MiB
compressible entry, and active HTML. The mimetype entry is first and uncompressed.
These are targeted integration probes, not a representative ebook corpus or a
sanitizer security certification.

Each candidate is built separately with Clipper's installed Vite and the same
`jazzWorkerOptions()` ES/single-chunk policy. Results run in dedicated Workers in
Chromium, Firefox and WebKit. The runner reports included module/package names,
emitted raw/gzip bytes, cold single-run operation time, native Worker failures
and npm advisories. Cold times
include dynamic module initialization and are not statistical performance data.
No trustworthy per-Worker peak-memory comparison is claimed.

## Measured bundle cost

These are the corrected run's minified Worker entry bytes, including each research
adapter and its dependencies, excluding the approximately 797-byte page launcher.
The adapters use dynamic imports and the same ES/single-chunk Worker build policy;
these numbers do not promise the final application's tree-shaken size. Package
counts are unique names in emitted modules, not installed dependency counts.

| Adapter | Raw bytes | Gzip bytes | Included package names |
| --- | ---: | ---: | ---: |
| utilityBook | 486,437 | 167,620 | 29 |
| epubjsBook | 659,913 | 226,702 | 12 |
| storytellerBook | 279,623 | 91,741 | 15 |
| zipArchive | 224,389 | 92,435 | 1 |
| fflateArchive | 33,703 | 12,863 | 1 |
| jszipArchive | 97,954 | 29,217 | 1 |
| hast | 233,453 | 68,300 | 26 |
| sanitizeHtml | 156,065 | 56,260 | 15 |
| saxesXml | 28,467 | 8,049 | 2 |
| xmldomXml | 86,067 | 30,741 | 1 |
| fastXml | 79,844 | 25,730 | 8 |

The combined utility reference is 163.7 KiB gzip and includes 29 package names.
fflate is materially smaller than zip.js; sanitize-html is about 12 KiB gzip
smaller than HAST. Those advantages are real, rather than grounds for dismissing
the alternatives. Prefer zip.js here for supported indexed Blob reads and
AbortSignal/bounded sinks with less archive coordination code. Prefer HAST for
the final shared HTML/text/fragment tree despite the larger dependency graph.
Cold valid-book utility probes took 40–76 ms on the tiny fixtures; these single
runs include initialization and are not large-book performance measurements.

The temporary lock SHA-256 is
`46207b6a741970763143436d0c3bda60d464ef4eaa5c49492651bf4dc122fb58`.
The job's `epub-parser-comparison` artifact retains the full resolved lock,
licenses/integrities, module/package names, advisory report and all 60 candidate
observations for 14 days. Exact direct versions are printed in the job log.

## Results

The [first completed browser run](https://github.com/delightful-labs/delightful-labs/actions/runs/46802624699/job/143193446046)
at `ddb8db87` executed all eleven candidates in Chromium, Firefox and WebKit.
The [corrected run](https://github.com/delightful-labs/delightful-labs/actions/runs/46803333161/job/143197683599)
at `ac20eca1bc612ac6e51ce63f1900e1bf9dcdb042` also completed all candidates and
passed the rejecting reference checks in all three browsers. All nine valid
utility book probes returned the intended namespace/title, spine, navigation,
resource bytes and body text; malformed navigation rejected. The three hostile
HAST probes removed disallowed elements/URI protocols, and their stored UTF-16
text exactly matched the independent browser parse.
`ok` in the raw candidate output means the operation completed, not that its
output meets Clipper's requirements. Expected rejections remain visible.

| Probe | Observed in all three browsers | Decision consequence |
| --- | --- | --- |
| EPUB.js basic EPUB 2 NCX / EPUB 3 nav | Correct title, spine order and nested navigation using the supported custom requester and explicit XML DOM. | Correct the earlier blanket Worker exclusion; no Window shim is needed for this integration. |
| EPUB.js prefixed OPF | Rejects with `No Metadata Found`. | This supported EPUB syntax needs a parser fix upstream; do not normalize prefixes with ad hoc string replacement. |
| EPUB.js missing navigation | `book.ready` does not settle within the fixture's five-second deadline. | A parser Worker can be terminated, but the package does not supply a satisfactory rejection here. |
| Storyteller browser MemoryAdapter | Both EPUB 3 probes succeed; EPUB 2 explicitly rejected. Missing navigation rejects promptly. | Its documented upgrade requires a writable adapter; it does not cover the selected local EPUB 2/3 scope unchanged. |
| Utility EPUB adapter | Correct metadata namespace, spine, NCX/nav targets and nested resource bytes for all three valid book probes; missing navigation rejects. | Viable integration direction, with Clipper owning the EPUB interpretation and preparation contract. |
| zip.js | Lists all entries including Unicode paths; enforces the sink limit; pre-aborted and mid-read extraction reject. | Direct Blob/indexed-entry/AbortSignal boundary fits the planned importer. |
| fflate | Stops streaming input at the output limit, after consuming 256 compressed bytes and receiving 161,767 expanded bytes. | Serious smaller alternative. This synchronous streaming probe does not qualify indexed Blob reads or asynchronous inflate cancellation. |
| JSZip whole-result baseline | Allocates/returns the complete 4,194,304-byte result. | This API is less direct for bounded output; StreamHelper remains untested, not declared incapable. |
| saxes / xmldom | Correct namespace URI query returns only `Right 😀`. | Both work; saxes provides the smaller namespace-aware primitive when a full XML DOM is unnecessary. |
| fast-xml-parser | Preserves prefixed names, declarations and order in the configured object output. | Resolving namespace identity still needs an adapter; do not strip prefixes and mistake local-name equality for namespace equality. |

### Sanitization findings and required integration

Both sanitizers execute in all three Workers. sanitize-html removed the probe's
unsafe image URL under its configured scheme policy and returned a string.
HAST's first schema mistakenly used `src: []`; that means no effective protocol
restriction, and the output retained `javascript:bad()`. The corrected schema
uses an explicit `http`/`https` protocol allowlist. This is a configuration error,
not evidence of a library vulnerability. Archive-local resource admission must
still reject external resources before trusted native asset URLs are bound.

HAST prefixes `location` to `epub-location`, while the fragment href stays
`#location`. Neither initial configuration solves Clipper's fragment map:
HAST needs reference rewriting; sanitize-html needs ID clobber protection and
reference rewriting. Neither configuration is a complete EPUB security policy.

The initial utility adapter also fed the full XHTML document to a fragment
parser, retaining the head title as chapter text. The correction parses a full
document and selects its body before sanitization. Follow-up reference checks
require the intended body text, browser/text agreement and no disallowed URI
protocols. A zero active-element count alone did not catch the unsafe image URL.

Prefer HAST's accessible final tree for deriving HTML, text and fragment evidence
without reparsing a sanitized string. sanitize-html remains a valid smaller
sanitizer if an equally clear text/fragment contract is designed. This experiment
does not establish security superiority for either library.

### Advisories and limits

The temporary graph resolved 142 packages. npm audit flagged the nested xmldom
package at high severity and EPUB.js at moderate severity; no other
candidate package was flagged in that graph at this run. This is not a claim of
absence of vulnerabilities. The custom requester uses the separately installed
xmldom 0.9.12, so not every flagged serializer path is necessarily exercised;
the EPUB.js compatibility failures independently prevent selection.

This targeted corpus does not qualify malformed XML recovery, a broad real-book
corpus, ZIP encryption/duplicates/traversal, actual peak memory, native storage,
the production reader or paging. The expansion sink rejected after a 262,144-byte
chunk despite its 1,024-byte probe limit: budgets stop retained output, but do not
promise that the decompressor allocates no larger transient chunk. Production
limits and representative large-book behavior still require B1/B6 qualification.

The initial hosted attempt built all eleven candidates and collected registry
advisories, then exposed a CommonJS/ESM import error in the harness's Playwright
launcher. The launcher now resolves the CommonJS default explicitly; all three
launch APIs were checked locally without starting browsers. That attempt supplies
no browser compatibility results. The subsequent run also corrects EPUB 2 to omit
EPUB 3 navigation and adds mid-read cancellation and included-module evidence.

The initial audit flags EPUB.js 0.3.93's nested xmldom. Its automatic suggestion of
EPUB.js 0.4.2 is not a qualified upgrade: npm's
[version history](https://www.npmjs.com/package/epubjs?activeTab=versions) identifies
0.4.2 as an older publication and 0.3.93 as `latest`. The corrected run confirms
`latest: 0.3.93`, `beta: 0.3.58` and `alpha: 0.5.0-alpha.3` from npm. Do not patch/override the dependency
or adopt a misleading higher version solely to silence the audit.
