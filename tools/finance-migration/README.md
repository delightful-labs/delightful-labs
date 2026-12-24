# Standalone Toshl importer

Import selected Toshl financial accounts into a new Finance workspace using its regular
backup format. Python 3.10+ uses only its standard library; receipt preparation uses the
installed `cwebp`/`dwebp` tools. The importer has no Finance, Jazz, Node or pnpm dependencies.
Removing this directory leaves the imported data usable in Finance.

## Workflow

Run these scripts from the repository root, or copy this directory to another computer.
Use new output paths outside Git.

1. Capture through the API and explicitly select financial accounts:

   ```sh
   python3 -B tools/finance-migration/capture.py \
     --from 1970-01-01 --to 2100-12-31 \
     --env-file "$HOME/.config/delightful-finance/toshl.env" \
     --output "$HOME/Downloads/finance-toshl-capture"
   ```

2. Prepare receipts without changing the capture:

   ```sh
   python3 -B tools/finance-migration/prepare.py \
     --capture "$HOME/Downloads/finance-toshl-capture" \
     --output "$HOME/Downloads/finance-toshl-prepared"
   ```

   Source receipt files may be up to 128 MiB for preparation. Delivered receipts must fit
   Finance’s 50 MiB per-attachment limit. Conversion stops with the filename, actual bytes
   and allowed bytes for an oversized receipt; it never silently drops one. Import files
   are limited to 512 MiB, with separate checks reserving capacity for restore and a later backup.

   JPEG uses WebP quality 85 with sharp YUV; PNG uses lossless exact WebP. Dimensions
   and supported ICC/EXIF/XMP remain intact. PDFs and images that would grow stay unchanged.
   Compare receipt text before importing. Full originals remain in the separate capture.

3. Create the regular Finance backup directly:

   ```sh
   python3 -B tools/finance-migration/convert.py \
     --capture "$HOME/Downloads/finance-toshl-capture" \
     --prepared "$HOME/Downloads/finance-toshl-prepared" \
     --output "$HOME/Downloads/finance-toshl-import.dlf" \
     --name "My imported finances"
   ```

   The output filename must end in `.dlf`; other extensions and missing extensions are
   rejected before reading inputs or asking for account types.
   In a terminal, the script asks Cash/Bank/Card for each selected account, with no default.
   For unattended use, supply `--account-kind cash` (or `bank` / `card`) for one account,
   or `--account-kinds-file` with an owner-only JSON object mapping exactly the selected
   source account IDs. Noninteractive conversion without a complete mapping stops.

   Conversion verifies captured/prepared file hashes, exact amounts, relationships, counts,
   balance checkpoints and backup capacity before writing. Unsupported FX, transfers,
   splits, recurrence, reminders, pending states and nonzero openings stop conversion.
   Output is a plaintext DLF v1 envelope using the regular Finance profile v2, with
   owner-only permissions and atomic publication. Existing files are never overwritten.
   There is no intermediate bundle or separate Finance pack command.

4. Use Finance with PDF/size support and compatible backup validation. Open
   **Workspaces → Restore Workspace**, select the file, press **Restore Workspace**,
   review the name and confirm **Create Workspace**. Wait for **Done**, then open it.
   Check balances, categories, tags and receipts. Finance's normal backup controls can
   subsequently create an encrypted backup.

Finance receives only accounts, referenced categories/tags, transactions and their chosen
receipt files. Transactions use the existing `manual` source and retain Toshl entry IDs as
`toshl:<id>` in the existing external-ID field. PDF bytes stay exact; image editors remain
image-only. Finance has no explicit attachment-order field, so this importer adds none.
All transaction/receipt associations are retained; the external capture retains Toshl's
original ordering and other source metadata.

Toshl API JSON, manifests, preparation reports, deleted history and unused original media
stay outside Finance. There are no new schema tables, source types, schema migrations,
importer-specific permissions, restore machinery or source extraction commands. Each run
creates a new backup for a new workspace; there is no resumability or cross-run deduplication.

The exported workspace includes an active system category for both expense and income,
including when selected Toshl history never references one or both kinds. Existing mapped
system categories retain their identities and labels; only missing kinds receive Finance's
Uncategorized default. This is required for ordinary account creation after Restore.

## Verification

```sh
python3 -B -m unittest discover -s tools/finance-migration -p 'test_*.py' -v
```

Tests use synthetic data and local network substitutes. Native WebP preparation is checked
when the installed encoders are available. Finance integration tests consume the actual
Python-created backup through its ordinary validator and Restore UI, then verify PDF bytes,
cold offline edits and a later regular backup. The importer never needs Finance credentials.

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
Each metadata response is limited to 32 MiB and each media file to 128 MiB, and media totals are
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
