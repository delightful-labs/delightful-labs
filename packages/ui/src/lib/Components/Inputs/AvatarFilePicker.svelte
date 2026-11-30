<script lang="ts">
	import { fileInput as bindFileInput } from '../../native/file-input.svelte.js'
	import AddIcon from 'tdesign-icons-svg/src/add.svg?component'
	import type { HTMLInputAttributes } from 'svelte/elements'
	import Icon from '../Icon.svelte'
	import AvatarTile from './AvatarTile.svelte'
	let {
		input = $bindable(),
		files,
		onfileschange,
		oninput,
		onchange,
		shape = 'square',
		embedded = false,
		uploadLabel,
		...attributes
	}: Omit<HTMLInputAttributes, 'type' | 'value' | 'files' | 'children'> & {
		files: readonly File[]
		onfileschange: (files: File[]) => void
		embedded?: boolean
		input?: HTMLInputElement
		shape?: 'square' | 'circle'
		uploadLabel: string
	} = $props()

	bindFileInput({
		input: () => input,
		files: () => files,
		reset: () => onfileschange([])
	})
</script>

{#snippet fileInput()}
	<input
		{...attributes}
		bind:this={input}
		type="file"
		oninput={(event) => {
			const selected = Array.from(event.currentTarget.files ?? [])
			if (selected.length > 0) onfileschange(selected)
			oninput?.(event)
		}}
		onchange={(event) => onchange?.(event)}
	/>
{/snippet}

{#if embedded}
	{@render fileInput()}
{:else}
	<AvatarTile {shape} picker>
		{@render fileInput()}
		<Icon icon={AddIcon} width="24" height="24" />
		<span>{uploadLabel}</span>
	</AvatarTile>
{/if}

<style>
	input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		opacity: 0;
		z-index: 1;
		cursor: pointer;
	}
	input:disabled {
		cursor: not-allowed;
	}
	span {
		max-width: 80%;
		white-space: normal;
		overflow-wrap: anywhere;
		text-align: center;
	}
</style>
