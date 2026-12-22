<script lang="ts">
	import type { Snippet } from 'svelte'
	import { m } from '#lib/paraglide/messages.js'
	import { dateOnlyRange } from '#lib/domain/date-only.js'
	import type { TransactionListFilters } from '#lib/filters/transaction-list-filters.js'
	import DateRangeFilter from './DateRangeFilter.svelte'
	import { Heading, InputText, Select } from 'delightful-ui'
	import FilterPopovers from './FilterPopovers.svelte'
	let {
		title,
		closeControl,
		headingLevel = 'h1',
		value,
		categories,
		tags = new Map(),
		currencies,
		onchange
	}: {
		title?: string | undefined
		closeControl?: Snippet | undefined
		headingLevel?: 'h1' | 'h2'
		value: TransactionListFilters
		categories: ReadonlyMap<string, string>
		tags?: ReadonlyMap<string, string>
		currencies: readonly string[]
		onchange: (change: Partial<TransactionListFilters>) => void
	} = $props()
</script>

<div class="filter-header">
	{#if title}<Heading level={headingLevel}>{title}</Heading>{/if}
	<FilterPopovers trailing={closeControl}>
		{#snippet search()}
			<InputText
				label={m['actions.search_subject']({ subject: m['nouns.transaction']({ count: 2 }) })}
				type="search"
				value={value.query}
				oninput={(event) => onchange({ query: event.currentTarget.value })}
			/>
		{/snippet}
		{#snippet filters()}
			<DateRangeFilter
				start={value.start}
				end={value.end}
				{onchange}
				onpreset={(days) => onchange(dateOnlyRange(days))}
			/>
			<Select
				label={m['actions.filter_subject']({ subject: m['nouns.category']({ count: 1 }) })}
				value={value.categoryId}
				onchange={(event) => onchange({ categoryId: event.currentTarget.value })}
			>
				<option value=""
					>{m['labels.all_subjects']({ subjects: m['nouns.category']({ count: 2 }) })}</option
				>
				{#each [...categories] as [id, name] (id)}<option value={id}>{name}</option>{/each}
			</Select>
			<Select
				label={m['actions.filter_subject']({ subject: m['nouns.tag']({ count: 1 }) })}
				value={value.tagId ?? ''}
				onchange={(event) => onchange({ tagId: event.currentTarget.value })}
			>
				<option value=""
					>{m['labels.all_subjects']({ subjects: m['nouns.tag']({ count: 2 }) })}</option
				>
				{#each [...tags] as [id, name] (id)}<option value={id}>{name}</option>{/each}
			</Select>
			{#if currencies.length > 1}
				<Select
					label={m['actions.filter_subject']({ subject: m['labels.currency']() })}
					value={value.currency}
					onchange={(event) => onchange({ currency: event.currentTarget.value })}
				>
					<option value="">{m['archive_filter.all']()}</option>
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
