<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)

	import TransactionEditEntry from '#lib/components/transactions/TransactionEditEntry.svelte'
</script>

<TransactionEditEntry />
