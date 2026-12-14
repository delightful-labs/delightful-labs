<script lang="ts">
	import type { Snippet } from 'svelte'
	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import { EXPENSES_PATH } from '#lib/domain/transaction-kind.js'
	import ExpensePieChart from './ExpensePieChart.svelte'
	import { Heading, Text, InputText, Select, StatusMessage } from 'delightful-ui'
	import FilterPopovers from '../filters/FilterPopovers.svelte'
	import DateRangeFilter from '../filters/DateRangeFilter.svelte'
	import CategoryLegend from './CategoryLegend.svelte'
	import TransactionListView from '../transactions/TransactionListView.svelte'
	import type { WorkerOverviewView } from '#lib/contracts/worker-application.js'
	import type { TransactionListFilters } from '#lib/filters/transaction-list-filters.js'
	import { dateOnlyRange } from '#lib/domain/date-only.js'
	let {
		copy,
		navigation = emptyNavigation,
		data,
		filters: value,
		onfilterschange,
		onPage,
		pageHref
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'allCategories'
			| 'currency'
			| 'custom'
			| 'endDate'
			| 'errorsDateRangeInvalid'
			| 'expensesByCategory'
			| 'expensesInPeriod'
			| 'filterCategory'
			| 'filterDates'
			| 'filterTransactions'
			| 'lastMonth'
			| 'lastWeek'
			| 'morePages'
			| 'navigationOverview'
			| 'nextPage'
			| 'noExpensesInPeriod'
			| 'overviewExpensesChart'
			| 'previousPage'
			| 'searchTransactions'
			| 'startDate'
			| 'statusLoadingTransactions'
			| 'statusUnavailableCategory'
			| 'transactionsEmptyTitle'
			| 'transactionsNoAccountsSelected'
			| 'transactionsPaginationLabel'
		>

		navigation?: Snippet
		data: WorkerOverviewView | null
		filters: TransactionListFilters
		onfilterschange: (change: Partial<TransactionListFilters>) => void
		onPage: (page: number) => void
		pageHref: (page: number) => string
	} = $props()
	const validRange = $derived(data?.rangeValid ?? true)
	const currencies = $derived(data?.currencies ?? [])
	const currency = $derived(data?.currency ?? value.currency)
	const categoryIds = $derived(data?.categoryIds ?? [])
	const categoryNames = $derived(new Map(data?.categories ?? []))
	const tagNamesByTransaction = $derived(new Map(data?.tags ?? []))
	const groups = $derived(
		data?.groups.map((group) => ({
			...group,
			totals: new Map(group.totals),
			totalLabels: new Map(group.totalLabels)
		})) ?? []
	)
	function categoryColor(categoryId: string) {
		const hue = (130 + categoryIds.indexOf(categoryId) * 137.507764) % 360
		return `oklch(72% 0.17 ${hue})`
	}
	const slices = $derived(
		data?.slices.map((slice) => ({
			...slice,
			label: slice.name ?? copy.statusUnavailableCategory,
			color: categoryColor(slice.key)
		})) ?? []
	)
	const activeCategory = $derived(data?.activeCategory ?? null)
	const total = $derived(data?.total ?? 0n)
	function preset(days: number) {
		onfilterschange({ ...dateOnlyRange(days), categoryId: '' })
	}
	function select(key: string) {
		onfilterschange({ categoryId: activeCategory === key ? '' : key })
	}
	const id = $props.id()
</script>

{#snippet emptyNavigation()}{/snippet}

<PageLayout {navigation}>
	{#snippet pageHeading()}
		<div class="overview-header">
			<Heading level="h1">{copy.navigationOverview}</Heading>
			<FilterPopovers {copy}>
				{#snippet search()}
					<InputText
						label={copy.searchTransactions}
						type="search"
						value={value.query}
						oninput={(event) => onfilterschange({ query: event.currentTarget.value })}
					/>
				{/snippet}
				{#snippet filters()}
					<DateRangeFilter
						{copy}
						start={value.start}
						end={value.end}
						onchange={(change) => onfilterschange({ ...change, categoryId: '' })}
						onpreset={preset}
					/>

					{#if currencies.length > 1}<label
							>{copy.currency}
							<select
								value={value.currency}
								onchange={(event) =>
									onfilterschange({ currency: event.currentTarget.value, categoryId: '' })}
								>{#each currencies as code (code)}<option value={code}>{code}</option
									>{/each}</select
							></label
						>{/if}
					<Select
						label={copy.filterCategory}
						value={value.categoryId}
						onchange={(event) => onfilterschange({ categoryId: event.currentTarget.value })}
					>
						<option value="">{copy.allCategories}</option>
						{#each [...categoryNames] as [key, name] (key)}<option value={key}>{name}</option
							>{/each}
					</Select>
				{/snippet}
			</FilterPopovers>
		</div>
	{/snippet}

	<section class="expense-overview" aria-labelledby={`${id}-title`}>
		<Heading level="h2" id={`${id}-title`}>{copy.expensesByCategory}</Heading>
		{#if !data}<StatusMessage variant="loading" text={copy.statusLoadingTransactions} />
		{:else if !validRange}<p role="status">{copy.errorsDateRangeInvalid}</p>
		{:else if !data.hasExpenses}<Text>{copy.noExpensesInPeriod}</Text>
		{:else}
			<div class="results">
				<div>
					<Text>{data?.totalLabel}</Text>
					{#if total > 0n}
						<div class="chart" aria-label={copy.overviewExpensesChart}>
							{#key JSON.stringify(categoryIds)}
								<ExpensePieChart
									data={categoryIds.map((key) => ({
										key,
										// Number is only a chart geometry input; displayed money stays exact bigint.
										value: Number(slices.find((slice) => slice.key === key)?.value ?? 0n),
										color: categoryColor(key)
									}))}
									onselect={select}
								/>
							{/key}
						</div>
					{/if}
					<CategoryLegend
						items={slices}
						selectedKey={activeCategory}
						{currency}
						allLabel={copy.allCategories}
						onselect={select}
						onclear={() => onfilterschange({ categoryId: '' })}
					/>
				</div>
				<section aria-labelledby={`${id}-transactions`}>
					<Heading level="h3" id={`${id}-transactions`}
						>{activeCategory
							? slices.find((slice) => slice.key === activeCategory)?.label
							: copy.expensesInPeriod}</Heading
					>
					<TransactionListView
						rowLabels={data?.rowLabels ?? {}}
						pages={data?.pages ?? []}
						{copy}
						{groups}
						page={data.page}
						pageCount={data.pageCount}
						{onPage}
						{pageHref}
						noAccountsSelected={false}
						{tagNamesByTransaction}
						transactionHref={(transactionId) =>
							`${EXPENSES_PATH}/${encodeURIComponent(transactionId)}`}
					/>
				</section>
			</div>
		{/if}
	</section>
</PageLayout>

<style>
	section {
		min-inline-size: 0;
	}
	.expense-overview {
		container: expense-overview / inline-size;
	}
	.overview-header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--dui-spacing-md);
		justify-content: space-between;
	}
	.results {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--dui-spacing-lg, 2rem);
		align-items: start;
	}
	.chart {
		block-size: 20rem;
	}
	@container expense-overview (min-width: 48rem) {
		.results {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		}
	}
</style>
