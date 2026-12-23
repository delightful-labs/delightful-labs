<script lang="ts">
	import { tick, untrack, onMount } from 'svelte'
	import { createActor } from 'xstate'
	import {
		selectTagInputFeedback,
		type createTagInputFeedbackMachine
	} from './tag-input-feedback.js'
	import type { HTMLInputAttributes } from 'svelte/elements'
	import ScreenReaderText from '../ScreenReaderText.svelte'
	import Button from '../Button.svelte'
	import InputWrapper from './InputWrapper.svelte'

	type Option = { value: string; label: string }
	type Props = {
		feedback: ReturnType<typeof createTagInputFeedbackMachine>
		label: string
		addLabel: string
		selectedTagsLabel: string
		removeLabel: (name: string) => string
		instructions?: string
		errorMessage?: string
		'aria-describedby'?: HTMLInputAttributes['aria-describedby']
		'aria-invalid'?: HTMLInputAttributes['aria-invalid']
		value?: string[]
		defaultValue?: string[]
		suggestions?: string[]
		options?: readonly Option[]
		selectedOptions?: readonly Option[]
		oncreate?: (name: string) => Option | undefined
		onreset?: () => void
		normalizeTag?: (tag: string) => string
		name?: string
		id?: string
		placeholder?: string
		disabled?: boolean
		readonly?: boolean
	}

	const generatedId = $props.id()
	let {
		feedback,
		label,
		addLabel,
		selectedTagsLabel,
		removeLabel,
		instructions,
		errorMessage,
		'aria-describedby': ariaDescribedby,
		'aria-invalid': ariaInvalid,
		value = $bindable(),
		defaultValue = [],
		suggestions = [],
		options,
		selectedOptions = [],
		oncreate,
		onreset,
		normalizeTag = (tag: string) => tag.toLowerCase(),
		name,
		id,
		placeholder,
		disabled = false,
		readonly = false
	}: Props = $props()

	untrack(() => {
		if (value === undefined) value = [...defaultValue]
	})
	let tagsList = $state<HTMLUListElement>()
	const actor = createActor(untrack(() => feedback))
	let snapshot = $state.raw(actor.getSnapshot())
	onMount(() => {
		const subscription = actor.subscribe((next) => (snapshot = next))
		actor.start()
		return () => {
			subscription.unsubscribe()
			actor.stop()
		}
	})
	const feedbackView = $derived(selectTagInputFeedback(snapshot))
	const status = $derived(feedbackView.status)
	const duplicate = $derived(feedbackView.duplicate)
	const invalidDraft = $derived(feedbackView.invalid)
	function announce(
		kind: 'added' | 'removed' | 'duplicate' | 'invalid',
		name: string
	) {
		actor.send({ type: 'ANNOUNCE', notice: { kind, name } })
	}
	function clearFeedback() {
		actor.send({ type: 'CLEAR' })
	}
	let draft = $state('')
	let addedOptions = $state<Option[]>([])
	let input: HTMLInputElement
	let popup: HTMLDivElement
	let focused = $state(false)
	let dismissed = $state(false)
	let expanded = $state(false)
	let nativePopover = $state(true)
	let activeIndex = $state(-1)
	function comparisonKey(tag: string) {
		return normalizeTag(tag.trim())
	}
	const choices = $derived(
		options ??
			suggestions.map((label) => ({ value: label.trim(), label: label.trim() }))
	)
	function optionLabel(value: string) {
		return (
			choices.find((option) => option.value === value)?.label ??
			selectedOptions.find((option) => option.value === value)?.label ??
			addedOptions.find((option) => option.value === value)?.label ??
			value
		)
	}
	const matches = $derived.by(() => {
		const selected = value ?? []
		const seen: string[] = []
		const query = comparisonKey(draft)
		return choices.filter((option) => {
			const key = options ? option.value : comparisonKey(option.value)
			if (
				!option.label ||
				selected.some((id) =>
					options ? id === option.value : comparisonKey(id) === key
				) ||
				seen.includes(key)
			)
				return false
			seen.push(key)
			return comparisonKey(option.label).includes(query)
		})
	})
	const inputId = $derived(id ?? generatedId)
	const listId = `${generatedId}-suggestions`
	const instructionsId = `${generatedId}-instructions`
	const errorId = `${generatedId}-error`
	const statusId = `${generatedId}-status`
	const describedby = $derived(
		[
			ariaDescribedby,
			instructions ? instructionsId : undefined,
			errorMessage ? errorId : undefined,
			duplicate ? statusId : undefined
		]
			.filter(Boolean)
			.join(' ') || undefined
	)
	const locked = $derived(disabled || readonly)

	function add(candidate: string | Option = draft) {
		if (locked) return
		const text =
			typeof candidate === 'string' ? candidate.trim() : candidate.label
		if (!text) return
		const key = comparisonKey(text)
		const option =
			typeof candidate !== 'string'
				? candidate
				: !options
					? { value: text, label: text }
					: (choices.find(
							(option) =>
								comparisonKey(option.label) === key &&
								!value?.includes(option.value)
						) ??
						choices.find((option) => comparisonKey(option.label) === key) ??
						oncreate?.(candidate))
		if (!option) {
			announce('invalid', text)
			return
		}
		if (
			value?.some((item) =>
				options
					? item === option.value
					: comparisonKey(item) === comparisonKey(option.value)
			)
		) {
			announce('duplicate', text)
			return
		}
		if (options)
			addedOptions = [
				...addedOptions.filter((item) => item.value !== option.value),
				option
			]
		value = [...(value ?? []), option.value]
		announce('added', option.label)
		draft = ''
		dismissed = true
		activeIndex = -1
		input.focus()
	}

	async function remove(index: number) {
		if (locked) return
		const tag = value?.[index]
		if (tag === undefined) return
		value = (value ?? []).filter((_, itemIndex) => itemIndex !== index)
		announce('removed', optionLabel(tag))
		await tick()
		const buttons = tagsList?.querySelectorAll<HTMLButtonElement>('button')
		const next = buttons?.[Math.min(index, buttons.length - 1)]
		if (next) next.focus()
		else input.focus()
	}

	function position() {
		if (!popup || !expanded) return
		const inputRect = input.getBoundingClientRect()
		// WebKit can report client coordinates from a different origin than
		// fixed positioning while the keyboard pans the visual viewport. Measure
		// the popup's CSS origin before comparing against visualViewport offsets.
		popup.style.left = '0px'
		popup.style.top = '0px'
		const origin = popup.getBoundingClientRect()
		const rect = {
			left: inputRect.left - origin.left,
			right: inputRect.right - origin.left,
			top: inputRect.top - origin.top,
			bottom: inputRect.bottom - origin.top,
			width: inputRect.width
		}
		const viewport = window.visualViewport
		const left = viewport?.offsetLeft ?? 0
		const top = viewport?.offsetTop ?? 0
		const width = viewport?.width ?? window.innerWidth
		const height = viewport?.height ?? window.innerHeight
		const margin = 8
		const gap = 4
		if (
			rect.bottom < top ||
			rect.top > top + height ||
			rect.right < left ||
			rect.left > left + width
		) {
			// Keyboard panning can move the anchor out of view temporarily.
			// Preserve the user's open intent so resize/scroll can reveal it again.
			popup.style.visibility = 'hidden'
			return
		}
		popup.style.visibility = ''
		const popupWidth = Math.min(rect.width, Math.max(0, width - margin * 2))
		popup.style.width = `${popupWidth}px`
		popup.style.left = `${Math.max(left + margin, Math.min(rect.left, left + width - popupWidth - margin))}px`
		const below = Math.max(0, top + height - rect.bottom - margin - gap)
		const above = Math.max(0, rect.top - top - margin - gap)
		const desired = Math.min(popup.scrollHeight, 240)
		const useAbove = below < desired && above > below
		popup.style.maxHeight = `${Math.min(240, useAbove ? above : below)}px`
		popup.style.top = `${useAbove ? rect.top - gap - popup.getBoundingClientRect().height : rect.bottom + gap}px`
	}

	$effect(() => {
		if (activeIndex >= matches.length) activeIndex = -1
	})

	$effect(() => {
		const visible = focused && !dismissed && !locked && matches.length > 0
		if (!popup) return
		nativePopover = typeof popup.showPopover === 'function'
		if (!nativePopover) {
			expanded = visible
			if (visible) position()
			return
		}
		if (visible) {
			if (!popup.matches(':popover-open')) popup.showPopover()
			position()
		} else if (popup.matches(':popover-open')) popup.hidePopover()
	})

	$effect(() => {
		if (!expanded) return
		// This input controls a manual popover. Native auto-popover dismissal
		// can race with the pointer gesture that first focuses the input.
		function outsidePointer(event: PointerEvent) {
			if (!(event.target instanceof Node)) return
			if (input.contains(event.target) || popup.contains(event.target)) return
			dismissed = true
			activeIndex = -1
		}
		const observer = new ResizeObserver(position)
		observer.observe(input)
		document.addEventListener('pointerdown', outsidePointer, true)
		window.addEventListener('resize', position)
		window.addEventListener('scroll', position, true)
		window.visualViewport?.addEventListener('resize', position)
		window.visualViewport?.addEventListener('scroll', position)
		return () => {
			observer.disconnect()
			document.removeEventListener('pointerdown', outsidePointer, true)
			window.removeEventListener('resize', position)
			window.removeEventListener('scroll', position, true)
			window.visualViewport?.removeEventListener('resize', position)
			window.visualViewport?.removeEventListener('scroll', position)
		}
	})

	function keydown(event: KeyboardEvent) {
		if (event.isComposing || event.keyCode === 229) return
		if (event.key === 'Escape') {
			if (expanded) event.preventDefault()
			dismissed = true
			activeIndex = -1
		} else if (
			(event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
			!locked &&
			matches.length
		) {
			event.preventDefault()
			dismissed = false
			activeIndex =
				event.key === 'ArrowDown'
					? (activeIndex + 1) % matches.length
					: activeIndex <= 0
						? matches.length - 1
						: activeIndex - 1
			void tick().then(() =>
				document
					.getElementById(`${listId}-${activeIndex}`)
					?.scrollIntoView({ block: 'nearest' })
			)
		} else if (event.key === 'Enter') {
			event.preventDefault()
			add(
				expanded && activeIndex >= 0
					? (matches[activeIndex] ?? input.value)
					: input.value
			)
		}
	}

	function commitOnMobileAction(event: Event) {
		if (
			!(event instanceof InputEvent) ||
			event.isComposing ||
			!['insertLineBreak', 'insertParagraph'].includes(event.inputType)
		)
			return
		event.preventDefault()
		add(
			expanded && activeIndex >= 0
				? (matches[activeIndex] ?? input.value)
				: input.value
		)
	}

	function registerReset(node: HTMLInputElement) {
		const form = node.form
		function reset(event: Event) {
			queueMicrotask(() => {
				if (event.defaultPrevented) return
				value = [...defaultValue]
				addedOptions = []
				onreset?.()
				draft = ''
				clearFeedback()
				dismissed = true
				activeIndex = -1
			})
		}
		form?.addEventListener('reset', reset)
		return { destroy: () => form?.removeEventListener('reset', reset) }
	}
</script>

<InputWrapper title={label} key={inputId}>
	<div class="tag-list">
		{#if value?.length}
			<ul
				bind:this={tagsList}
				class="selected-tags"
				role="list"
				aria-label={selectedTagsLabel}
			>
				{#each value as tag, index (index)}
					<li class="tag">
						<span>{optionLabel(tag)}</span>
						<button
							type="button"
							disabled={locked}
							aria-label={removeLabel(optionLabel(tag))}
							onclick={() => remove(index)}
							><span aria-hidden="true">×</span></button
						>
					</li>
				{/each}
			</ul>
		{/if}
		{#each value ?? [] as tag, index (index)}
			{#if name}
				<input type="hidden" {name} value={tag} {disabled} />
			{/if}
		{/each}
		<div class="entry">
			<input
				use:registerReset
				bind:this={input}
				bind:value={draft}
				id={inputId}
				type="text"
				{placeholder}
				{disabled}
				{readonly}
				aria-describedby={describedby}
				aria-invalid={ariaInvalid ??
					(errorMessage || invalidDraft ? true : undefined)}
				role={choices.length ? 'combobox' : undefined}
				autocomplete="off"
				enterkeyhint="done"
				aria-autocomplete={choices.length ? 'list' : undefined}
				aria-expanded={choices.length ? expanded : undefined}
				aria-controls={choices.length ? listId : undefined}
				aria-activedescendant={expanded && activeIndex >= 0
					? `${listId}-${activeIndex}`
					: undefined}
				onfocus={() => {
					focused = true
					dismissed = false
				}}
				onclick={() => {
					dismissed = false
				}}
				onblur={() => {
					focused = false
					activeIndex = -1
				}}
				oninput={() => {
					clearFeedback()
					dismissed = false
					activeIndex = -1
				}}
				onkeydown={keydown}
				onbeforeinput={commitOnMobileAction}
			/>
			<Button appearance="flat" disabled={locked} onclick={() => add()}
				>{addLabel}</Button
			>
		</div>
	</div>
	{#if instructions}
		<p class="help" id={instructionsId}>{instructions}</p>
	{/if}
	{#if errorMessage}
		<p class="error" id={errorId}>{errorMessage}</p>
	{/if}
	<div role="status" aria-atomic="true" id={statusId}>
		{#if duplicate}
			<p class="feedback">{status}</p>
		{:else}
			<ScreenReaderText>{status}</ScreenReaderText>
		{/if}
	</div>
	<div
		bind:this={popup}
		id={listId}
		class="suggestions"
		popover={nativePopover ? 'manual' : undefined}
		hidden={!nativePopover && !expanded}
		role="listbox"
		aria-label={label}
		onbeforetoggle={(event) => {
			expanded = event.newState === 'open'
			if (!expanded) {
				dismissed = true
				activeIndex = -1
			}
		}}
	>
		{#each matches as suggestion, index (suggestion.value)}
			<div
				id={`${listId}-${index}`}
				role="option"
				aria-selected={activeIndex === index}
				tabindex="-1"
				onmousedown={(event) => {
					// Canceling pointerdown suppresses touch clicks in WebKit.
					// Prevent the compatibility mouse event from moving focus instead.
					event.preventDefault()
				}}
				onclick={() => add(suggestion)}
				onkeydown={(event) => {
					if (event.key === 'Enter' || event.key === ' ') {
						event.preventDefault()
						add(suggestion)
					}
				}}
			>
				{suggestion.label}
			</div>
		{/each}
	</div>
</InputWrapper>

<style>
	@property --dui-tag-background-color {
		syntax: '*';
		inherits: true;
	}

	@property --dui-tag-color {
		syntax: '*';
		inherits: true;
	}

	@property --dui-tag-entry-gap {
		syntax: '*';
		inherits: true;
	}

	@property --dui-tag-gap {
		syntax: '*';
		inherits: true;
	}

	@property --dui-tag-min-height {
		syntax: '<length-percentage>';
		inherits: true;
		initial-value: 48px;
	}

	@property --dui-tag-remove-background-color-hover {
		syntax: '*';
		inherits: true;
	}

	.help,
	.error,
	.feedback {
		margin: 0;
		font-family: var(
			--dui-field-font-family,
			var(
				--dui-font-family-interactive,
				'Cascadia Code',
				ui-monospace,
				monospace
			)
		);
	}

	.error {
		color: var(--dui-input-error-color, var(--dui-color-error, #b91c1c));
	}

	.selected-tags {
		display: flex;
		flex-wrap: wrap;
		gap: var(--dui-tag-gap, var(--dui-space-sm, var(--dui-spacing-md, 1rem)));
		list-style: none;
		margin: 0;
		padding: 0;
		min-width: 0;
		max-width: 100%;
	}

	.suggestions {
		z-index: 1;
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 0;
		box-sizing: border-box;
		overflow-y: auto;
		overscroll-behavior: contain;
		border: var(--dui-input-border-width, var(--dui-border-width, 2px)) solid
			var(--dui-input-border-color, var(--dui-color-foreground, #262626));
		background: var(--dui-color-background, #fff);
		color: var(--dui-color-foreground, #262626);
		font-family: var(
			--dui-input-font-family,
			var(
				--dui-font-family-interactive,
				'Cascadia Code',
				ui-monospace,
				monospace
			)
		);
	}

	.suggestions [role='option'] {
		padding: var(--dui-spacing-xs, 0.5rem) var(--dui-spacing-md, 1rem);
		min-height: 44px;
		box-sizing: border-box;
		overflow-wrap: anywhere;
		cursor: pointer;
	}

	.suggestions [role='option']:hover,
	.suggestions [aria-selected='true'] {
		background: var(--dui-color-accent, #94ff47);
		color: var(--dui-color-on-accent, #262626);
	}

	.tag-list {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--dui-tag-gap, var(--dui-space-sm, var(--dui-spacing-md, 1rem)));
		min-width: 0;
	}

	.tag {
		display: flex;
		align-items: stretch;
		flex: 0 1 auto;
		min-width: 0;
		max-width: 100%;
		min-height: var(--dui-tag-min-height, 48px);
		font-family: var(
			--dui-input-font-family,
			var(
				--dui-font-family-interactive,
				'Cascadia Code',
				ui-monospace,
				monospace
			)
		);
		color: var(--dui-tag-color, var(--dui-color-on-accent, #262626));
		background: var(
			--dui-tag-background-color,
			var(--dui-color-accent, #94ff47)
		);
	}

	.tag > span {
		align-self: center;
		padding: var(--dui-spacing-xs, 0.5rem) 0 var(--dui-spacing-xs, 0.5rem)
			var(--dui-spacing-md, 1rem);
		overflow-wrap: anywhere;
		min-width: 0;
	}

	.tag button {
		appearance: none;
		flex: 0 0 auto;
		min-width: 40px;
		padding: var(--dui-spacing-xs, 0.5rem);
		border: 0;
		border-radius: 0;
		font: inherit;
		color: inherit;
		background: transparent;
		cursor: pointer;
	}

	.tag button:hover:not(:disabled) {
		background: var(--dui-tag-remove-background-color-hover, rgb(0 0 0 / 10%));
	}

	.tag button:focus-visible {
		outline: 2px solid
			var(--dui-input-focus-color, var(--dui-color-focus, #262626));
		outline-offset: 4px;
	}

	.tag button:disabled {
		opacity: var(--dui-input-disabled-opacity, 0.5);
		cursor: not-allowed;
	}

	.entry {
		display: flex;
		flex: 1 1 16rem;
		flex-wrap: wrap;
		align-items: stretch;
		gap: var(--dui-tag-entry-gap, var(--dui-spacing-xs, 0.5rem));
		min-width: 0;
		--dui-button-padding: var(--dui-spacing-xs, 0.5rem)
			var(--dui-spacing-sm, 0.75rem);
		--dui-button-min-height: var(--dui-tag-min-height, 48px);
	}

	.entry input {
		flex: 1 1 8rem;
		width: 0;
		min-height: var(--dui-tag-min-height, 48px);
	}

	@media (forced-colors: active) {
		.tag {
			outline: 1px solid CanvasText;
		}
		.tag button:focus-visible {
			outline-color: Highlight;
		}
	}
</style>
