# Local Toshl importer

A one-time API importer for selected financial accounts. Python 3.10+ uses its standard
library; image preparation uses installed `cwebp`/`dwebp`. The offline Finance packager uses
the repository's existing Node/pnpm dependencies. No Finance credentials leave the app.

Finance receives accounts, referenced categories/tags, transactions and receipt files.
Toshl API JSON, capture archives, preparation reports, deleted history and unused original
media stay outside Finance. There are no source-preservation tables or extraction commands.

## Complete workflow

Run from the repository root. Every output must be new and outside Git.

1. Capture through the API, then explicitly select the accounts to import:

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

   JPEG uses WebP quality 85 with sharp YUV; PNG uses lossless exact WebP. Dimensions
   and supported ICC/EXIF/XMP remain intact. PDFs and images that would grow stay unchanged.
   Unsupported metadata/geometry or encoder errors stop preparation. Compare receipt text
   before importing; full originals stay in your separate capture archive.

3. Convert. In a terminal, the script asks Cash/Bank/Card for each selected account,
   showing its name and currency. There is no default. Cancellation creates no bundle.

   ```sh
   python3 -B tools/finance-migration/convert.py \
     --capture "$HOME/Downloads/finance-toshl-capture" \
     --prepared "$HOME/Downloads/finance-toshl-prepared" \
     --output "$HOME/Downloads/finance-toshl-bundle"
   ```

   For unattended use, supply `--account-kind cash` (or `bank` / `card`) for one account,
   or `--account-kinds-file` with a private mode-600 JSON object mapping exactly the selected
   source account IDs. These options skip prompts. Without terminal input or a mapping,
   the bundle is unresolved and cannot be packaged. Unsupported FX, transfers, splits,
   recurrence, reminders, pending states and nonzero openings stop before delivery.

4. With Node 24.22.2, pnpm 10.28.0 and existing workspace dependencies installed:

   ```sh
   pnpm --dir apps/finance migration pack \
     --input "$HOME/Downloads/finance-toshl-bundle" \
     --output "$HOME/Downloads/finance-toshl-import.dlfbackup" \
     --name "My imported finances"
   ```

   The local bundle contains source pointers/evidence for validation. The delivery file
   contains only normal Finance ledger records and their receipt attachments, not that
   bundle, its JSON responses or extra original media. Deleted entries stay excluded from
   the live ledger. Existing transaction source/external-ID fields retain the import marker
   and original entry ID; there is no importer database/provenance graph.

   The command verifies digests, pointers, mappings and capacity, independently reopens the
   sealed file, then publishes it atomically with owner-only permissions. It never overwrites
   existing output. Add `--password-stdin` for encryption and supply exact password bytes via
   stdin. Never put passwords in arguments; a trailing newline is part of the password.
   Without encryption the local file is plaintext and owner-only, like the capture.

5. Use Finance built from this change. Open **Workspaces → Restore Workspace**, select
   the delivery, enter its password if needed, press **Restore Workspace**, review the
   name and confirm **Create Workspace**. Wait for **Done**, then **Open Workspace**.
   Check balances, categories, tags and receipts. The app confirmation owns actual writes.

6. Export a normal Finance backup to verify the imported data/receipts. Keep the untouched
   Toshl capture separately if you want the original archive. Finance does not store it.

The standalone tool is removable after migration. Imported rows and receipts remain ordinary
Finance data. PDF receipts retain their exact bytes and native open/download; image editors
stay image-only. Prepared receipts are not re-encoded during import. A failed run uses a new
output; no new import-resume or cross-run deduplication protocol is added.

## Verification

```sh
python3 -B -m unittest discover -s tools/finance-migration -p 'test_*.py' -v
```

All 49 Python checks pass locally, including native WebP encoding/decoding. Finance's tests
consume actual Python-produced directories, require receipt-only delivery, and verify imports,
PDF bytes, source identity and ordinary backup after cold offline browser restarts. Standalone
encrypted packaging is checked with network APIs disabled. No real token or financial data
is used by tests. Source-preservation schema/extraction tests were removed with that feature.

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
