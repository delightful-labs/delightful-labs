<script lang="ts" generics="Role, Message">
	import { onDestroy, type Snippet } from 'svelte'
	import { Button, Dialog, InputText, StatusMessage } from 'delightful-ui'
	import type { SharingView as SharingViewModel } from '../../contracts/workspace-sharing.js'
	import type { SharingLabels } from '../../localization/sharing.js'
	let {
		view,
		heading,
		labels,
		feedback,
		manualLink,
		controls,
		reviewDetails,
		additionalActions,
		onIssue,
		onAccept,
		onCopy,
		onCheckStatus,
		onClose
	}: {
		view: SharingViewModel<Role, Message>
		heading: string
		labels: SharingLabels
		feedback?: { text: string; variant: 'info' | 'loading' | 'success' | 'error' } | undefined
		/** A transient Window-only manual-copy value. Never admit it to an app worker view. */
		manualLink?: string | null
		controls?: Snippet
		reviewDetails?: Snippet
		additionalActions?: Snippet
		onIssue: () => void
		onAccept: () => void
		onCopy: () => void
		onCheckStatus: () => void
		onClose: () => void
	} = $props()
	let focusHeading = $state<HTMLSpanElement>()
	const focusStep = $derived.by(() => {
		if (view.review) return `review:${view.review.target.scopeId}`
		if (view.issued) return `issued:${view.issued.invitationId}`
		if (view.canCheckStatus) return 'status'
		if (view.accepted) return 'accepted'
		return ''
	})
	const open = $derived(view.open)
	$effect(() => {
		if (open && focusStep) focusHeading?.focus()
	})
	function focusManualLink(element: Element) {
		if (element instanceof HTMLInputElement) element.focus()
	}
	onDestroy(() => onClose())
</script>

{#snippet headingContent()}<span bind:this={focusHeading} tabindex="-1">{heading}</span>{/snippet}

<Dialog
	heading={headingContent}
	open={view.open}
	closedby="any"
	oncancel={onClose}
	onbeforetoggle={(event) => {
		if (event.newState === 'closed' && view?.open) onClose()
	}}
	onclose={(event) => {
		if (!event.currentTarget.open && view?.open) onClose()
	}}
>
	<div class="sharing-content" aria-busy={view.busy}>
		{#if view.canIssue}
			{@render controls?.()}
			<Button type="button" onclick={onIssue}>{labels.share}</Button>
		{/if}
		{#if view.review}{@render reviewDetails?.()}{/if}
		{#if view.canAccept}<Button type="button" onclick={onAccept}>{labels.accept}</Button>{/if}
		{#if view.issued}<p>{labels.linkInstructions}</p>{/if}
		{#if manualLink && view.issued}
			<InputText
				{@attach focusManualLink}
				label={labels.link}
				value={manualLink}
				readonly
				autocomplete="off"
				spellcheck={false}
				onfocus={(event) => event.currentTarget.select()}
			/>
		{/if}
		{#if view.canCopy}<Button type="button" onclick={onCopy}>{labels.copy}</Button>{/if}
		{#if view.canCheckStatus}<Button type="button" onclick={onCheckStatus}>{labels.check}</Button
			>{/if}
		<StatusMessage text={feedback?.text ?? ''} variant={feedback?.variant ?? 'info'} />
		{@render additionalActions?.()}
		<Button type="button" onclick={onClose}>{labels.close}</Button>
	</div>
</Dialog>

<style>
	.sharing-content {
		display: grid;
		gap: var(--dui-space-sm, 1rem);
	}
</style>
