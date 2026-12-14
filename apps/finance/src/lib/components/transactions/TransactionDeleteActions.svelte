<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { Button, Dialog, StatusMessage } from 'delightful-ui'
	import type { WorkerSingleDeleteView } from '../../contracts/worker-transfers.js'
	let { view, onDelete }: { view: WorkerSingleDeleteView; onDelete: () => void } = $props()
	let open = $state(false)

	$effect(() => {
		if (!view.available) open = false
	})
</script>

{#if view.available}<Button type="button" onclick={() => (open = true)}
		>{m['actions.delete_subject']({ subject: m['nouns.transaction']({ count: 1 }) })}</Button
	>{/if}
<StatusMessage text={view.feedback?.text ?? ''} variant={view.feedback?.variant ?? 'info'} />
<Dialog
	heading={m['actions.delete_subject']({ subject: m['nouns.transaction']({ count: 1 }) })}
	bind:open
	closedby="any"
>
	<Button
		type="button"
		onclick={() => {
			open = false
			onDelete()
		}}>{m['actions.delete_subject']({ subject: m['nouns.transaction']({ count: 1 }) })}</Button
	>
	<Button type="button" onclick={() => (open = false)}>{m['actions.cancel']()}</Button>
</Dialog>
