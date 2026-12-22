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
	import { m } from '../../paraglide/messages.js'
	let {
		view,
		filters,
		showFilters = true,
		showRangeError = true,
		combined = false,
		onOpen,
		onPage,
		onFilters
	}: {
		view: FinanceWorkerView
		filters?: Filters | undefined
		showFilters?: boolean
		showRangeError?: boolean
		combined?: boolean
		onOpen: (id: string, scope: WorkerCommandScope) => void
		onPage: (page: number, scope: WorkerCommandScope) => void
		onFilters: (filters: Partial<Filters>, scope: WorkerCommandScope) => void
	} = $props()
	const groups = $derived(
		view.ledger?.groups.map((group) => ({ ...group, totals: new Map(group.totals) })) ?? []
	)
	const categoryNames = $derived(new Map(view.ledger?.categories ?? []))
	const tagNames = $derived(new Map(view.ledger?.tags ?? []))
	const scope = $derived({ sessionRevision: view.sessionRevision, selection: view.selection })
	function transactionHref(id: string) {
		const kind = combined
			? (view.ledger?.groups.flatMap((group) => group.transactions).find((row) => row.id === id)
					?.kind ?? view.transactionKind)
			: view.transactionKind
		return withQueryParams(
			workspaceHref(
				view.selection.workspaceId,
				`${transactionPages[kind].path}/${encodeURIComponent(id)}`
			),
			view.ledger ? transactionListQuery(view.ledger.filters, view.ledger.requestedPage) : {}
		)
	}

	function open(event: MouseEvent, id: string) {
		if (
			combined ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		)
			return
		event.preventDefault()
		onOpen(id, scope)
	}
	function pageHref(page: number) {
		return withQueryParams(
			workspaceHref(
				view.selection.workspaceId,
				combined ? '/' : transactionPages[view.transactionKind].path
			),
			view.ledger ? transactionListQuery(view.ledger.filters, page) : {}
		)
	}
</script>

{#if view.ledger}
	{#if showFilters}<WorkerLedgerFilters
			{view}
			value={filters}
			onchange={(filters) => onFilters(filters, scope)}
		/>{/if}
	{#if !view.ledger.rangeValid}
		{#if showRangeError}<p role="status">{m['errors.date_range_invalid']()}</p>{/if}
	{:else}
		<TransactionListView
			{groups}
			{categoryNames}
			tagNamesByTransaction={tagNames}
			noAccountsSelected={view.ledger.noAccountsSelected}
			page={view.ledger.page}
			pageCount={view.ledger.pageCount}
			{pageHref}
			{transactionHref}
			onPage={(page) => onPage(page, scope)}
		>
			{#snippet item(transaction)}
				<TransactionListItem
					{transaction}
					showKind={combined}
					href={transactionHref(transaction.id)}
					categoryName={categoryNames.get(transaction.categoryId)}
					tagNames={tagNames.get(transaction.id) ?? []}
					onclick={(event) => open(event, transaction.id)}
				/>
			{/snippet}
		</TransactionListView>
	{/if}
{:else if view.status === 'ready' && view.selection.workspaceId}
	<StatusMessage
		variant="loading"
		text={m['status.loading_subject']({ subject: m['nouns.transaction']({ count: 2 }) })}
	/>
{/if}
