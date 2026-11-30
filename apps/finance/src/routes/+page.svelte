<script lang="ts">
	import { untrack } from 'svelte'
	import { fromStore } from 'svelte/store'
	import { page } from '$app/state'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import ExpenseOverview from '#lib/components/reports/ExpenseOverview.svelte'
	import {
		loadOverviewFilters,
		saveOverviewFilterChange,
		initialOverviewFilters
	} from '#lib/filters/overview-filters.js'
	import type { WorkerCommandScope } from '#lib/contracts/worker-application.js'
	import type { TransactionListFilters } from '#lib/filters/transaction-list-filters.js'
	import { withQueryParams } from '#lib/domain/query-params.js'
	import { m } from '#lib/paraglide/messages.js'
	const client = getFinanceWorker().client
	const liveView = fromStore(client.view)
	const url = $derived(page.shallow?.url ?? page.url)
	const navigation = getPageNavigation()
	const scopeKey = $derived.by(() => {
		const view = liveView.current
		return view.status === 'ready' && view.selection.workspaceId && view.selection.activation
			? JSON.stringify([view.sessionRevision, view.selection])
			: null
	})
	const preferenceKey = (scope: WorkerCommandScope) =>
		`finance-overview-filters:${scope.selection.workspaceId}`
	$effect(() => {
		if (!scopeKey) return
		untrack(() => {
			const view = liveView.current
			if (view.overviewFilters !== null) return
			client.initializeOverviewFilters(
				initialOverviewFilters(loadOverviewFilters(preferenceKey(view))),
				view
			)
		})
	})
	function change(filters: Partial<TransactionListFilters>, scope: WorkerCommandScope) {
		const accepted = liveView.current.overviewFilters
		if (!accepted) return
		const receipt = client.setOverviewFilters(filters, scope)
		if (receipt?.kind === 'posted')
			saveOverviewFilterChange(preferenceKey(scope), filters, accepted)
	}
</script>

<svelte:head><title>{m['navigation.overview']()} · {m['app.name']()}</title></svelte:head>
{#if scopeKey && liveView.current.overviewFilters}
	{#key scopeKey}
		{@const scope = {
			sessionRevision: liveView.current.sessionRevision,
			selection: liveView.current.selection
		}}
		<ExpenseOverview
			{navigation}
			data={liveView.current.overview}
			filters={liveView.current.overviewFilters}
			onfilterschange={(patch) => change(patch, scope)}
			onPage={(number) => client.selectLedgerPage(number, liveView.current)}
			pageHref={(number) =>
				withQueryParams(`${url.pathname}${url.search}${url.hash}`, {
					page: number > 1 ? number : null
				})}
		/>
	{/key}
{/if}
