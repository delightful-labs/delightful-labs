<script lang="ts">
	import { debugEnabled } from '#lib/diagnostics/logger.js'
	import { openStateInspector } from '#lib/diagnostics/inspector.js'
	import { type TransactionKind, INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
	import { onMount } from 'svelte'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import DeveloperMenuDialog from './DeveloperMenuDialog.svelte'
	import SampleTransactionControls from '../samples/SampleTransactionControls.svelte'
	let {
		copy,
		appId,
		serverUrl
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'close'
			| 'developerAccountId'
			| 'developerBrowserOrigin'
			| 'developerJazzAppId'
			| 'developerJazzServerUrl'
			| 'developerMenu'
			| 'developerUnavailable'
			| 'openJazzInspector'
			| 'openStateInspector'
		>
		appId: string
		serverUrl: string
	} = $props()
	const { client } = getFinanceWorker()
	const liveView = fromStore(client.view)
	const kinds: TransactionKind[] = [INCOME, EXPENSE]
	let browserOrigin = $state<string>()
	onMount(() => {
		browserOrigin = window.location.origin
	})
</script>

{#if debugEnabled}
	<DeveloperMenuDialog
		{copy}
		{appId}
		{serverUrl}
		{browserOrigin}
		accountId={liveView.current.identityId ?? undefined}
		onOpenStateInspector={openStateInspector}
	>
		{#each kinds as kind (kind)}
			<SampleTransactionControls
				view={liveView.current.samples?.[kind]}
				onadd={() => client.addSamples(kind, liveView.current)}
			/>
		{/each}
	</DeveloperMenuDialog>
{/if}
