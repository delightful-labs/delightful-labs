# Implementation and verification sequence

Implementation has started; see [progress and checks](implementation.md).
The plan does not change the historical `.specify/feature.json` selector.

## 1. Review the design and map the complete affected contract

- [x] Review `spec.md` and `plan.md`, including browser-local scope, URL
      precedence, successful-activation semantics and typed-record persistence.
- [ ] Inventory every filter consumer, forms/order report, navigation factory,
      shutdown receipt, worker contract, native fixture and storage caller before
      moving ownership. Record the final affected file list with the first batch.
- [ ] Carry the FR-014 extension into its owning requirement in the implementation
      review; do not silently replace the profile default or explicit-link rules.
- [ ] Pin the exact installed XState APIs and qualification records again if
      dependencies changed after this plan. No internal restore or patched APIs.

## 2. Consolidate preference persistence using account order first

Keep the first implementation batch to the preferences contracts, common record
machine, native adapter and account-order integration. If wiring exceeds a small
review batch, split adapter/contracts from actor adoption while keeping one
production implementation per behavior at each completed stage.

- [ ] Define discriminated keys/codecs, load outcomes, scoped value reports,
      incarnations/revisions and drain receipts under `contracts/`.
- [x] Generalize `runtime/worker/account-order-store.ts` into the common adapter;
      retain the existing physical order key/value layout.
- [ ] Extract the read/write/coalescing/drain lifecycle from
      `machines/accounts/account-order-persistence.ts` into the common record
      machine under a Finance preferences directory.
- [ ] Adapt account order to that lifecycle while preserving the pure editor.
      Keep its current owning integration until the application preferences
      subtree is introduced in the next batch.
- [ ] Remove the superseded order-specific persistence wrapper, retain public
      consumer behavior, and present this implementation for review.

## 3. Give account preferences one application owner

- [ ] Add the fixed application-owned preferences subtree with independently
      ready filter/order records; move order editor lifetime into it.
- [ ] Replace worker-host order-only input with preferences storage and update
      production binding factories and disposable native fixtures together.
- [ ] Forward admitted filter/order commands to this owner; retain the existing
      pure toggle helper and order guards. Handle user intent during reads.
- [ ] Replace direct application-context filter mutation/reset logic with one
      scope-correlated selection report. Preserve pagination effects on user
      changes; preserve URL pagination on restoration.
- [ ] Use that report for ledger, overview, transfers, transaction defaults,
      samples, account checkboxes and every other current consumer.
- [ ] Remove order creation/commands/observation/close ownership from forms.
      Preserve navigation and financial-operation drains there.
- [ ] Add preference draining to application shutdown, identity changes and
      restoration paths. Withdraw old preferences immediately on replacement.
- [ ] Present the completed integration batch for review.

## 4. Restore the remembered workspace through existing navigation

- [ ] Load the identity-bound last-workspace hint through the same record owner.
- [ ] Extend navigation facts/reports with scoped preference readiness/candidate
      and successful activated-workspace reports; update every producer/consumer.
- [ ] Extend `workspace-navigation.ts` default resolution with the remembered
      candidate; preserve explicit scope, identity pages, legacy links,
      creation/restoration, empty catalogs and existing fallback branches.
- [ ] Persist only a successfully observed accessible workspace, never the raw
      SELECT intent. Ignore obsolete navigation completions.
- [ ] Keep route forwarding and native Window navigation thin. Do not create a
      startup redirect effect in the layout or a storage mirror in the client.
- [ ] Present the completed navigation batch for review.

## 5. Qualification after the implementation review required by the repository

The shared testing guide requires approval of the implementation before adding
or running its tests. This planning request does not waive that gate. Identify
coverage now; add/run it only after the applicable implementation is reviewed.
Use isolated installs/generated files and disposable authorities/profiles;
preserve user app/Jazz ports 5173/5174 and user browser data.

- [ ] Common record-owner coverage: missing/corrupt/version-mismatched records,
      read and write failures, newest intent during delayed reads, coalescing,
      old-command refusal, A → B → A late results, identity replacement,
      shutdown while reading/saving, queued final value and failed drain outcomes.
- [ ] Native IndexedDB coverage: completion versus request success,
      abort-after-request-success, blocked/error paths, connection release,
      same-key concurrency, independent preference keys, preserved existing order
      records, worker termination and cold reopen.
- [ ] Update `machines/accounts/account-order-persistence.test.ts` coverage at
      its new owner and retain `account-order.test.ts` editor behavior.
- [ ] Extend `machines/workspaces/workspace-navigation.test.ts` for remembered
      candidates, failed/missing reads, explicit/malformed/unavailable links,
      legacy details, empty/partial catalogs, fallback and stale activation.
- [ ] Update `machines/runtime/worker-application.test.ts`: replace reset-only
      expectations with withdrawal/restoration expectations; retain filtering
      before totals, unchanged balances/subscriptions, default-account behavior,
      paging, stale-command refusal and financial drain behavior.
- [ ] Extend `tests/worker-application/native.test.ts` and its real worker fixture
      for preference storage, navigation integration and shutdown; do not satisfy
      native behavior with an isolated helper test.
- [ ] Retain `tests/account-order.e2e.ts` and `tests/navigation.e2e.ts` behavior;
      use semantic locators for new assertions, not their inherited CSS patterns.
- [ ] Add full browser-process restart cases using the same disposable profile:
      subset/all/none; A/B workspace filters and ordering; unscoped reopen versus
      explicit URL; user/namespace isolation; two tabs retaining independent
      current state; persisted unrelated preference keys surviving concurrent use.
- [ ] Repeat cold reopen with app/auth/Jazz endpoints unreachable using the
      retained application shell/local identity; verify preferences and locally
      available financial results, a local edit through another restart, and
      reconciliation. Include silent transport and later permission rejection.
- [ ] Ensure test setup does not erase preferences on each restart and does not
      mistake a warm reload/new context for a complete browser-process restart.
- [ ] Verify after actual committed receipts; separately exercise termination
      before settlement without promising retention of uncommitted changes.
- [ ] Run touched-file formatting and affected type/build checks without
      unauthorized localization regeneration. Run scoped behavioral tests after
      review; record commands, environments, results and any unqualified cases.

## Completion criteria

Remembered workspace and filters work through existing navigation and filtering
policy; order behavior/data remain intact; there is one native adapter and one
persistence lifecycle, and every replaced production path has been removed.
No claim of completion until the approved behavioral/native/restart coverage
passes. No commit, merge, deployment or production data change is authorized by
this planning work.
