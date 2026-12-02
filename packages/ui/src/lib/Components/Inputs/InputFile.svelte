<script lang="ts">
	import { fileInput } from '../../native/file-input.svelte.js'
	import type { HTMLInputAttributes } from 'svelte/elements'
	import InputWrapper from './InputWrapper.svelte'

	type Props = Omit<
		HTMLInputAttributes,
		| 'type'
		| 'value'
		| 'files'
		| 'multiple'
		| 'defaultValue'
		| 'defaultvalue'
		| 'children'
		| 'readonly'
	> & {
		label: string
		value?: File | null
	}
	const generatedId = $props.id()
	let {
		label,
		id,
		value = $bindable(null),
		oninput,
		onchange,
		...attributes
	}: Props = $props()
	const inputId = $derived(id ?? generatedId)
</script>

<InputWrapper title={label} key={inputId}>
	<input
		{...attributes}
		{@attach fileInput(
			() => (value ? [value] : []),
			() => (value = null)
		)}
		id={inputId}
		type="file"
		oninput={(event) => {
			value = event.currentTarget.files?.[0] ?? null
			oninput?.(event)
		}}
		onchange={(event) => {
			value = event.currentTarget.files?.[0] ?? null
			onchange?.(event)
		}}
	/>
</InputWrapper>

<style>
	input {
		inline-size: 100%;
		max-inline-size: 100%;
	}
</style>
