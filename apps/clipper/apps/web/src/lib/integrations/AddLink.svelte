<script lang="ts">
	import { onDestroy, untrack } from 'svelte'
	import type { LibraryClient } from '../runtime/worker/client.js'
	import { Button, Dialog, FloatingActionButton, InputText, StatusMessage } from 'delightful-ui'

	let { actor }: { actor: LibraryClient } = $props()
	// Library keys this form by client: observation and commands share that exact scope.
	const client = untrack(() => actor)
	const labels = $derived($client.view.labels.capture)
	const dialogId = $props.id()
	let open = $state(false)
	let url = $state('')
	const canAdd = $derived($client.canAdd)
	const canOrganize = $derived($client.view.canOrganize)
	const restoreCaptureId = $derived($client.view.restoreCaptureId)
	const message = $derived($client.view.captureFeedback)

	onDestroy(() => {
		url = ''
	})
</script>

{#if message}<StatusMessage {...message} />{/if}

{#if restoreCaptureId}
	{@const id = restoreCaptureId}
	<Button
		appearance="flat"
		disabled={!canOrganize}
		onclick={() =>
			client.send({
				type: 'ORGANIZE',
				request: { id, field: 'trashed', value: false }
			})}>{labels.restore}</Button
	>
{/if}

<FloatingActionButton
	type="button"
	aria-label={labels.add}
	title={labels.add}
	aria-haspopup="dialog"
	aria-controls={dialogId}
	disabled={!canAdd}
	onclick={() => (open = true)}><span aria-hidden="true">+</span></FloatingActionButton
>

<Dialog id={dialogId} heading={labels.add} bind:open closedby="any">
	<form
		onsubmit={(event) => {
			event.preventDefault()
			client.send({ type: 'ADD', url })
			open = false
			url = ''
		}}
	>
		<InputText
			label={labels.url}
			name="url"
			type="url"
			bind:value={url}
			required
			maxlength={8192}
			autocomplete="url"
			disabled={!canAdd}
		/>
		<div class="dialog-actions">
			<Button type="button" onclick={() => (open = false)}>{labels.close}</Button>
			<Button type="submit" disabled={!canAdd}>{labels.add}</Button>
		</div>
	</form>
</Dialog>

<style>
	form {
		display: grid;
		gap: var(--dui-space-sm);
	}

	.dialog-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: end;
		gap: var(--dui-space-sm);
	}
</style>
