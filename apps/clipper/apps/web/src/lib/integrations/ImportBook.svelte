<script lang="ts">
	import { t, action } from '../localization/index.js'
	import { goto } from '$app/navigation'
	import { onDestroy, untrack } from 'svelte'
	import { Button, InputFile, StatusMessage } from 'delightful-ui'
	import type { LibraryClient } from '../runtime/worker/client.js'

	let { actor }: { actor: LibraryClient } = $props()
	// Library keys this attachment by client. Its gesture binding cannot cross scope.
	const client = untrack(() => actor)

	const view = $derived($client.view.epubImport)
	let file = $state<File | null>(null)
	let operationId: string | undefined

	function select(event: Event & { currentTarget: HTMLInputElement }) {
		const selected = event.currentTarget.files?.[0]
		file = null
		if (!selected || !client.getView().view.epubImport?.canImport) return
		operationId = crypto.randomUUID()
		client.send({ type: 'IMPORT_EPUB', operationId, file: selected })
	}
	function cancel() {
		const current = client.getView().view.epubImport
		if (!current?.canCancel || !current.operationId) return
		operationId = undefined
		client.send({ type: 'CANCEL_IMPORT', operationId: current.operationId })
	}
	$effect(() => {
		const completion = view
		untrack(() => {
			if (!operationId || completion?.operationId !== operationId || !completion.href) return
			operationId = undefined
			// The ordinary Open book link remains available if router navigation is interrupted.
			void goto(completion.href).catch(() => {})
		})
	})
	onDestroy(() => {
		operationId = undefined
		file = null
	})
</script>

<div class="import-control">
	<InputFile
		label={action('import', 'book')}
		accept=".epub,application/epub+zip"
		bind:value={file}
		disabled={!view?.canImport}
		onchange={select}
	/>
	<StatusMessage
		text={view?.message?.text ?? ''}
		variant={view?.message?.variant ?? 'info'}
		hidden={!view?.message}
	/>
	{#if view?.canCancel}<Button type="button" onclick={cancel}>{t('actions.cancel')}</Button>{/if}
	{#if view?.href}<a href={view.href}>{action('open', 'book')}</a>{/if}
</div>

<style>
	.import-control {
		display: grid;
		gap: var(--dui-space-sm);
		min-inline-size: 0;
	}
</style>
