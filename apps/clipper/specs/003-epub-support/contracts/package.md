# EPUB package boundary

`packages/epub` (`delightful-epub`) is the private, qualified EPUB engine package.
It delegates publication interpretation to EPUB.js and keeps archive admission and
versioned preparation behind its supported exports. Clipper owns the application,
native storage and reader integration. Public publication remains a separate decision.
The earlier design and B1 evidence below are retained as historical qualification;
current application results are in [the Worker contract](worker.md).

## Current supported profile

| Area | Initial implementation |
| --- | --- |
| Input | Local, unencrypted reflowable EPUB 2/3 archives that EPUB.js can interpret within the selected bounds. EPUB 2 NCX and EPUB 3 navigation are exercised. |
| Prepared content | Fixed `structural-1` semantic HTML and UTF-16 block/newline text with chapter hashes and stable fragment mapping. Publisher CSS/fonts, SVG/MathML, forms and executable content are omitted. |
| Images | Admitted PNG/JPEG/GIF/WebP bytes, retained as private native assets and leased as Blob URLs in the reader. No automatic remote-resource fetches. |
| Reader | Scrolling, contents, chapter/fragment links, shared typography, chapter-qualified resume and whole-book linear progress. Image-only title pages remain navigable and have the book metadata heading. |
| Private annotations | Document-owned highlights, book notes and attached notes; chapter/preparation/hash qualification, native range/text editing and offline synchronization. Absent book annotation sources remain `""`. |
| Archive and duplicates | Original bytes retained. Exact-byte imports open the same library item, preserving user state; a matching trashed item is restored first. |
| Bounds | Current defaults are in [the resource budget table](../plan.md#resource-budgets) and `packages/epub/src/contracts.ts`: 30-second parser budget and 45-second host supervision, plus byte/entry/text limits. |
| Outside this profile | Fixed-layout/DRM, audio/video/media overlays, publisher-layout fidelity, EPUB URL/extension intake, public book annotation sharing, cross-chapter selections and paging. |
| Known engine refusals | The retained missing-navigation and prefixed-OPF fixtures fail with `parserFailed`. This profile is not a claim that every valid EPUB 2/3 publication is accepted. |

Representative qualification includes the three pinned public books in the B1
matrix below. Each passes package preparation in Chromium/Firefox/WebKit and native
storage/reader checks. Application browser coverage additionally exercises Alice's
positions/highlights/notes and the two IDPF books through native keyboard file
selection, decoded title-page images, mobile contents, large typography, focus
return, note editing and reload. See [B6 application evidence](worker.md#b6-compatibility-and-failure-qualification--2026-12-03).

The current scope is the first usable EPUB flow. Broader corpus, language/layout
fidelity, peak browser-memory measurements and assistive-technology audits can
extend this evidence later; they are not implied by these fixtures.

## Responsibilities

| Package owns | Clipper owns |
| --- | --- |
| EPUB 2/3 container, package, metadata, manifest, spine, NCX and navigation interpretation | File picker, account/library admission, exact-file matching and Trash restoration |
| Archive paths, namespace identity, local link/resource resolution and declared format restrictions | Native Document/EPUB/Chapter/Asset records, permissions, staging and settlement |
| Bounded archive reads, actual expanded-byte accounting and parsing resource cleanup | Import operation chart, parser Worker supervision, account changes and persistence interruption |
| Chapter body extraction, sanitization, normalized text, fragment maps and admitted resource descriptors under an explicit preparation profile | Selection of Clipper's preparation profile, persistence of its identity/version and rendering preferences |
| Classified format/limit/cancellation errors and bounded processing facts | Localization, user feedback, app operation IDs and generation correlation |
| A generic content/text/path contract usable by another consumer | Reader DOM, object URLs, selection leases, progress, highlights, notes and later paging |

The package has no dependency on Clipper, Svelte, Jazz or DLF. It does not construct
a Worker or depend on Window DOM APIs. Clipper invokes it inside its owned parser
Worker; browser consumers can choose their own host. A Node-compatible engine is
desirable, but Node support must be qualified before being advertised. Do not add
filesystem or server adapters solely to anticipate another consumer.

## Initial public surface

### B1 preparation operation model

The user's `ok.work on that` instruction authorizes the thin EPUB.js implementation
and focused proof described in the recommendation. Production supporting dependency
approval was subsequently granted by the user's `yes`: EPUB.js 0.3.93, zip.js
2.25.1, xmldom 0.9.12 and the three qualified HAST pins. Package implementation
begins with typed contracts; XState/Zod reuse the existing workspace versions.

One finite preparation chart owns an admitted File, limits, an opaque native driver,
selected chapter/resource paths and accumulated prepared results. Its stages are
archive acquisition/inspection → EPUB.js opening → publication validation → ordered
chapter read/preparation → admitted resource reads → native release → terminal output.
Choice nodes select the next bounded item; they do not start effects. Promises own
one selected native read/load/preparation/release. No helper owns a second import
workflow or database lifetime. The driver retains native handles in closures, not
frozen actor context. Input validation precedes acquisition.

Cancel, processing deadline and selected-I/O errors withdraw further work, abort
active archive reads and enter release. Success is reported only after native
readers/streams are released. A failed release is a failure outcome. Forced parser
Worker termination is a host fault/cancellation boundary for ephemeral parsing,
not a storage settlement receipt. The driver binds EPUB.js's non-abortable opening
observation to the operation signal while its archive requests use native abort.
Host operation/generation correlation remains outside the package.

### Implementation checkpoint

`packages/epub` is a private ESM package with declaration exports. Its public
`epubPreparationMachine` accepts a Blob and optional bounded limits and returns
one typed prepared/failed outcome after release. The implementation uses approved
EPUB.js 0.3.93, zip.js 2.25.1, xmldom 0.9.12 and HAST dependencies. Clipper's
one-operation parser Worker is the first consumer. No EPUB.js renderer, native
storage or account identity is included in the package.

B4 adds `delightful-epub/prepared`, a small prepared-profile inspection export.
`preparedChapterResourcePaths(html)` uses the already-approved HTML parser and
canonical path/size schemas to return unique referenced image paths. It does not
load the EPUB engine, open archives or create URLs. Clipper reads only those
resources for the admitted chapter; its DOM lease owns live resource URLs.
The B4 packed-consumer fixture executes this subpath from the installed tarball;
native reader tests and the production application Worker also exercise it with
real prepared books. See [B4 reader qualification](worker.md#b4-qualification--2026-12-02).

`structural-1` is the initial fixed preparation profile: semantic body markup,
no publisher CSS/fonts, SVG/MathML, forms or executable content; PNG/JPEG/GIF/WebP
resources are emitted as admitted byte payloads, with no live source URLs in HTML.
Generated `data-epub-*` attributes identify chapter/resource targets. Source data
attributes are removed before generated ones are admitted. Fragment IDs receive
an `epub-` prefix. Chapter text follows the current Clipper reader's UTF-16 block
newline projection; every chapter carries its SHA-256 text hash. No normalization
upgrade may silently replace stored prepared content under existing annotations.

The foundation's local format/lint/type/build, packed export consumer, shared
library build and workspace-link checks passed before the runtime was added.
Runtime qualification passed on commit `5c500871`:
[EPUB package and Worker](https://github.com/delightful-labs/delightful-labs/actions/runs/46889164540/job/143488408719).
This includes the frozen repository install, independent package verification,
shared-library builds, workspace links, Clipper framework preparation, strict
Worker/host types, an independently installed packed consumer and all 36 browser
scenarios. `pnpm --dir apps/clipper test:epub-package` exposes the same focused checks.
The permanent workflow uses existing affected-project selection for Clipper and
retains its JSON report as `epub-package-browser`; it has no branch-only bypass.

The packed consumer compiles against emitted declarations and loads the actual
tarball's ESM entry, independently of workspace source aliases. Its temporary
install uses pinned approved dependencies with registry access; the repository
install is frozen. Local runtime compilation/browser execution remains unavailable
because this sandbox cannot resolve npm or bind listeners. Hosted results are the
runtime evidence; the failed early fixture setup attempts are not product failures.

### B1 browser evidence — 2026-12-02

Each of Chromium, Firefox and WebKit passed all twelve scenarios through Clipper's
actual parser Worker and the built package export:

- Authored EPUB 2 and EPUB 3: metadata, spine order, NCX/navigation targets,
  non-ASCII fragments, generated internal links and admitted raster bytes.
- Hostile chapter markup: no executable elements, event attributes, live image
  URLs, styles or unsafe link protocols in the prepared DOM.
- Missing navigation, prefixed OPF and invalid archive: finite classified failure,
  with no engine patch or replacement parser. Missing-nav and prefixed-OPF inputs
  currently report `parserFailed`; compatibility remains intentionally limited.
- Archive byte limit, actual expanded-byte limit and cancellation: expected
  `limitExceeded`/`canceled` terminal results after the release path.
- The three actual books below: complete ordered chapter preparation and admitted
  resources, matching fragment IDs and exact agreement with Clipper's real
  `readableText` DOM projection in every chapter. No external-origin requests
  occurred; zip.js's same-origin Blob workers are local native resources.

| Public sample | Original bytes | Chapters | Prepared raster resources | Original archive SHA-256 |
| --- | ---: | ---: | ---: | --- |
| [EPUB.js Alice](https://github.com/futurepress/epub.js/blob/eee359d0790002115a1156a9833c54f4bcd44c1d/test/fixtures/alice.epub) | 536540 | 13 | 27 | `deeca92b3705f7a23dad92f2d59d37369450a4336d7931aa5a28d5641f5f4f3c` |
| [IDPF Moby-Dick, 20230704 release](https://github.com/IDPF/epub3-samples/releases/tag/20230704) | 1628868 | 144 | 2 | `81bc079841a38e91a02a7776d04786a2fc311cfd300064e9fc533ce7c54cf7b4` |
| [IDPF Children's Literature, 20230704 release](https://github.com/IDPF/epub3-samples/releases/tag/20230704) | 161291 | 3 | 1 | `191d14d07bcaefde647e494256f73d789f265c8edc46c404320641b23c86b76a` |

This qualifies a focused parser/preparation slice, not a broad corpus, maximum
budget capacity, image display quality, browser memory profile or complete
application support. The fixture does not establish native persistence, cold
offline reopening, duplicate/Trash handling, reader navigation, saved positions,
highlights or notes. Those remain B2–B6. A production import owner still needs to
supervise this ephemeral parser with operation/account scope and a hard Worker
fault/deadline boundary; the package itself cannot acknowledge native settlement.

EPUB.js's sparse releases and nested legacy xmldom advisories remain recorded in
[the dependency comparison](../parser-comparison.md). This implementation supplies
current xmldom through the supported requester and does not invoke EPUB.js's
renderer/default archive path. That is not a general advisory clearance or proof
that every bundled dependency is unreachable; release security disposition remains
open. No dependency fork, override or source/declaration patch was introduced.

Root `epub:check`, `epub:build` and `epub:verify` expose independent package checks;
Clipper's normal verification also checks the package. B1a/B1b and the B1c parser entry are qualified. Production parser supervision,
native storage/import ownership and reader/annotation integration remain B2–B5.

### Retained initial API design notes

Keep one explicit ESM export surface with public types/declarations. The following
are capabilities to settle in B1a, not promised method names or executable API:

- Open/inspect a local File/Blob under explicit limits and AbortSignal, returning
  metadata, ordered spine entries, navigation and a read-only archive lifetime.
- Prepare an admitted chapter using an explicit, versioned profile. Return its
  normalized archive path, sanitized body HTML, UTF-16 text, source/rendered
  fragment mapping, internal navigation targets and admitted resource references.
- Read an admitted resource under byte/type limits, without fetching network URLs.
- Close the archive lifetime and observe release; cancellation and failure also
  release package-owned readers/streams. Do not imply cleanup of Clipper's writes.

Keep library inputs/results independent of native record IDs, account scope,
database handles and UI messages. Expose bounded DTOs and classified error codes;
compose canonical Zod contracts and infer types when implementing the boundary.
Keep third-party parser internals private. Do not expose HAST trees, zip.js readers
or a pass-through wrapper for every dependency option as the public package API.

The preparation profile describes admitted markup/resources and normalization
rules. Clipper selects its initial structural subset. The package enforces its
baseline safety invariants regardless of profile, including no executable book
content, no automatic remote fetches, and rejection of unsafe archive paths.
Do not introduce arbitrary transform plugins or a general reader framework.

Prepared output carries the format/preparation version and profile identity.
Changes that affect emitted HTML, text traversal or fragment maps require an
explicit version change. Clipper persists that evidence with the chapter's text
hash and maps its stable archive path to its own Chapter relationship. Content
identity and annotation coordinates cannot silently change on a package upgrade.

## Integration and qualification

Engine dependencies belong to this package and have explicit production approval.
EPUB.js is selected for the first-release vertical slice; its
release/advisory limitations remain explicit. A focused real-book slice precedes
any investment in replacement parsing or broader compatibility infrastructure.
Clipper depends on the supported workspace package export;
it does not import the engine's underlying utilities directly for EPUB handling. UI/DLF retain their
existing responsibilities. Format-specific compatibility fixes and regression
fixtures belong with the EPUB engine; native import/storage/annotation scenarios
remain in Clipper.

Qualify the built/packed package from a consumer fixture and a real browser Worker,
using the actual package exports. Do not rely only on source aliases. Cover EPUB
2/3, namespaces, resource/path admission, sanitizer protocols, fragment mappings,
text consistency, bounded expansion, cancellation and resource release. Preserve
the existing research evidence; move reusable authored fixtures when the package
exists rather than creating competing active fixture copies.

The existing `packages/*` workspace glob admits this location. B1a must add the
package's own build/type/lint/test commands, inventory and CI/deployment routing,
with Clipper as its first dependent consumer. New package paths currently fall
back to all-project CI selection; define the intended package/Clipper dependency
edge instead of leaving conservative fallback as the long-term configuration.
Verify its independent build without Clipper, then verify the packed consumer
and Clipper integration. No public release or second consumer is required for v1.

The package owns supported EPUB behavior; it need not recreate every EPUB.js or
Readium feature. Keep pagination, rendering widgets, DRM, ebook editing and export
outside this initial engine. Reassess supported full parsers as their observed
gaps close; replacing an internal implementation still requires the same public
contract/corpus qualification, not a new generic provider/plugin system.
