<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { StatusMessage } from 'delightful-ui'
	import type {
		ImageEditorEvent,
		ImageEditorPresentation
	} from '#lib/machines/images/image-editor.js'
	import ImageEditorControls from './ImageEditorControls.svelte'
	import ImageEditorSurface from './ImageEditorSurface.svelte'

	let {
		view,

		oncommand
	}: {
		view: ImageEditorPresentation

		oncommand: (event: ImageEditorEvent) => void
	} = $props()
</script>

<section class="editor" aria-label={m['image_editor.edit']()} aria-busy={view.busy}>
	<p>{m['image_editor.instructions']()}</p>
	{#if view.viewport.kind === 'selection'}
		<ImageEditorSurface
			pixels={view.viewport.pixels}
			selection={view.viewport.selection}
			adjustments={view.viewport.adjustments}
			enabled={view.viewport.enabled}
			{oncommand}
		/>
	{:else if view.viewport.kind === 'preview'}
		<ImageEditorSurface pixels={view.viewport.pixels} {oncommand} />
	{/if}
	{#if view.feedback}
		<StatusMessage {...view.feedback} />
	{/if}
	<ImageEditorControls {view} {oncommand} />
</section>

<style>
	.editor {
		display: grid;
		gap: var(--dui-spacing-md, 1rem);
		min-width: 0;
	}
</style>
