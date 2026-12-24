<script lang="ts">
	import { untrack } from 'svelte'
	import type { HTMLInputAttributes } from 'svelte/elements'
	import InputWrapper from './InputWrapper.svelte'
	import {
		groupCurrencyDraft,
		groupedSelectionOffset,
		ungroupCurrencyDraft
	} from './currency-grouping.js'

	type Props = Omit<
		HTMLInputAttributes,
		'type' | 'value' | 'defaultValue' | 'defaultvalue' | 'children'
	> & {
		label: string
		currencyLabel: string
		value?: string
		defaultValue?: string
		grouping?: boolean
	}

	const generatedId = $props.id()
	const currencyId = `${generatedId}-currency`
	let {
		label,
		currencyLabel,
		id,
		required = false,
		inputmode = 'decimal',
		autocomplete = 'off',
		defaultValue,
		grouping = false,
		name,
		disabled,
		form,
		onbeforeinput,
		oncompositionstart,
		oncompositionend,
		value = $bindable(),
		'aria-describedby': describedBy,
		...attributes
	}: Props = $props()

	untrack(() => {
		if (value === undefined) value = defaultValue
	})
	const inputId = $derived(id ?? generatedId)
	const descriptionIds = $derived(
		[describedBy, currencyId].filter(Boolean).join(' ')
	)
	let input: HTMLInputElement
	let submission = $state<HTMLInputElement>()
	let composing = $state(false)
	let compositionDraft = $state('')
	let editingGroupedDraft = false
	const displayValue = $derived(
		composing
			? compositionDraft
			: grouping
				? groupCurrencyDraft(value ?? '')
				: value
	)

	function setDisplayValue(text: string) {
		if (composing) compositionDraft = text
		const raw =
			grouping && !composing
				? editingGroupedDraft
					? text.replaceAll(',', '')
					: ungroupCurrencyDraft(text)
				: text
		editingGroupedDraft = false
		value = raw
		// Form input listeners may read FormData before Svelte's next DOM update.
		if (submission) submission.value = raw
		if (!grouping || composing || !input) return
		const formatted = groupCurrencyDraft(raw)
		const start = input.selectionStart
		const end = input.selectionEnd
		const direction = input.selectionDirection ?? undefined
		if (input.value === formatted) return
		input.value = formatted
		if (start !== null && end !== null) {
			input.setSelectionRange(
				groupedSelectionOffset(text, formatted, start),
				groupedSelectionOffset(text, formatted, end),
				direction
			)
		}
	}

	const handleBeforeInput: NonNullable<HTMLInputAttributes['onbeforeinput']> = (
		event
	) => {
		onbeforeinput?.(event)
		editingGroupedDraft = false
		if (!grouping || composing || event.defaultPrevented) return
		const inserted = event.data ?? event.dataTransfer?.getData('text/plain')
		editingGroupedDraft =
			!value?.includes(',') &&
			input.value === groupCurrencyDraft(value ?? '') &&
			(event.inputType.startsWith('delete') ||
				(inserted !== undefined &&
					inserted !== null &&
					!inserted.includes(',')))
		const start = input.selectionStart
		if (start === null || start !== input.selectionEnd) return
		if (!editingGroupedDraft) return
		const backwards = event.inputType === 'deleteContentBackward'
		const forwards = event.inputType === 'deleteContentForward'
		const comma = backwards ? start - 1 : start
		if ((!backwards && !forwards) || input.value[comma] !== ',') return
		// Delete the adjacent digit as well, rather than immediately reinserting the comma.
		event.preventDefault()
		const from = backwards ? comma - 1 : comma
		const to = backwards ? start : comma + 2
		const text = input.value.slice(0, from) + input.value.slice(to)
		input.value = text
		input.setSelectionRange(from, from)
		setDisplayValue(text)
		input.dispatchEvent(new Event('input', { bubbles: true }))
	}
	const handleCompositionStart: NonNullable<
		HTMLInputAttributes['oncompositionstart']
	> = (event) => {
		compositionDraft = input.value
		composing = true
		oncompositionstart?.(event)
	}
	const handleCompositionEnd: NonNullable<
		HTMLInputAttributes['oncompositionend']
	> = (event) => {
		composing = false
		setDisplayValue(input.value)
		oncompositionend?.(event)
	}
</script>

<InputWrapper title={label} key={inputId}>
	<div class="entry">
		<input
			{...attributes}
			id={inputId}
			type="text"
			{inputmode}
			{autocomplete}
			{required}
			name={grouping ? undefined : name}
			{disabled}
			{form}
			defaultValue={grouping
				? groupCurrencyDraft(defaultValue ?? '')
				: defaultValue}
			aria-describedby={descriptionIds}
			onbeforeinput={handleBeforeInput}
			oncompositionstart={handleCompositionStart}
			oncompositionend={handleCompositionEnd}
			bind:this={input}
			bind:value={() => displayValue ?? '', setDisplayValue}
		/>
		{#if grouping}
			<input
				type="hidden"
				{name}
				{disabled}
				{form}
				value={value ?? ''}
				bind:this={submission}
			/>
		{/if}
		<span id={currencyId} class="currency">{currencyLabel}</span>
	</div>
</InputWrapper>

<style>
	@property --dui-input-currency-gap {
		syntax: '*';
		inherits: true;
	}

	.entry {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: var(
			--dui-input-currency-gap,
			var(--dui-space-xs, var(--dui-spacing-xs, 0.5rem))
		);
		min-inline-size: 0;
	}

	input {
		inline-size: 100%;
	}

	.currency {
		font-family: var(
			--dui-field-font-family,
			var(
				--dui-font-family-interactive,
				'Cascadia Code',
				ui-monospace,
				monospace
			)
		);
		font-size: var(--dui-field-font-size, var(--dui-font-size-sm, 0.875rem));
		color: var(--dui-field-color, var(--dui-color-foreground, inherit));
	}
</style>
