<script lang="ts">
	import { Button, Dialog } from 'delightful-ui'

	let {
		scope,
		name,
		canDelete,
		messages,
		onDelete
	}: {
		scope: unknown
		name: string
		canDelete: boolean
		messages: { heading: string; confirmation: (name: string) => string; cancel: string }
		onDelete: () => void
	} = $props()
	let open = $state(false)
	let trigger = $state<HTMLButtonElement>()
	$effect(() => {
		void scope
		open = false
	})
	$effect(() => {
		if (!canDelete) open = false
	})
</script>

<Button
	disabled={!canDelete}
	onclick={(event) => {
		trigger = event.currentTarget
		open = true
	}}
>
	{messages.heading}
</Button>
<Dialog heading={messages.heading} bind:open closedby="any" onclose={() => trigger?.focus()}>
	<p>{messages.confirmation(name)}</p>
	<form
		onsubmit={(event) => {
			event.preventDefault()
			if (canDelete) {
				open = false
				onDelete()
			}
		}}
	>
		<Button type="button" onclick={() => { open = false }}>
			{messages.cancel}
		</Button>
		<Button type="submit" disabled={!canDelete}>{messages.heading}</Button>
	</form>
</Dialog>
