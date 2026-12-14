<script lang="ts">
	import { Button, Dialog, StatusMessage } from 'delightful-ui'
	import type { WorkerSingleDeleteView } from '../../contracts/worker-transfers.js'
	let { view, onDelete }: { view: WorkerSingleDeleteView; onDelete: () => void } = $props()
	let open = $state(false)
	const labels = $derived(view.labels)
	$effect(() => {
		if (!view.available) open = false
	})
</script>

{#if labels}
	{#if view.available}<Button type="button" onclick={() => (open = true)}>{labels.delete}</Button
		>{/if}
	<StatusMessage text={view.feedback?.text ?? ''} variant={view.feedback?.variant ?? 'info'} />
	<Dialog heading={labels.delete} bind:open closedby="any">
		<Button
			type="button"
			onclick={() => {
				open = false
				onDelete()
			}}>{labels.delete}</Button
		>
		<Button type="button" onclick={() => (open = false)}>{labels.cancel}</Button>
	</Dialog>
{/if}
