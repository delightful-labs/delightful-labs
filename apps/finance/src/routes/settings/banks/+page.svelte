<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker, requireFinanceControls } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)
	const copy = $derived(requireFinanceControls(controlView.current))

	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	const navigation = getPageNavigation()

	import WorkerBank from '#lib/components/worker/WorkerBank.svelte'
</script>

<svelte:head><title>{copy.bankTitle} · {copy.appName}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}<PageHeader title={copy.bankTitle} />{/snippet}
	<WorkerBank {copy} />
</PageLayout>
