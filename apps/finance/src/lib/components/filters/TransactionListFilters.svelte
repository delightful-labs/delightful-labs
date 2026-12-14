<script lang="ts">
	import type { Snippet } from 'svelte'
	import { dateOnlyRange } from '#lib/domain/date-only.js'
	import type { TransactionListFilters } from '#lib/filters/transaction-list-filters.js'
	import DateRangeFilter from './DateRangeFilter.svelte'
	import { Heading, InputText, Select } from 'delightful-ui'
	import FilterPopovers from './FilterPopovers.svelte'
	let {
		copy,
		title,
		closeControl,
		headingLevel = 'h1',
		value,
		categories,
		currencies,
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
		>

		title?: string | undefined
		closeControl?: Snippet | undefined
		headingLevel?: 'h1' | 'h2'
		value: TransactionListFilters
		categories: ReadonlyMap<string, string>
		currencies: readonly string[]
		onchange: (change: Partial<TransactionListFilters>) => void
	} = $props()
</script>

<div class="filter-header">
	{#if title}<Heading level={headingLevel}>{title}</Heading>{/if}
	<FilterPopovers {copy} trailing={closeControl}>
		{#snippet search()}
			<InputText
				label={copy.searchTransactions}
				type="search"
				value={value.query}
				oninput={(event) => onchange({ query: event.currentTarget.value })}
			/>
		{/snippet}
		{#snippet filters()}
			<DateRangeFilter
				{copy}
				start={value.start}
				end={value.end}
				{onchange}
				onpreset={(days) => onchange(dateOnlyRange(days))}
			/>
			<Select
				label={copy.filterCategory}
				value={value.categoryId}
				onchange={(event) => onchange({ categoryId: event.currentTarget.value })}
			>
				<option value="">{copy.allCategories}</option>
				{#each [...categories] as [id, name] (id)}<option value={id}>{name}</option>{/each}
			</Select>
			{#if currencies.length > 1}
				<Select
					label={copy.filterCurrency}
					value={value.currency}
					onchange={(event) => onchange({ currency: event.currentTarget.value })}
				>
					<option value="">{copy.archiveFilterAll}</option>
					{#each currencies as code (code)}<option value={code}>{code}</option>{/each}
				</Select>
			{/if}
		{/snippet}
	</FilterPopovers>
</div>

<style>
	.filter-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--dui-spacing-xs);
		min-inline-size: 0;
	}
</style>
