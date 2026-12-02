# Parser comparison experiment

The user approved an isolated comparison and temporary package installation on
2026-12-01. This authorizes the research fixture and its execution, without adding
production dependencies. Candidate adapters live under
`tests/epub-parser-comparison/`; a branch-only research job in the existing
Clipper workflow runs them independently of the full app browser suite. Remove
that job after recording the evidence.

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
- Archives: zip.js bounded output/pre-aborted and mid-read cancellation, fflate streaming extraction
  with early input stop, and JSZip's whole-result async baseline. This does not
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
emitted raw/gzip bytes, cold
single-run operation time, native Worker failures and npm advisories. Cold times
include dynamic module initialization and are not statistical performance data.
No trustworthy per-Worker peak-memory comparison is claimed.

## Results

Pending hosted execution. Local npm DNS and listener access are unavailable;
that environment restriction is not evidence against any candidate. Retain
failures and assess supported alternatives before selecting production packages.

The initial hosted attempt built all eleven candidates and collected registry
advisories, then exposed a CommonJS/ESM import error in the harness's Playwright
launcher. The launcher now resolves the CommonJS default explicitly; all three
launch APIs were checked locally without starting browsers. That attempt supplies
no browser compatibility results. The subsequent run also corrects EPUB 2 to omit
EPUB 3 navigation and adds mid-read cancellation and included-module evidence.

The initial audit flags EPUB.js 0.3.93's nested xmldom. Its automatic suggestion of
EPUB.js 0.4.2 is not a qualified upgrade: npm's
[version history](https://www.npmjs.com/package/epubjs?activeTab=versions) identifies
0.4.2 as an older publication and 0.3.93 as `latest`. Record registry dist-tags in
the rerun and assess advisory reachability; do not patch/override the dependency
or adopt a misleading higher version solely to silence the audit.
