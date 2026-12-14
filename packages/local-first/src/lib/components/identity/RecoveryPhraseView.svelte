<script lang="ts">
	import { onDestroy } from 'svelte'
	import { Button, Dialog, StatusMessage, Textarea } from 'delightful-ui'
	import type { RecoveryPhraseView as RecoveryPhraseViewModel } from '../../contracts/recovery-phrase.js'

	let {
		view,
		onReveal,
		onRetry,
		onHide
	}: {
		view: RecoveryPhraseViewModel
		onReveal: () => void
		onRetry: () => void
		onHide: () => void
	} = $props()

	const instanceId = $props.id()
	const warningId = `${instanceId}-warning`
	const phraseId = `${instanceId}-phrase`
	let warning = $state<HTMLParagraphElement>()
	let returnFocusTarget: HTMLButtonElement | undefined
	const presentation = $derived(view.presentation)

	onDestroy(() => {
		if (view.kind === 'revealed' || view.kind === 'revealing') onHide()
	})
</script>

{#if presentation}
	<p>{presentation.labels.description}</p>

	<Button
		type="button"
		disabled={view.kind === 'unavailable' || view.kind === 'revealing' || view.kind === 'closed'}
		onclick={(event) => {
			returnFocusTarget = event.currentTarget
			if (view.kind === 'failed') onRetry()
			else onReveal()
		}}
	>
		{presentation.revealLabel}
	</Button>

	<StatusMessage
		hidden={!presentation.feedback}
		variant={presentation.feedback?.variant ?? 'info'}
		text={presentation.feedback?.text ?? ''}
	/>

	<Dialog
		heading={presentation.labels.heading}
		aria-describedby={view.kind === 'revealed' ? warningId : undefined}
		open={view.kind === 'revealed'}
		closedby="any"
		oncancel={onHide}
		onbeforetoggle={(event) => {
			if (event.newState === 'closed' && view.kind === 'revealed') onHide()
		}}
		onclose={(event) => {
			if (event.currentTarget.open) return
			if (view.kind === 'revealed') onHide()
			if (returnFocusTarget?.isConnected) returnFocusTarget.focus()
			returnFocusTarget = undefined
		}}
		ontoggle={(event) => {
			if (event.newState === 'open' && view.kind === 'revealed') warning?.focus()
		}}
	>
		{#if view.kind === 'revealed'}
			<div class="recovery-content">
				<p id={warningId} bind:this={warning} tabindex="-1">{presentation.labels.warning}</p>
				<Textarea
					id={phraseId}
					label={presentation.labels.phraseLabel}
					value={view.phrase}
					readonly
					rows={4}
					spellcheck={false}
					autocomplete="off"
					autocapitalize="off"
				/>
				<Button type="button" autofocus onclick={onHide}>{presentation.labels.close}</Button>
			</div>
		{/if}
	</Dialog>
{/if}

<style>
	.recovery-content {
		display: grid;
		gap: var(--dui-space-sm, 1rem);
	}

	.recovery-content p {
		margin: 0;
	}
</style>
