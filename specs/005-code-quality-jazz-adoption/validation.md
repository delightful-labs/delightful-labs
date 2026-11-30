# R17 validation details

The subsequent [native resume qualification](native-resume.md#contracts-and-qualification)
passed all current suites with 1,023 unit tests and all 71 web cases. The selected
native-model replacements are complete, with no current test exclusion.

The subsequent [native tag qualification](native-tags.md#qualification) passed
all current suites, including all 71 web cases and the extended two-restart
production tag scenario. No historical annotation exclusion applies.

## Subsequent qualification — 2026-11-25

The [native organization batch](native-organization.md) removes the duplicate
filtered pending-extraction query and shares the complete captured-document
observation. On its final source, all four unchanged annotation browser cases
pass, including the remove/re-add case below. The current batch therefore has
71 qualified unique web cases. The following unchanged-main reproduction is
retained as historical evidence; it is no longer a current test exclusion.

## Overnight follow-up — 2026-11-26

The combined R18/shared-UI campaign observed the same intermittent second-note
failure again. This matches the unchanged-main reproduction below. A fresh
traced case and all four annotation cases passed, then all four passed again in
the final uninstrumented per-spec campaign. Temporary sanitized diagnostics were
removed and no annotation workflow, schema, permission or assertion was changed.
This is retained as a known intermittent baseline limitation, not a newly fixed
bug or a reason to weaken coverage. The [combined review](overnight-review.md)
records final campaign totals and the separate scoped improvements.

## Pre-existing annotation failure

The unchanged web test `annotations.spec.ts`, “saves a Unicode highlight and note
across reload, then removes without offering restore,” fails after removing an
attached note and adding another. The second “note synced” assertion at line 89
times out; the page reports “Reading changes could not be saved.”

This happens both with the R17 change and on unchanged `main` at
`455b1ca4dec38b6413d191e8596117538ce958b4`. The baseline used a separate detached
worktree, its own frozen/offline install, an isolated native browser profile and
a new disposable authority. Node 24.22.2 and pnpm 10.28.0 were used for both.

Baseline command, from that worktree's `apps/clipper`:

```sh
pnpm exec playwright test apps/web/tests/annotations.spec.ts \
  -g 'saves a Unicode highlight' --max-failures=1 --global-timeout=60000
```

Both runs reach the same source line and missing-text assertion. No annotation
model, note workflow, editor, schema, permission or assertion is changed in R17.
The original all-web command stopped at this spec; subsequent cases in its
restarted test worker could not seed their new authority and were interrupted.
All remaining cases subsequently passed against a fresh per-suite backend:
three annotation cases plus 45 cases across discovery, excerpts, filter popovers,
images, note drafts, organization, reader, startup and workspace startup. Together
with the 22 account cases, that is 70 passing web end-to-end cases and the one
baseline failure. This includes partial replicas, an unanswered authority,
subsequent permission rejection and concurrent workspace initialization.

This is a separate note remove/re-add issue, not a reason to reintroduce the
superseded account-storage protocol or weaken assertions. It remains open for
annotation-specific investigation. Raw temporary logs for this session:
`/private/tmp/clipper-account-store-e2e.log` and
`/private/tmp/clipper-account-store-main-annotation.log`. Remaining-suite output
is in `/private/tmp/clipper-account-store-remaining-e2e.log`. The temporary baseline
worktree was removed after preserving the result.
