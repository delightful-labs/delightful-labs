<script lang="ts">
	import { onMount, untrack } from 'svelte'
	import { beforeNavigate } from '$app/navigation'
	import { Button, Heading, StatusMessage } from 'delightful-ui'
	import type { LibraryClient } from '../runtime/worker/client.js'
	import { measureReaderText, measureSelection, renderHighlights } from './surface.js'
	import type { BookAttachmentIdentity } from '../epub/reader-contracts.js'
	import type { AnnotationCommand } from './schema.js'
	import NoteEditor from './NoteEditor.svelte'
	import SharingPreview from './SharingPreview.svelte'
	let selected = $state(false)
	const previewDialogId = $props.id()
	let {
		client,
		documentId,
		root,
		book
	}: {
		client: LibraryClient
		documentId: string
		root: HTMLElement | undefined
		book?: BookAttachmentIdentity | undefined
	} = $props()
	const annotations = $derived($client.view.annotations)
	const preview = $derived(annotations.preview)
	const labels = $derived(annotations.labels)
	function send(command: AnnotationCommand) {
		client?.send({ type: 'ANNOTATION', command, ...(book ? { book } : {}) })
	}
	$effect(() => {
		const node = root
		if (!node) return
		return untrack(() => {
			const owner = client
			const scope = documentId
			const target = book
			if (!owner) return
			owner.send({
				type: 'ANNOTATION',
				...(target ? { book: target } : {}),
				command: { type: 'OPEN', documentId: scope, text: measureReaderText(node, !!target) }
			})
			return () =>
				owner.send({
					type: 'ANNOTATION',
					command: { type: 'CLOSE' },
					...(target ? { book: target } : {})
				})
		})
	})
	$effect(() => {
		const node = root
		if (!node) return
		const spans = annotations.highlights.flatMap((item) => (item.range ? [item.range] : []))
		return renderHighlights(node, spans, 'clipper-annotations', !!book)
	})
	function addHighlight() {
		if (!root) return
		const measured = measureSelection(root, !!book)
		if (measured) send({ type: 'HIGHLIGHT', documentId, ...measured })
	}
	function leave(event: BeforeUnloadEvent) {
		if (annotations.pending) {
			event.preventDefault()
			event.returnValue = ''
		}
	}
	onMount(() => {
		const changed = () => {
			const selection = document.getSelection()
			selected =
				!!root &&
				!!selection &&
				!selection.isCollapsed &&
				!!selection.anchorNode &&
				!!selection.focusNode &&
				root.contains(selection.anchorNode) &&
				root.contains(selection.focusNode)
		}
		document.addEventListener('selectionchange', changed)
		window.addEventListener('beforeunload', leave)
		return () => {
			document.removeEventListener('selectionchange', changed)
			window.removeEventListener('beforeunload', leave)
		}
	})
	beforeNavigate(({ cancel }) => {
		if (annotations.pending && !window.confirm(labels.leave)) cancel()
	})
</script>

<section aria-label={labels.highlights} aria-busy={annotations.pending}>
	<div class="annotation-actions">
		<Button
			disabled={!annotations.enabled || !selected}
			onmousedown={(event) => event.preventDefault()}
			onclick={addHighlight}>{labels.addHighlight}</Button
		>
		{#if !annotations.notes.length}<Button
				disabled={!annotations.enabled}
				onclick={() => send({ type: 'ADD_NOTE', documentId })}>{labels.addNote}</Button
			>{/if}
	</div>
	{#if annotations.message}<StatusMessage {...annotations.message} />{/if}
	{#each annotations.notes as note (note.id)}
		<NoteEditor {labels} {note} {documentId} enabled={annotations.enabled} {send} />
		{#if annotations.canShare}<Button
				disabled={!annotations.enabled || annotations.pending || !!note.drafts.length}
				aria-haspopup="dialog"
				aria-controls={previewDialogId}
				onclick={() => send({ type: 'PREVIEW_NOTE', documentId, id: note.id })}
				>{labels.preview}</Button
			>{/if}
	{/each}
	{#if annotations.canShare}{#key client}
			{#key preview.requestId}
				<SharingPreview
					{client}
					{documentId}
					id={previewDialogId}
					view={preview}
					enabled={annotations.enabled && !annotations.pending}
				/>
			{/key}
		{/key}{/if}
	{#if annotations.highlights.length}<Heading level="h2">{labels.highlights}</Heading>{/if}
	{#each annotations.highlights as highlight (highlight.id)}
		<div class="annotation" role="group" aria-label={labels.highlight}>
			<blockquote>{highlight.quote}</blockquote>
			{#if !highlight.range}<StatusMessage variant="info" text={labels.unavailable} />{/if}
			{#each highlight.notes as note (note.id)}<NoteEditor
					{labels}
					{note}
					{documentId}
					enabled={annotations.enabled}
					{send}
				/>{/each}
			<div class="annotation-actions">
				{#if annotations.canShare}<Button
						disabled={!annotations.enabled ||
							annotations.pending ||
							highlight.notes.some((note) => note.drafts.length > 0)}
						aria-haspopup="dialog"
						aria-controls={previewDialogId}
						onclick={() => send({ type: 'PREVIEW_HIGHLIGHT', documentId, id: highlight.id })}
						>{labels.preview}</Button
					>{/if}
				{#if !highlight.notes.length}<Button
						disabled={!annotations.enabled}
						onclick={() => send({ type: 'ADD_NOTE', documentId, highlightId: highlight.id })}
						>{labels.addNote}</Button
					>{/if}
				<Button
					appearance="flat"
					disabled={!annotations.enabled}
					onclick={() => send({ type: 'DELETE_HIGHLIGHT', documentId, id: highlight.id })}
					>{labels.removeHighlight}</Button
				>
			</div>
		</div>
	{/each}
</section>

<style>
	section {
		display: grid;
		gap: var(--dui-space-md);
	}
	.annotation {
		display: grid;
		gap: var(--dui-space-sm);
	}
	.annotation-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--dui-space-sm);
	}
	:global(::highlight(clipper-annotations)) {
		background-color: Mark;
		color: MarkText;
	}
</style>
