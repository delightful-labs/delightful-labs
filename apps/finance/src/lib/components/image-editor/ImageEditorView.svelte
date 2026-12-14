<script lang="ts">
	import { StatusMessage } from 'delightful-ui'
	import type {
		ImageEditorEvent,
		ImageEditorPresentation
	} from '#lib/machines/images/image-editor.js'
	import ImageEditorControls from './ImageEditorControls.svelte'
	import ImageEditorSurface from './ImageEditorSurface.svelte'

	let {
		view,
		labels,
		oncommand
	}: {
		view: ImageEditorPresentation
		labels: import('#lib/localization/images.js').EditorLabels
		oncommand: (event: ImageEditorEvent) => void
	} = $props()
</script>

<section class="editor" aria-label={labels.edit} aria-busy={view.busy}>
	<p>{labels.instructions}</p>
	{#if view.viewport.kind === 'selection'}
		<ImageEditorSurface
			{labels}
			pixels={view.viewport.pixels}
			selection={view.viewport.selection}
			adjustments={view.viewport.adjustments}
			enabled={view.viewport.enabled}
			{oncommand}
		/>
	{:else if view.viewport.kind === 'preview'}
		<ImageEditorSurface {labels} pixels={view.viewport.pixels} {oncommand} />
	{/if}
	{#if view.feedback}
		<StatusMessage {...view.feedback} />
	{/if}
	<ImageEditorControls {labels} {view} {oncommand} />
</section>

<style>
	.editor {
		display: grid;
		gap: var(--dui-spacing-md, 1rem);
		min-width: 0;
	}
</style>
