<script lang="ts">
	import { Text, ScreenReaderText } from 'delightful-ui'
	import type { TransactionListRow } from '../../domain/transaction-groups.js'
	import { formatMoney, formatSignedMoney } from '#lib/domain/money.js'
	import { getLocale } from '#lib/paraglide/runtime.js'
	import { m } from '#lib/paraglide/messages.js'
	import TransactionListItemButton from './TransactionListItemButton.svelte'
	import AppLink from '../navigation/AppLink.svelte'

	let {
		transaction,
		href,
		onclick,
		categoryName,
		tagNames = [],
		showKind = false
	}: {
		href: string
		onclick?: ((event: MouseEvent) => void) | undefined
		transaction: TransactionListRow
		categoryName: string | undefined
		tagNames?: readonly string[]
		showKind?: boolean
	} = $props()
	const amount = $derived(
		showKind
			? formatSignedMoney(
					BigInt(transaction.amountMinor) * (transaction.kind === 'expense' ? -1n : 1n),
					transaction.currency,
					getLocale()
				)
			: formatMoney(transaction.amountMinor, transaction.currency, getLocale())
	)
	const tags = $derived(new Intl.ListFormat(getLocale(), { style: 'short', type: 'unit' }))
</script>

<li class="list-item">
	<div class="header">
		{#if showKind}<Text size="sm" as="span"
				>{transaction.kind === 'income'
					? m['nouns.income']({ count: 1 })
					: m['nouns.expense']({ count: 1 })}</Text
			>{/if}
		<Text size="sm" as="span">
			{categoryName ??
				m['status.unavailable_subject']({ subject: m['nouns.category']({ count: 1 }) })}</Text
		>
		{#if tagNames.length}<Text size="sm" as="span">{tags.format(tagNames)}</Text>{/if}
		<Text size="sm" as="span" style={'margin-inline-start: auto'}>{amount}</Text>
		<AppLink
			{href}
			{onclick}
			component={TransactionListItemButton}
			aria-label={`${m['labels.subject_details']({ subject: m['nouns.transaction']({ count: 1 }) })}: ${categoryName ?? m['status.unavailable_subject']({ subject: m['nouns.category']({ count: 1 }) })}, ${transaction.description ? `${transaction.description}, ` : ''}${amount}`}
			><ScreenReaderText
				>${m['labels.subject_details']({
					subject: m['nouns.transaction']({ count: 1 })
				})}</ScreenReaderText
			></AppLink
		>
	</div>
	{#if transaction.description}<Text size="sm"><em>{transaction.description}</em></Text>{/if}
</li>

<style>
	.list-item {
		position: relative;
		isolation: isolate;
		display: grid;
		gap: var(--dui-spacing-xs);
		padding: var(--dui-spacing-xs);
	}
	.header {
		display: flex;
		gap: var(--dui-spacing-xs);
		align-items: center;
	}
</style>
