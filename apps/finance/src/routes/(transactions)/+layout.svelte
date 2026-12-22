<script lang="ts">
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	const navigation = getPageNavigation()
	import { transactionKindForPath, transactionPages } from '#lib/domain/transaction-kind.js'
	import { m } from '#lib/paraglide/messages.js'
	import type { Snippet } from 'svelte'
	import { page } from '$app/state'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import TransactionChart from '#lib/components/reports/TransactionChart.svelte'
	import TransactionWorkspace from '#lib/components/transactions/TransactionWorkspace.svelte'
	import TransactionView from '#lib/components/transactions/TransactionView.svelte'

	const client = getFinanceWorker().client
	const state = fromStore(client.view)
	let { children }: { children: Snippet } = $props()
	const url = $derived(page.shallow?.url ?? page.url)
	const pathname = $derived(url.pathname)
	const kind = $derived(transactionKindForPath(pathname))
	const config = $derived(transactionPages[kind])
	const heading = $derived(m[config.noun]({ count: config.count }))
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
	{#snippet summary()}
		<TransactionChart
			data={state.current.transactionKind === kind ? state.current.overview : null}
			{kind}
			onfilterschange={(change) => client.setLedgerFilters(change, state.current)}
		/>
	{/snippet}
	{#snippet list(showHeading, navigation, closeControl)}
		<TransactionView
			{navigation}
			{kind}
			{heading}
			listPath={config.path}
			{showHeading}
			showChart={index}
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
