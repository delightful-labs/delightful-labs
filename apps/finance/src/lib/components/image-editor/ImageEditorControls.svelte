<script lang="ts">
	import { Button, Checkbox, InputRange, Popover, Select } from 'delightful-ui'
	import { getLocale } from '#lib/paraglide/runtime.js'
	import type {
		ImageEditorEvent,
		ImageEditorPresentation
	} from '#lib/machines/images/image-editor.js'

	let {
		view,
		labels,
		oncommand
	}: {
		view: ImageEditorPresentation
		labels: import('#lib/localization/images.js').EditorLabels
		oncommand: (event: ImageEditorEvent) => void
	} = $props()
	const contrastId = $props.id()
	const percentage = $derived(new Intl.NumberFormat(getLocale(), { style: 'percent' }))
</script>

<div class="controls">
	<Select
		label={labels.cropMode}
		value={view.mode}
		disabled={!view.controls.adjust}
		onchange={(event) => {
			const mode = event.currentTarget.value
			if (mode === 'square' || mode === 'rectangle' || mode === 'perspective')
				oncommand({ type: 'SET_MODE', mode })
		}}
	>
		<option value="rectangle">{labels.rectangle}</option>
		<option value="perspective">{labels.perspective}</option>
		<option value="square">{labels.square}</option>
	</Select>
	<Checkbox
		label={labels.blackWhite}
		disabled={!view.controls.adjust}
		bind:checked={
			() => view.adjustments.blackWhite,
			(value) => oncommand({ type: 'SET_BLACK_WHITE', value: value ?? false })
		}
	/>
	<Button type="button" popovertarget={contrastId} disabled={!view.controls.adjust}
		>{labels.contrast}</Button
	>
	<Popover id={contrastId} aria-label={labels.contrast}>
		<InputRange
			label={labels.contrast}
			id={`${contrastId}-input`}
			min={0}
			max={200}
			step={1}
			disabled={!view.controls.adjust}
			bind:value={
				() => view.adjustments.contrast,
				(value) => {
					if (value !== undefined) oncommand({ type: 'SET_CONTRAST', value })
				}
			}
		/>
		<output for={`${contrastId}-input`}>{percentage.format(view.adjustments.contrast / 100)}</output
		>
	</Popover>
	<div class="actions">
		<Button
			type="button"
			disabled={!view.controls.reset}
			onclick={() => oncommand({ type: 'RESET' })}
		>
			{labels.reset}
		</Button>
		{#if view.controls.edit}
			<Button type="button" onclick={() => oncommand({ type: 'EDIT' })}>
				{labels.edit}
			</Button>
		{:else}
			<Button
				type="button"
				disabled={!view.controls.preview}
				onclick={() => oncommand({ type: 'PREVIEW' })}
			>
				{labels.preview}
			</Button>
		{/if}
		<Button
			type="button"
			disabled={!view.controls.cancel}
			onclick={() => oncommand({ type: 'CANCEL' })}>{labels.cancel}</Button
		>
		<Button
			type="button"
			variant="primary"
			disabled={!view.controls.apply}
			onclick={() => oncommand({ type: 'APPLY' })}>{labels.applyChanges}</Button
		>
	</div>
</div>

<style>
	.controls {
		display: grid;
		gap: var(--dui-spacing-xs, 0.5rem);
		min-width: 0;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--dui-spacing-xs, 0.5rem);
	}
</style>
