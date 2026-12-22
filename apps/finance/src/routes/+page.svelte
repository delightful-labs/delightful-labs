<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import WorkerLedgerFilters from '#lib/components/worker/WorkerLedgerFilters.svelte'
	import WorkerLedger from '#lib/components/worker/WorkerLedger.svelte'
	import { transactionListLocation } from '#lib/domain/transaction-list-routes.js'
	import { m } from '#lib/paraglide/messages.js'

	const client = getFinanceWorker().client
	const state = fromStore(client.view)
	const location = fromStore(client.location)
	const navigation = getPageNavigation()
	const filters = $derived(transactionListLocation(location.current.search).filters)
	const account = $derived(state.current.accounts.find((row) => row.id === filters.accountId))
	const title = $derived(account?.name ?? m['navigation.overview']())
</script>

<svelte:head><title>{title} · {m['app.name']()}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}
		<WorkerLedgerFilters
			view={state.current}
			value={filters}
			{title}
			onchange={(change) => client.setLedgerFilters(change, state.current)}
		/>
	{/snippet}
	<WorkerLedger
		combined
		showFilters={false}
		view={state.current}
		{filters}
		onOpen={client.navigateTransaction}
		onPage={client.selectLedgerPage}
		onFilters={client.setLedgerFilters}
	/>
</PageLayout>
