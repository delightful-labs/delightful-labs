<script lang="ts">
	import { Button, Dialog, StatusMessage } from 'delightful-ui'
	import type { z } from 'zod'
	import type { workerSingleDeleteView } from '../../contracts/worker-transfers.js'
	import { m } from '../../paraglide/messages.js'
	let { view, onDelete }: { view: z.output<typeof workerSingleDeleteView>; onDelete: () => void } =
		$props()
	let open = $state(false)
	const label = $derived(
		m['actions.delete_subject']({ subject: m['nouns.transaction']({ count: 1 }) })
	)
	$effect(() => {
		if (!view.available) open = false
	})
</script>

{#if view.available}<Button type="button" onclick={() => (open = true)}>{label}</Button>{/if}
<StatusMessage
	text={view.feedback === 'saved'
		? m['status.saved']()
		: view.feedback === 'unknown'
			? m['forms.unknown']()
			: view.feedback === 'denied'
				? m['errors.unexpected_title']()
				: ''}
	variant={view.feedback === 'saved' ? 'success' : view.feedback ? 'error' : 'info'}
/>
{#if open}
	<Dialog heading={label} bind:open closedby="any">
		<Button
			type="button"
			onclick={() => {
				open = false
				onDelete()
			}}>{label}</Button
		>
		<Button type="button" onclick={() => (open = false)}>{m['actions.cancel']()}</Button>
	</Dialog>
{/if}
