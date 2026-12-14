<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker, requireFinanceControls } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)
	const copy = $derived(requireFinanceControls(controlView.current))

	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	const navigation = getPageNavigation()

	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import InternalTransferEntry from '#lib/components/transfers/InternalTransferEntry.svelte'
</script>

<svelte:head><title>{copy.transfer} · {copy.appName}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}<PageHeader title={copy.addTransfer} />{/snippet}

	<InternalTransferEntry {copy} />
</PageLayout>
