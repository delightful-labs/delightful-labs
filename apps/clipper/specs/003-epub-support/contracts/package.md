# EPUB package boundary

Design contract for a new `packages/epub` workspace package, provisionally named
`delightful-epub`. The user's 2026-12-02 direction is to isolate the reusable EPUB
engine rather than embed a replacement for third-party EPUB parsing in Clipper.
Start private to this monorepo; publication is a separate decision. The implementation and dependency authorization for B1 are recorded below.

For the first release, recommend a thin EPUB.js integration in this package.
Delegate EPUB interpretation to the engine through its supported API, using the
already-demonstrated custom requester. Centralize preparation and archive/resource
admission here without recreating OPF, spine or navigation parsers. The package's
responsibility for the returned contract does not imply ownership of a replacement
engine. Keep the initial surface to Clipper's actual integration needs.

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
The approved runtime lock delta passed a hosted frozen reinstall. Runtime
qualification now checks built declarations, an independent packed consumer and
Clipper's actual parser Worker in Chromium, Firefox and WebKit. Its real-book
sources, hashes and observations belong in the feature evidence below once run;
no complete import/read/highlight/note flow is established by the parser fixture.

Root `epub:check`, `epub:build` and `epub:verify` expose independent package checks;
Clipper's normal verification also checks the package. B1 qualification must finish
before marking its batches complete. Native storage/import ownership and the
reader/annotation integration remain B2–B5.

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
