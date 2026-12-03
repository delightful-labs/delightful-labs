# EPUB support

**Status**: First complete milestone implemented; release review open | **Started**: 2026-12-01

## User decisions

- First release includes local file import, reading, highlights and notes.
- Start with the existing Clipper reader; support paging later.
- Support reflowable EPUB 2 and EPUB 3 in the first release.
- Reimporting the exact same file opens the existing book and preserves its reading
  position, highlights and notes.
- Retain the original EPUB alongside prepared reader content.
- Reimporting an exact match in Trash restores and opens that Document, retaining
  its notes and reading position.
- Independently importing the same file on disconnected devices converges after
  sync to one library item with annotations from both devices. Saved reading
  position follows existing native sync behavior.
- Keep feature requirements, planning, research and tasks in Clipper spec files.
- Use an empty string directly for absent local-book annotation sources; do not
  convert it to null in app projections.

This feature expands the original product spec's deferred EPUB scope. Existing
article behavior and shared engineering guidance continue to apply. Unselected
format limits and presentation details below remain proposals.

## User stories and acceptance

### Import a book into my library

Choose a local EPUB and save it in the current library, including when offline.
Import does not require signup, a web source URL or uploading to a conversion
server. The book appears alongside saved articles with its title and author when
available. Ordinary organization, Trash and restore work for books.

Acceptance: import a multi-chapter book, open it, restart the browser with network
endpoints unreachable and read its saved chapters and supported resources.
Invalid/unsupported files leave no falsely successful library item. Interrupted
imports have an explicit recoverable outcome.

Acceptance: import the same file again, including under a different filename.
Open the existing Document without rewriting its content or resetting user state.
Duplicate matching is scoped to the current library and original archive bytes.
A changed archive is not automatically the same book because its title, ISBN or
package identifier matches. A match in Trash is restored through the existing
restore operation before opening. Concurrently imported offline copies require
the convergence requirements below.

### Read and resume a book

Read chapters in the existing Clipper reader with its preferences. Navigate using
contents and internal chapter links. Save a matching progress value and resume
location. Remote position changes must not move an active reader.

Acceptance: change typography, navigate backward, close the browser and reopen at
the saved passage. An explicit chapter-link target takes precedence over resume.
Downloaded content remains available offline; absent content is distinguished
from a malformed book or an empty library.

### Highlight and take notes

Create highlights, notes attached to highlights, and notes about the book. Reuse
existing editing, overlap and recovery behavior. Local books need no public URL
to permit private annotations. Identical text in another chapter must not attract
an anchor intended for the original chapter.

Acceptance: highlight a repeated passage, add a note, change font size, navigate
away, restart and synchronize to another device. The annotation returns to the
correct chapter. Unresolved anchors retain their notes and original evidence.

### Keep positions usable when paging arrives

The initial presentation scrolls. Later paging must reuse the book, saved reading
position, highlights and notes. Stored page numbers, viewport dimensions or pixel
coordinates must not be the durable identity of a reading location.

## Functional requirements

- **FR-001**: Import local EPUBs under the current account/library permissions.
- **FR-002**: Preserve metadata, ordered reading content, contents targets and
  references to supported embedded resources.
- **FR-003**: Render through the existing reader for the initial release.
- **FR-004**: Persist progress and a chapter-aware resume anchor together using
  native Jazz conflict resolution, including backward movement.
- **FR-005**: Keep highlights and notes Document-owned; qualify text anchors by
  chapter and normalization/content version.
- **FR-006**: Support private annotations without public source provenance.
- **FR-007**: Support local durability, cold offline restart and same-account sync;
  local completion and remote acceptance remain distinct observations.
- **FR-008**: Keep archive inspection, parsing, normalization and persistence in
  owned Workers; use existing reader DOM/selection bridges on the main thread.
- **FR-009**: Bound archive expansion and parsing; sanitize supported content and
  prevent book scripts and automatic remote resource loads.
- **FR-010**: Handle cancellation, access/account replacement, quota failure,
  unknown settlement and shutdown without duplicate imports or stale results.
- **FR-011**: Preserve existing article capture, reading, annotation and link behavior.
- **FR-012**: Keep durable locators independent of scrolling and pagination.
- **FR-013**: Support reflowable EPUB 2 and EPUB 3 package/navigation formats.
- **FR-014**: Recognize an exact-file repeat import in the current library and
  return the existing Document, retaining reading state and all annotations.
- **FR-015**: Retain original archive bytes separately from prepared reader content.
- **FR-016**: Restore and open an exact-file match in Trash through ordinary restore
  semantics; acknowledge restoration only after local durability.
- **FR-017**: Concurrent offline imports of identical bytes converge to one logical
  library item while retaining both devices' highlights and notes. Do not merge
  separate annotations solely because they contain the same quote or text.
- **FR-018**: Reimport/bootstrap writes cannot reset an already-saved reading
  position or overwrite user edits. Import completion is not a new reading event.

Acceptance for FR-017/018: disconnect two replicas, import identical archives and
create a distinct highlight/note on each. Save different reading positions. Sync
in both arrival orders and repeat after a browser restart. One item remains, both
annotation sets are accessible, and position reconciliation uses the existing
native field policy without a late import writing an initial zero over an edit.

## Proposed compatibility and exclusions

Reflowable EPUB 2 and 3 are selected scope. The implementation provides contents
and previous/next chapter controls with Clipper typography and retains the original
file for reprocessing. The versioned structural preparation profile preserves
readable text and supported raster resources; it strips publisher styling/scripts
and omits SVG/MathML. The package contract records the exact supported profile
and known refusals.

URL/extension EPUB intake, fixed layout, DRM, book scripts, audio/video, media
overlays, embedded fonts and public annotation sharing are outside the initial
supported profile. Paging and cross-chapter selection remain later work. Library
search integration remains follow-up work and does not delay the first complete
import/read/highlight/note milestone.

## Success criteria

The first milestone imports one supported local book, resumes it after a complete
offline browser restart and restores a highlight with an editable note. Release
qualification adds a representative EPUB corpus, second-device synchronization,
accessibility and native failure/cancellation campaigns. Current byte/time bounds, the prepared-content profile and measured qualification
are retained in [the package contract](contracts/package.md). Broader corpus,
resource/accessibility and release review remain open.

## Open decisions

The implemented reader selects one prepared chapter at a time; cross-chapter
selection and paging remain later scope. The approved dependency is the thin
EPUB.js package integration qualified in [the package contract](contracts/package.md).
Current annotation and cold-offline evidence is recorded in
[the Worker contract](contracts/worker.md#b5-annotation-qualification--2026-12-03).
Complete the broader compatibility/accessibility and release review before claiming
coverage beyond that evidence.
