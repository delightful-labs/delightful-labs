<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)

	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	const navigation = getPageNavigation()

	import WorkerBank from '#lib/components/worker/WorkerBank.svelte'
</script>

<svelte:head><title>{m['bank.title']()} · {m['app.name']()}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}<PageHeader title={m['bank.title']()} />{/snippet}
	<WorkerBank />
</PageLayout>
