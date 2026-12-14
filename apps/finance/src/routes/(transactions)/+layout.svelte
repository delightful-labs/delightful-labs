<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)

	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	const navigation = getPageNavigation()
	import { transactionKindForPath, transactionPages } from '#lib/domain/transaction-kind.js'
	import type { Snippet } from 'svelte'
	import { page } from '$app/state'
	import TransactionWorkspace from '#lib/components/transactions/TransactionWorkspace.svelte'
	import TransactionView from '#lib/components/transactions/TransactionView.svelte'

	let { children }: { children: Snippet } = $props()
	const url = $derived(page.shallow?.url ?? page.url)
	const pathname = $derived(url.pathname)
	const kind = $derived(transactionKindForPath(pathname))
	const config = $derived(transactionPages[kind])
	const heading = $derived(
		kind === 'income' ? m['nouns.income']({ count: 1 }) : m['nouns.expense']({ count: 2 })
	)
	const index = $derived(pathname === config.path)
	const listHref = $derived(page.params.id ? `${config.path}${url.search}` : undefined)
</script>

<TransactionWorkspace
	{navigation}
	{children}
	{index}
	{heading}
	drawerHeading={m['nouns.transaction']({ count: 2 })}
	{listHref}
>
	{#snippet list(showHeading, navigation, closeControl)}
		<TransactionView
			{navigation}
			{kind}
			{heading}
			listPath={config.path}
			{showHeading}
			{closeControl}
		/>
	{/snippet}
</TransactionWorkspace>

<style>
	:global {
		::view-transition-old(root),
		::view-transition-new(root) {
			animation: none;
			mix-blend-mode: normal;
		}

		::view-transition-group(transaction-content) {
			animation: none;
		}

		::view-transition-old(transaction-content) {
			display: none;
		}

		::view-transition-new(transaction-content) {
			animation: transaction-slide-in 300ms ease-out both;
			mix-blend-mode: normal;
		}

		@media (prefers-reduced-motion: reduce) {
			::view-transition-new(transaction-content) {
				animation: none;
			}
		}
	}

	@keyframes -global-transaction-slide-in {
		from {
			transform: translateX(-100vw);
		}
		to {
			transform: translateX(0);
		}
	}
</style>
