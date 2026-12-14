<script lang="ts">
	import TransactionListItem from './TransactionListItem.svelte'
	import type { TransactionRow } from '#lib/queries.js'
	let {
		transactions,
		rowLabels,
		tagNamesByTransaction,
		transactionHref
	}: {
		transactions: readonly TransactionRow[]
		rowLabels: import('#lib/contracts/worker-application.js').WorkerLedgerView['rowLabels']
		tagNamesByTransaction: ReadonlyMap<string, readonly string[]>
		transactionHref: (id: string) => string
	} = $props()
</script>

<ul class="transactions" aria-live="polite">
	{#each transactions as transaction (transaction.id)}
		{@const labels = rowLabels[transaction.id]}
		{#if labels}<TransactionListItem
				{labels}
				{transaction}
				href={transactionHref(transaction.id)}
				tagNames={tagNamesByTransaction.get(transaction.id) ?? []}
			/>{/if}{/each}
</ul>

<style>
	.transactions {
		list-style: none;
		padding: 0;
	}
</style>
