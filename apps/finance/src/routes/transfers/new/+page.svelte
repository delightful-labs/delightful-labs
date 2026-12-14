<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)

	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	const navigation = getPageNavigation()

	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import InternalTransferEntry from '#lib/components/transfers/InternalTransferEntry.svelte'
</script>

<svelte:head><title>{m['nouns.transfer']({ count: 1 })} · {m['app.name']()}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}<PageHeader
			title={m['actions.add_subject']({ subject: m['nouns.transfer']({ count: 1 }) })}
		/>{/snippet}

	<InternalTransferEntry />
</PageLayout>
