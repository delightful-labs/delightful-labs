<script lang="ts">
	import { Text, ScreenReaderText } from 'delightful-ui'
	import type { TransactionListRow } from '../../domain/transaction-groups.js'
	import { formatMoney } from '#lib/domain/money.js'
	import { getLocale } from '#lib/paraglide/runtime.js'
	import TransactionListItemButton from './TransactionListItemButton.svelte'
	import AppLink from '../navigation/AppLink.svelte'

	let {
		labels,
		transaction,
		href,
		onclick,
		tagNames = []
	}: {
		labels: import('#lib/contracts/worker-application.js').WorkerLedgerView['rowLabels'][string]

		href: string
		onclick?: ((event: MouseEvent) => void) | undefined
		transaction: TransactionListRow
		tagNames?: readonly string[]
	} = $props()
	const tags = $derived(new Intl.ListFormat(getLocale(), { style: 'short', type: 'unit' }))
</script>

<li class="list-item">
	<div class="header">
		<Text size="sm" as="span">
			{labels.category}</Text
		>
		{#if tagNames.length}<Text size="sm" as="span">{tags.format(tagNames)}</Text>{/if}
		<Text size="sm" as="span" style={'margin-inline-start: auto'}
			>{formatMoney(transaction.amountMinor, transaction.currency, getLocale())}</Text
		>
		<AppLink
			{href}
			{onclick}
			component={TransactionListItemButton}
			aria-label={labels.accessibleName}
			><ScreenReaderText>{labels.details}</ScreenReaderText></AppLink
		>
	</div>
	{#if transaction.description}<Text size="sm"><em>{transaction.description}</em></Text>{/if}
</li>

<style>
	.list-item {
		position: relative;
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
