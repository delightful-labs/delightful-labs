<script lang="ts" generics="Result, Reason">
	import { Button } from 'delightful-ui'
	import type { ScopedFormView } from '../../contracts/scoped-form.js'
	let {
		retryLabel,
		view,
		section = 'all',
		onRetryReadiness
	}: {
		retryLabel: string
		view: ScopedFormView<Result, Reason>
		section?: 'all' | 'readiness' | 'result'
		onRetryReadiness?: (() => void) | undefined
	} = $props()
	const feedback = $derived(
		(view.feedbackMessages ?? []).filter(
			(message) => section === 'all' || message.section === section
		)
	)
</script>

{#each feedback as message}
	{#if message.role === 'alert'}
		<div role="alert">
			{#if 'paragraphs' in message}
				{#each message.paragraphs as text}<p>{text}</p>{/each}
			{:else}<p>{message.text}</p>{/if}
		</div>
	{:else}
		<p role={message.role}>{message.text}</p>
	{/if}
{/each}
{#if section !== 'result' && view.canRetryReadiness && onRetryReadiness}
	<Button type="button" onclick={onRetryReadiness}>{retryLabel}</Button>
{/if}
