<script lang="ts">
	import { StatusMessage } from 'delightful-ui'
	import TransactionListItem from '../transactions/TransactionListItem.svelte'
	import TransactionListView from '../transactions/TransactionListView.svelte'
	import WorkerLedgerFilters from './WorkerLedgerFilters.svelte'
	import type { TransactionListFilters as Filters } from '../../filters/transaction-list-filters.js'
	import type { FinanceWorkerView, WorkerCommandScope } from '../../contracts/worker-application.js'
	import { transactionPages } from '../../domain/transaction-kind.js'
	import { workspaceHref } from '../../domain/workspace-routes.js'
	import { transactionListQuery } from '../../domain/transaction-list-routes.js'
	import { withQueryParams } from '../../domain/query-params.js'
	let {
		copy,
		view,
		filters,
		showFilters = true,
		onOpen,
		onPage,
		onFilters
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'allCategories'
			| 'archiveFilterAll'
			| 'custom'
			| 'endDate'
			| 'errorsDateRangeInvalid'
			| 'filterCategory'
			| 'filterCurrency'
			| 'filterDates'
			| 'filterTransactions'
			| 'lastMonth'
			| 'lastWeek'
			| 'morePages'
			| 'nextPage'
			| 'previousPage'
			| 'searchTransactions'
			| 'startDate'
			| 'statusLoadingTransactions'
			| 'statusUnavailableCategory'
			| 'transactionsEmptyTitle'
			| 'transactionsNoAccountsSelected'
			| 'transactionsPaginationLabel'
		>

		view: FinanceWorkerView
		filters?: Filters | undefined
		showFilters?: boolean
		onOpen: (id: string, scope: WorkerCommandScope) => void
		onPage: (page: number, scope: WorkerCommandScope) => void
		onFilters: (filters: Partial<Filters>, scope: WorkerCommandScope) => void
	} = $props()
	const groups = $derived(
		view.ledger?.groups.map((group) => ({
			...group,
			totals: new Map(group.totals),
			totalLabels: new Map(group.totalLabels)
		})) ?? []
	)
	const tagNames = $derived(new Map(view.ledger?.tags ?? []))
	const scope = $derived({ sessionRevision: view.sessionRevision, selection: view.selection })
	function transactionHref(id: string) {
		return withQueryParams(
			workspaceHref(
				view.selection.workspaceId,
				`${transactionPages[view.transactionKind].path}/${encodeURIComponent(id)}`
			),
			view.ledger ? transactionListQuery(view.ledger.filters, view.ledger.requestedPage) : {}
		)
	}

	function open(event: MouseEvent, id: string) {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
			return
		event.preventDefault()
		onOpen(id, scope)
	}
	function pageHref(page: number) {
		return withQueryParams(
			workspaceHref(view.selection.workspaceId, transactionPages[view.transactionKind].path),
			view.ledger ? transactionListQuery(view.ledger.filters, page) : {}
		)
	}
</script>

{#if view.ledger}
	{#if showFilters}<WorkerLedgerFilters
			{copy}
			{view}
			value={filters}
			onchange={(filters) => onFilters(filters, scope)}
		/>{/if}
	{#if !view.ledger.rangeValid}
		<p role="status">{copy.errorsDateRangeInvalid}</p>
	{:else}
		<TransactionListView
			rowLabels={view.ledger?.rowLabels ?? {}}
			pages={view.ledger?.pages ?? []}
			{copy}
			{groups}
			tagNamesByTransaction={tagNames}
			noAccountsSelected={view.ledger.noAccountsSelected}
			page={view.ledger.page}
			pageCount={view.ledger.pageCount}
			{pageHref}
			{transactionHref}
			onPage={(page) => onPage(page, scope)}
		>
			{#snippet item(transaction)}
				{@const labels = view.ledger?.rowLabels[transaction.id]}
				{#if labels}
					<TransactionListItem
						{labels}
						{transaction}
						href={transactionHref(transaction.id)}
						tagNames={tagNames.get(transaction.id) ?? []}
						onclick={(event) => open(event, transaction.id)}
					/>
				{/if}
			{/snippet}
		</TransactionListView>
	{/if}
{:else if view.status === 'ready' && view.selection.workspaceId}
	<StatusMessage variant="loading" text={copy.statusLoadingTransactions} />
{/if}
