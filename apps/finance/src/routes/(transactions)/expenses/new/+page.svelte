<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker, requireFinanceControls } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)
	const copy = $derived(requireFinanceControls(controlView.current))

	import { EXPENSE } from '#lib/domain/transaction-kind.js'
	import TransactionEntry from '#lib/components/transactions/TransactionEntry.svelte'
</script>

<TransactionEntry {copy} kind={EXPENSE} />
