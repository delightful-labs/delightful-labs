# Local Toshl importer

This standalone tool captures selected Toshl financial accounts, prepares receipt
copies and converts them into a neutral Finance bundle. Python 3.10 or newer is
required; Python uses only its standard library. Image preparation uses the
already-installed `cwebp` and `dwebp` programs. The Finance-owned offline command
uses the workspace's existing Node/pnpm dependencies to turn the bundle into a
checked import file. Finance's existing Restore screen performs the actual import
into a fresh workspace after confirmation. No Finance credentials leave the app.

Toshl code remains entirely in this directory. Finance's generic migration source,
backup/restore and original-source extraction continue working if it is removed.
No new application screen, alternate source mode or import-resume system is used.

## Complete workflow

1. Capture through the API command below, explicitly selecting accounts.
2. Prepare receipt copies, leaving the capture unchanged:

   ```sh
   python3 -B tools/finance-migration/prepare.py \
     --capture "$HOME/Downloads/finance-toshl-capture" \
     --output "$HOME/Downloads/finance-toshl-prepared"
   ```

3. Review original/prepared receipts and convert. In a terminal, the script asks
   for each selected account's Finance type (Cash, Bank or Card), showing its name
   and currency. There is no default; blank or invalid answers ask again. Cancelling
   stops before creating the bundle.

   ```sh
   python3 -B tools/finance-migration/convert.py \
     --capture "$HOME/Downloads/finance-toshl-capture" \
     --prepared "$HOME/Downloads/finance-toshl-prepared" \
     --output "$HOME/Downloads/finance-toshl-bundle"
   ```

   For unattended conversion, use `--account-kind cash` (or `bank` / `card`) for a
   single account. For multiple accounts, use `--account-kinds-file` with a private mode-600 JSON object mapping
   each captured account ID to its kind. It must contain exactly the selection.
   These explicit options skip the prompt. Without terminal input or either option,
   conversion leaves unresolved types in a review bundle that cannot be packaged
   for import.

4. From this repository with Node 24.22.2, pnpm 10.28.0 and the existing workspace
   dependencies installed, create the delivery file:

   ```sh
   pnpm --dir apps/finance migration pack \
     --input "$HOME/Downloads/finance-toshl-bundle" \
     --output "$HOME/Downloads/finance-toshl-import.dlfbackup" \
     --name "My imported finances"
   ```

   The command prints counts and a machine-readable outcome. It verifies every
   member's size/digest, source pointers/identities, mappings, the native Finance
   profile and backup capacity; it independently reopens the sealed file before
   publishing it. Existing outputs are never overwritten. The default local file
   is unencrypted and owner-only, like the capture. To encrypt it, add
   `--password-stdin` and supply the exact password through standard input; do not
   put a password in command arguments. A trailing newline is part of that password.

5. Use Finance built from this change; older versions reject these archives.
   Open **Workspaces → Restore Workspace**, select that file, supply
   its password if encrypted, press **Restore Workspace**, review the workspace
   name and confirm **Create Workspace**. Wait for **Done**, then **Open Workspace**.
   Check the selected accounts, balances, tags and receipts. The CLI does not
   write to Finance; this explicit app confirmation is the write boundary.
6. Export a new complete Finance backup. Recover original source files using the
   Finance-owned command below. Keep the private capture until review is complete.

Every output path must be new and outside Git. A failed run has no completed
delivery file; use a new output path. The qualified first release supports the
observed USD/TZS precision-two, zero-opening-balance ledger subset. Unsupported
FX, transfer, split, recurrence, reminder and pending-state mappings stop
conversion. They are not silently flattened or dropped.

## Original-source recovery

This command belongs to Finance and works without the Toshl tool or token. After
downloading a complete backup, make its local permissions private and run:

```sh
chmod 600 "$HOME/Downloads/finance-backup.dlfbackup"
pnpm --dir apps/finance migration extract \
  --input "$HOME/Downloads/finance-backup.dlfbackup" \
  --output "$HOME/Downloads/finance-original-sources"
```

Add `--password-stdin` for an encrypted backup. Each `import-0001/` directory
contains the unchanged neutral `bundle.json`, original `source/` responses/media
and preparation `evidence/`. Every body is checked before extraction; files and
directories are owner-only. This recovers preservation, not historical prepared
copies of ordinary attachments that were subsequently edited/deleted. Original
receipt bytes remain available in `source/media/` independently of those edits.

The migration has one source: Toshl's API. The intended workflow fetches metadata
and full receipt files through API references, saves them locally, then converts
and imports them into Finance. Local capture files are an intermediate artifact,
not an alternative import mode. CSV/ZIP export ingestion is out of scope.

## Verification

All 49 offline behavior tests pass locally, including the native WebP encoder
check. They use synthetic HTTP responses and private
temporary files, with every HTTPS connection mocked. They cover exact decimal
bytes and unknown fields, pagination/filter preservation, authentication and
throttling failures, credential isolation, JPEG/PNG/PDF bytes, attachment links
and order, budget history, deleted/unavailable media, truncation, size limits,
account selection, scoped requests and exclusion of unrelated receipt downloads.
Certificate failures also verify actionable setup guidance and incomplete capture
handling, without retrying or disabling verification.
CDN-origin checks verify that API-provided HTTPS hosts and query strings work
without receiving the API token, while unsafe URL forms fail before connecting.
Private env-file checks also cover permissions, validation, literal parsing and
CLI use without the hidden token prompt. No real token, receipt, network
connection or Finance write is used by the tests.
Conversion checks cover exact minor units without Decimal-context rounding,
selected catalog mapping, unchanged source bytes, smaller derivatives, PDFs,
attachment order, reconciliation failures, unsafe paths and preparation digests.
Finance also validates actual Python fixture output in its receiver contract tests.

```sh
python3 -B -m unittest discover -s tools/finance-migration -p 'test_*.py' -v
```

## Capture

Create a personal token in [Toshl's developer apps page](https://developer.toshl.com/apps/).
The documented [personal-token mechanism](https://developer.toshl.com/docs/basic/)
supports user-selected access rights. Select **read only**, with these scopes:

```text
user:r entries:r accounts:r categories:r tags:r images:r locations:r budgets:r
```

For the first real capture, run locally in a terminal from the repository root:

```sh
python3 tools/finance-migration/capture.py \
  --from 1970-01-01 \
  --to 2100-12-31 \
  --output "$HOME/Downloads/finance-toshl-capture"
```

The token prompt is hidden. Do not put the token in chat or command arguments.
For local unattended credential access without macOS Keychain prompts, add
`--env-file "$HOME/.config/delightful-finance/toshl.env"`. The optional file must
live outside the repository, belong to the current user and have owner-only
permissions (`chmod 600`). Keep its parent directory private (`chmod 700`). It
contains one `TOSHL_TOKEN=...` assignment, optionally quoted, with blank lines and
comments allowed. The tool parses it as text; it never sources or executes it.
This is plaintext credential storage: keep the file private and remove it after
the migration. The token is never copied into captures or bundles. Toshl tokens
do not expire automatically; revoke it in Toshl after use.
The tool then lists your non-deleted financial accounts with names, currencies
and status (including archived accounts). Enter the numbers you want, separated
by commas, for example `2,5`. There is no default selection of all accounts.
An empty or invalid selection stops before transaction/media fetching.

Selected account IDs are recorded in the manifest and sent as filters for
transactions, locations and budgets. Pagination retains that scope. The tool
rejects transaction responses outside it and downloads only attachments referenced
by selected-account entries in the chosen dates. Transfers to unselected accounts
are listed in `externalTransfers`; it does not fetch their companion entries or
add accounts to your selection. This is a selected-account capture, not a complete
capture of every account in Toshl.

Account discovery and shared category/tag/currency/image inventories still contain
account-wide metadata, kept privately in the raw capture. Only the chosen account
IDs may become live Finance accounts; the importer must respect that manifest.
The example date range includes stored future entries through 2100; it is an
explicit bound, not proof of all-time coverage. Change it if the source requires
different dates. Keep Toshl data unchanged during capture where possible; this
tool does not establish an atomic source snapshot.

The output directory must be new and outside this checkout. It is created with
owner-only directory/file permissions. It contains:

- Original JSON response bytes for the user, currency definitions, all returned
  accounts/categories/tags/images, stored entries in the selected date range,
  locations including unused ones, budgets and history of returned non-deleted
  budgets. Supported deleted-record flags are requested; repeat expansion is off.
- A manifest containing request paths, page counts, byte counts, digests and
  selected pagination/modification/rate headers. It contains no token.
- Full stored receipt files under `media/`, with API attachment IDs, original
  filenames, transaction references and order recorded in the manifest. Local
  filenames use hashes of attachment IDs, with extensions determined from bytes.
  Receipts are streamed unchanged; JPEG, PNG and PDF headers are recognized.
  No thumbnail is requested and no image or PDF is re-encoded.

Metadata uses authenticated HTTPS GET requests to `api.toshl.com`. Media uses
unauthenticated HTTPS GET requests to the file addresses returned by Toshl's API;
the API token is never forwarded to media hosts. Media addresses must use HTTPS
on the standard port, without URL credentials or fragments. Hostnames are not
hard-coded to the documentation's example, since Toshl can return CDN addresses.
Redirects still stop capture. Pagination stays on the same metadata resource.
Each metadata response and media file is limited to 32 MiB, and media totals are
limited to 2 GiB. Files stream in 256 KiB chunks, without buffering the collection.
Authentication, rate-limit, request or disk failures stop the run. There are no
automatic retries, persistent checkpoints or resume support. An incomplete
capture is marked accordingly; a fresh attempt uses a new directory.

`captured` means requested pages and available non-deleted media were saved, not that all Toshl data has been
proven complete. The tool does not query review queues, reports, devices or
payments or expand projected transactions. History for
deleted budgets and records outside the requested dates remains unqualified.
Unknown fields and exact numeric text are preserved in the raw responses.
The raw `/images` inventory can contain unrelated or unreferenced files. They are
not downloaded, since the inventory alone cannot assign them to chosen accounts.
The media manifest covers only attachments referenced by captured entries.
Deleted referenced attachment tombstones are retained without a download, and a
live entry pointing to one prevents a completed capture. Other unavailable states
remain explicit in the manifest. Failed partial download files are removed;
already completed downloads remain in the incomplete capture for inspection.
Signature detection is not a complete image/PDF decoder validity check.

The first selected-account live capture completed on 2026-12-14: 425 entries
(421 live, four deleted) and all 127 referenced attachments, totaling 34,349,402
bytes. Every saved metadata/media digest and attachment relation checked out.
Unauthenticated media GETs worked at the API-provided `attachments.toshl.com`
origin. Opening balance plus live amounts exactly matched Toshl's account balance.
These results qualify that selected dataset; other accounts and source features
still require inspection. See the [coverage worksheet](../../apps/finance/specs/018-toshl-import/coverage.md).

## Certificate setup

If capture fails with `CERTIFICATE_VERIFY_FAILED` or an issuer-certificate error,
fix the certificate trust setup of the Python running the script. Verification
stays enabled; the tool does not have an insecure mode.

On macOS, identify that Python before changing anything:

```sh
python3 -c "import sys, ssl; print(sys.executable); print(sys.version); print(ssl.get_default_verify_paths())"
```

For a python.org installation, open **Applications → Python 3.x →
Install Certificates.command**, using the folder matching the Python version
above. Run that command and wait for its completion. This is the documented
[Python macOS installation step](https://docs.python.org/3/using/mac.html).
The standalone tool still has no third-party dependency; the installer command
configures that Python installation's trusted roots.

If that folder does not exist, or Python came from another distributor, inspect
the executable and trust paths rather than running another version's installer
script. A managed network may also require an organization-provided trusted CA.
Do not bypass certificate verification. After repairing trust, rerun the capture
with a new output directory; no Toshl or Finance data needs to be reset.

## Offline review bundle

After capture and image preparation, run the converter without a token:

```sh
python3 -B tools/finance-migration/convert.py \
  --capture "$HOME/Downloads/finance-toshl-capture" \
  --prepared "$HOME/Downloads/finance-toshl-prepared" \
  --output "$HOME/Downloads/finance-toshl-bundle"
```

`prepare.py` supplies the version-one preparation manifest and files bound by
digest to the capture. JPEG copies use WebP quality 85 with sharp YUV at original
dimensions. PNG copies use lossless exact WebP, preserving alpha and invisible
RGB values. ICC/EXIF/XMP bytes and dimensions are compared, and derivatives are
decoded before acceptance. PDFs remain unchanged; images that would grow reuse
the original. Unsupported geometry/metadata or a failed encoder stops the run.
The tool does not certify receipt readability. Review the copies before import;
the full originals remain immutable and preserved regardless of optimization.
See the [encoder options](https://developers.google.com/speed/webp/docs/cwebp)
and [container specification](https://developers.google.com/speed/webp/docs/riff_container).

The output must be new, outside Git and separate from both inputs. It contains
`bundle.json`, unchanged response/media files under `source/`, smaller prepared
images under `receipts/`, and preparation evidence. Unchanged PDFs and images reuse
their source member. All files are owner-only. The manifest is written last,
after each copied file's digest verifies. A failed directory is not resumed.

For a single selected account, `--account-kind cash`, `bank` or `card` records an
explicit mapping. Without explicit mapping options, interactive conversion asks
for each selected account's type; non-interactive review leaves it unresolved. Do not
guess a type from Toshl's `custom` label. Conversion checks live count and exact
opening-plus-ledger balance against the account checkpoint; unsupported financial
features or missing relationships stop conversion. Exact amounts cross the
boundary as integer text, without rounding or floating-point arithmetic.

Toshl's tag category is a default; Finance's category-scoped tags constrain
assignment. When actual use differs, conversion creates a category-specific tag
with the original name and source ID/pointer. It retains the original default
category and source object privately and reports `tagCategoryNormalizations`.
No transaction changes its category or loses a tag association. Separate source
IDs are never merged by label.

The [bundle contract](../../apps/finance/specs/018-toshl-import/bundle.md) describes
the neutral boundary and Finance-owned packaging. This directory is a review
artifact; the pack command creates the complete delivery file. Only the app's
Restore confirmation authorizes destination writes. Imported transactions retain
the generic `migration` source when edited; they are never labelled manual or
SimpleFIN.

## Further source inspection

Inspect the local capture for transaction/attachment IDs, actual date coverage,
currency precision, account balances, transfers, splits and repeat templates.
Verify downloaded media counts, bytes, digests and transaction relationships.
The initial selected-account capture qualifies live media host behavior and
authorization for its referenced files. The previously inspected ZIP remains a
separate user-held backup and research reference; the tool will not parse it or
match receipts by exported filename.

Keep captures outside Git. They contain personal financial data and profile
metadata. Native private preservation requires the importing identity and current
membership; workspace admins and account grants do not disclose it. A different
owner cannot export a misleading backup that omits inaccessible source data.
