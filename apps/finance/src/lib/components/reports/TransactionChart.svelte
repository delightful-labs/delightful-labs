<script lang="ts">
	import { Heading, Text, Select, StatusMessage } from 'delightful-ui'
	import ExpensePieChart from './ExpensePieChart.svelte'
	import CategoryLegend from './CategoryLegend.svelte'
	import type { WorkerOverviewView } from '#lib/contracts/worker-application.js'
	import { transactionPages, type TransactionKind } from '#lib/domain/transaction-kind.js'
	import type { TransactionListFilters } from '#lib/filters/transaction-list-filters.js'
	import { formatSignedMoney } from '#lib/domain/money.js'
	import { getLocale } from '#lib/paraglide/runtime.js'
	import { m } from '#lib/paraglide/messages.js'

	let {
		data,
		kind,
		onfilterschange
	}: {
		data: WorkerOverviewView | null
		kind: TransactionKind
		onfilterschange: (change: Partial<TransactionListFilters>) => void
	} = $props()
	const id = $props.id()
	const config = $derived(transactionPages[kind])
	const heading = $derived(
		m['labels.subjects_by_subject']({
			subjects: m[config.noun]({ count: config.count }),
			subject: m['nouns.category']({ count: 1 })
		})
	)
	const categoryIds = $derived(data?.categoryIds ?? [])
	function color(key: string) {
		return `oklch(72% 0.17 ${(130 + categoryIds.indexOf(key) * 137.507764) % 360})`
	}
	const slices = $derived(
		data?.slices.map((slice) => ({
			...slice,
			label:
				slice.name ??
				m['status.unavailable_subject']({ subject: m['nouns.category']({ count: 1 }) }),
			color: color(slice.key)
		})) ?? []
	)
	function select(categoryId: string) {
		onfilterschange({ categoryId: data?.activeCategory === categoryId ? '' : categoryId })
	}
</script>

<section aria-labelledby={`${id}-title`}>
	<Heading level="h2" id={`${id}-title`}>{heading}</Heading>
	{#if !data}
		<StatusMessage
			variant="loading"
			text={m['status.loading_subject']({ subject: m['nouns.transaction']({ count: 2 }) })}
		/>
	{:else if !data.rangeValid}
		<p role="status">{m['errors.date_range_invalid']()}</p>
	{:else if slices.length === 0}
		<Text>{m['labels.no_subjects_in_period']({ subjects: m[config.noun]({ count: 0 }) })}</Text>
	{:else}
		{#if data.currencies.length > 1}
			<Select
				label={m['labels.currency']()}
				value={data.currency}
				onchange={(event) => onfilterschange({ currency: event.currentTarget.value })}
			>
				{#each data.currencies as currency (currency)}<option value={currency}>{currency}</option
					>{/each}
			</Select>
		{/if}
		<Text
			>{m['labels.total_subject_amount']({
				subject: m[config.noun]({ count: config.count }),
				amount: formatSignedMoney(data.total, data.currency, getLocale())
			})}</Text
		>
		{#if data.total > 0n}
			<div class="chart" role="img" aria-labelledby={`${id}-title`}>
				{#key JSON.stringify(categoryIds)}
					<ExpensePieChart
						data={categoryIds.map((key) => ({
							key,
							value: Number(slices.find((slice) => slice.key === key)?.value ?? 0n),
							color: color(key)
						}))}
						onselect={select}
					/>
				{/key}
			</div>
		{/if}
		<CategoryLegend
			items={slices}
			selectedKey={data.activeCategory}
			currency={data.currency}
			allLabel={m['labels.all_subjects']({ subjects: m['nouns.category']({ count: 2 }) })}
			onselect={select}
			onclear={() => onfilterschange({ categoryId: '' })}
		/>
	{/if}
</section>

<style>
	section {
		min-inline-size: 0;
	}
	.chart {
		block-size: 20rem;
	}
</style>
