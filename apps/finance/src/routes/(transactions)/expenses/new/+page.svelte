<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)

	import { EXPENSE } from '#lib/domain/transaction-kind.js'
	import TransactionEntry from '#lib/components/transactions/TransactionEntry.svelte'
</script>

<TransactionEntry kind={EXPENSE} />
