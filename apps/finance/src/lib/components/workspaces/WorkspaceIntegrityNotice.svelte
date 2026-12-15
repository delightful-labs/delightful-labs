<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { Button, ScreenReaderText } from 'delightful-ui'
	import type { WorkspaceIntegrityPresentation } from '#lib/machines/workspaces/workspace-integrity-owner.js'
	let {
		view,
		onRetry
	}: {
		view: WorkspaceIntegrityPresentation
		onRetry: () => void
	} = $props()
	const urgent = $derived(view.urgent)
	const message = $derived(view.message)
</script>

<ScreenReaderText role="status">{urgent ? '' : message}</ScreenReaderText>
<ScreenReaderText role="alert">{urgent ? message : ''}</ScreenReaderText>
{#if view.mode !== 'working' && message}
	<p aria-hidden="true">{message}</p>
{/if}
{#if view.canRetry}<Button type="button" onclick={onRetry}>{m['actions.retry']()}</Button>{/if}
