<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker, requireFinanceControls } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import WorkerClassification from '#lib/components/worker/WorkerClassification.svelte'
	const client = getFinanceWorker().client
	const state = fromStore(client.view)
	const copy = $derived(requireFinanceControls(state.current))
	const navigation = getPageNavigation()
</script>

<svelte:head><title>{copy.categories} · {copy.appName}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}<PageHeader title={copy.categories} />{/snippet}
	<WorkerClassification
		view={state.current}
		kind="category"
		onsend={client.classificationCommand}
	/>
</PageLayout>
