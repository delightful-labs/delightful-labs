<script lang="ts" generics="Row extends TransactionListRow = TransactionRow">
	import type { Snippet } from 'svelte'
	import type { TransactionRow } from '#lib/queries.js'
	import { Details, Heading, Pagination, Text } from 'delightful-ui'
	import Icon from '../navigation/AppIcon.svelte'
	import ChevronDown from 'tdesign-icons-svg/src/chevron-down.svg?component'
	import ChevronRight from 'tdesign-icons-svg/src/chevron-right.svg?component'
	import PaginationLink from '../navigation/PaginationLink.svelte'
	import SplitRow from '../shared/SplitRow.svelte'
	import { formatSignedMoney } from '#lib/domain/money.js'
	import { getLocale } from '#lib/paraglide/runtime.js'
	import type { TransactionDay, TransactionListRow } from '#lib/domain/transaction-groups.js'
	import TransactionListItem from './TransactionListItem.svelte'

	let {
		pages,
		rowLabels,
		copy,
		groups,
		tagNamesByTransaction,
		noAccountsSelected,
		page,
		pageCount,
		onPage,
		pageHref,
		transactionHref,
		item,
		showTotals = true
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'morePages'
			| 'nextPage'
			| 'previousPage'
			| 'transactionsEmptyTitle'
			| 'transactionsNoAccountsSelected'
			| 'transactionsPaginationLabel'
		>

		pages: readonly { number: number; label: string }[]
		rowLabels: import('#lib/contracts/worker-application.js').WorkerLedgerView['rowLabels']
		groups: readonly (TransactionDay<Row> & { totalLabels: ReadonlyMap<string, string> })[]
		tagNamesByTransaction: ReadonlyMap<string, readonly string[]>
		noAccountsSelected: boolean
		page: number
		pageCount: number
		onPage?: ((page: number) => void) | undefined
		pageHref: (page: number) => string
		transactionHref: (id: string) => string
		item?: Snippet<[Row]>
		showTotals?: boolean
	} = $props()
	function selectPage(event: MouseEvent, number: number) {
		if (
			!onPage ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		)
			return
		event.preventDefault()
		onPage(number)
	}
	const listId = $props.id()
	const dateFormatter = $derived(
		new Intl.DateTimeFormat(getLocale(), {
			weekday: 'short',
			year: 'numeric',
			month: 'short',
			day: 'numeric',
			timeZone: 'UTC'
		})
	)
</script>

{#if noAccountsSelected}
	<Text size="sm">{copy.transactionsNoAccountsSelected}</Text>
{:else if groups.length === 0}
	<Text size="sm">{copy.transactionsEmptyTitle}</Text>
{:else}
	<div class="transaction-list">
		{#each groups as group (group.bookedOn)}
			<section aria-labelledby={`${listId}-${group.bookedOn}`}>
				<Details open caretPosition="right">
					{#snippet caret(expanded)}
						<span class="caret"><Icon icon={expanded ? ChevronDown : ChevronRight} /></span>
					{/snippet}
					{#snippet summary()}
						<SplitRow>
							<Heading level="h2" size="md" id={`${listId}-${group.bookedOn}`}>
								<time datetime={group.bookedOn}
									>{dateFormatter.format(new Date(`${group.bookedOn}T00:00:00Z`))}</time
								>
							</Heading>
							{#snippet trailing()}
								<div class="totals">
									{#each showTotals ? [...group.totals] : [] as [currency, amount] (currency)}
										<Text size="sm" as="span" aria-label={group.totalLabels.get(currency)}>
											{formatSignedMoney(amount, currency, getLocale())}
										</Text>
									{/each}
								</div>
							{/snippet}
						</SplitRow>
					{/snippet}
					<ul class="entries">
						{#each group.transactions as transaction (transaction.id)}
							{@const labels = rowLabels[transaction.id]}
							{#if item}
								{@render item(transaction)}
							{:else if labels}
								<TransactionListItem
									{labels}
									href={transactionHref(transaction.id)}
									{transaction}
									tagNames={tagNamesByTransaction.get(transaction.id) ?? []}
								/>
							{/if}
						{/each}
					</ul>
				</Details>
			</section>
		{/each}
		{#if pageCount > 1}
			<Pagination label={copy.transactionsPaginationLabel}>
				<PaginationLink
					label={copy.previousPage}
					href={pageHref(page - 1)}
					onclick={(event) => selectPage(event, page - 1)}
					disabled={page === 1}>‹</PaginationLink
				>
				{#each pages as pageItem, index (pageItem.number)}
					{@const number = pageItem.number}
					{#if index > 0 && number - (pages[index - 1]?.number ?? number) > 1}
						<PaginationLink label={copy.morePages} ellipsis>…</PaginationLink>
					{/if}
					<PaginationLink
						label={pageItem.label}
						href={pageHref(number)}
						onclick={(event) => selectPage(event, number)}
						current={page === number}>{number}</PaginationLink
					>
				{/each}
				<PaginationLink
					label={copy.nextPage}
					href={pageHref(page + 1)}
					onclick={(event) => selectPage(event, page + 1)}
					disabled={page === pageCount}>›</PaginationLink
				>
			</Pagination>
		{/if}
	</div>
{/if}

<style>
	.transaction-list {
		display: grid;
		gap: var(--dui-spacing-md);
		min-inline-size: 0;
	}

	section {
		--dui-details-content-padding: 0;
		--dui-details-summary-padding: var(--dui-spacing-xs);
		--dui-details-caret-gap: var(--dui-spacing-md);
		--dui-details-summary-font-size: var(--dui-font-size-sm);
		--dui-heading-color: currentColor;
		--dui-text-color: currentColor;
		display: grid;
		gap: var(--dui-spacing-xs);
		min-inline-size: 0;
	}

	.caret {
		display: inline-grid;
		min-inline-size: 24px;
		place-items: center;
	}

	.entries {
		display: grid;
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.totals {
		display: flex;
		gap: var(--dui-spacing-xs);
		flex-wrap: wrap;
	}
</style>
