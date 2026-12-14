<script lang="ts">
	import type { Snippet } from 'svelte'
	import TransactionListFilters from '../filters/TransactionListFilters.svelte'
	import type { TransactionListFilters as Filters } from '../../filters/transaction-list-filters.js'
	import type { FinanceWorkerView } from '../../contracts/worker-application.js'
	let {
		copy,
		view,
		value,
		title,
		closeControl,
		onchange
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'allCategories'
			| 'archiveFilterAll'
			| 'custom'
			| 'endDate'
			| 'filterCategory'
			| 'filterCurrency'
			| 'filterDates'
			| 'filterTransactions'
			| 'lastMonth'
			| 'lastWeek'
			| 'searchTransactions'
			| 'startDate'
			| 'statusUnavailableCategory'
		>

		view: FinanceWorkerView
		value?: Filters | undefined
		title?: string | undefined
		closeControl?: Snippet | undefined
		onchange: (change: Partial<Filters>) => void
	} = $props()
	const categories = $derived(
		new Map(
			view.ledger?.filterCategories.map(([id, name]) => [
				id,
				name ?? copy.statusUnavailableCategory
			]) ?? []
		)
	)
</script>

{#if view.ledger}
	<TransactionListFilters
		{copy}
		{title}
		{closeControl}
		value={value ?? view.ledger.filters}
		{categories}
		currencies={view.ledger.currencies}
		{onchange}
	/>
{/if}
