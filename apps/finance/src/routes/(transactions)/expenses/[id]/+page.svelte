<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker, requireFinanceControls } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)
	const copy = $derived(requireFinanceControls(controlView.current))

	import TransactionEditEntry from '#lib/components/transactions/TransactionEditEntry.svelte'
</script>

<TransactionEditEntry {copy} />
