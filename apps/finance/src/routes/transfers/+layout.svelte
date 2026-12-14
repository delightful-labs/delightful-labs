<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker, requireFinanceControls } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)
	const copy = $derived(requireFinanceControls(controlView.current))

	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import type { Snippet } from 'svelte'
	import TransferView from '#lib/components/transfers/TransferView.svelte'
	let { children }: { children: Snippet } = $props()
	const navigation = getPageNavigation()
</script>

<TransferView {copy} {navigation} {children} />
