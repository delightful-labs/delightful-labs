<script lang="ts">
	import { Button, Dialog, StatusMessage } from 'delightful-ui'
	import type { InternalTransferDeleteChoice } from '#lib/machines/transfers/internal-transfer.js'
	import type { TransferDeleteFeedback } from '#lib/contracts/worker-transfers.js'
	import type { WorkerTransferControlLabels } from '#lib/contracts/worker-transfers.js'

	let {
		labels,
		transactionId,
		available,
		pending,
		feedback,
		onDelete
	}: {
		labels?: WorkerTransferControlLabels | undefined
		transactionId: string
		available: boolean
		pending: boolean
		feedback: TransferDeleteFeedback | null
		onDelete: (choice: InternalTransferDeleteChoice) => void
	} = $props()
	let open = $state(false)
	function choose(choice: InternalTransferDeleteChoice) {
		open = false
		onDelete(choice)
	}
</script>

{#if labels}
	{#if available}
		<Button type="button" disabled={pending} onclick={() => (open = true)}>
			{labels.deleteBoth}
		</Button>
	{/if}

	{#if feedback}
		<StatusMessage variant={feedback.variant} text={feedback.text} />
	{/if}

	<Dialog heading={labels.deleteBoth} bind:open closedby="any">
		<p>{labels.deleteBothEffect}</p>
		<Button type="button" onclick={() => choose({ kind: 'both' })}>
			{labels.deleteBoth}
		</Button>
		<p>{labels.deleteSelectedEffect}</p>
		<Button type="button" onclick={() => choose({ kind: 'selected', transactionId })}>
			{labels.deleteSelected}
		</Button>
		<Button type="button" onclick={() => (open = false)}>{labels.cancel}</Button>
	</Dialog>
{/if}
