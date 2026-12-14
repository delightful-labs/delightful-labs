# Local Finance migration research

This standalone Python standard-library tool captures Toshl metadata for local
inspection. It has no Finance imports, third-party dependencies or ledger writes.
It is a research aid, not the finished importer. Python 3.10 or newer is required.

The migration has one source: Toshl's API. The intended workflow fetches metadata
and full receipt files through API references, saves them locally, then converts
and imports them into Finance. Local capture files are an intermediate artifact,
not an alternative import mode. CSV/ZIP export ingestion is out of scope.

## Review status

The initial implementation is ready for review. Only syntax and documentation
checks have been performed; behavior tests and a real capture have not run.
The workspace's review-before-test rule applies before functional qualification.
Proposed checks use synthetic HTTP responses and temporary files: preserve exact
decimal bytes and unknown fields across multiple pages; reject external/repeated
page links; stop cleanly on authorization/throttling failures; and ensure tokens
do not appear in output files. No real token or Toshl account is needed for these.

## Capture

Create a personal token in [Toshl's developer apps page](https://developer.toshl.com/apps/).
The documented [personal-token mechanism](https://developer.toshl.com/docs/basic/)
supports user-selected access rights. Select **read only**, with these scopes:

```text
user:r entries:r accounts:r categories:r tags:r images:r locations:r budgets:r
```

After review/qualification, run locally in a terminal:

```sh
python3 tools/finance-migration/capture.py \
  --from 1970-01-01 \
  --to 2100-12-31 \
  --output "$HOME/Downloads/finance-toshl-capture"
```

The token prompt is hidden. Do not put the token in chat, command arguments or
files. Toshl tokens do not expire automatically; revoke it in Toshl after use.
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

Only HTTPS GET requests to `api.toshl.com` are supported. Pagination stays on the
same resource; redirects are not followed. Each response is limited to 32 MiB.
Authentication, rate-limit, request or disk failures stop the run. There are no
automatic retries, persistent checkpoints or resume support. An incomplete
capture is marked accordingly; a fresh attempt uses a new directory.

`captured` means the requested pages were saved, not that all Toshl data has been
proven complete. The tool does not query review queues, reports, devices or
payments, expand projected transactions, or download receipt bytes. History for
deleted budgets and records outside the requested dates remains unqualified.
Unknown fields and exact numeric text are preserved in the raw responses.

## Next inspection

Inspect the local capture for transaction/attachment IDs, actual date coverage,
currency precision, account balances, transfers, splits and repeat templates.
The next implementation step is downloading full media through those API
references and retaining the explicit attachment IDs and entry relationships.
This metadata-only script does not yet perform those downloads. The previously
inspected ZIP remains a separate user-held backup and research reference; the
tool will not parse it or match receipts by exported filename.

Keep captures outside Git. They contain personal financial data and profile
metadata. The importing user retains them locally while the spec's permanent
Finance source-storage/access and larger-backup design are finalized.
