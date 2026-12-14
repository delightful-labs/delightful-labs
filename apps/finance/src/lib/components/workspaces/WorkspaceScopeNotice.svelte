<script lang="ts">
	import AppLink from '#lib/components/navigation/AppLink.svelte'
	import { Button, ScreenReaderText } from 'delightful-ui'
	let {
		view,
		onRetry
	}: {
		view:
			| NonNullable<
					import('#lib/contracts/worker-application.js').FinanceWorkerView['workspaceNavigation']
			  >['notice']
			| undefined
		onRetry: () => void
	} = $props()
	const message = $derived(view?.active ? view.message : '')
</script>

<ScreenReaderText role="status">{view?.role === 'alert' ? '' : message}</ScreenReaderText>
<ScreenReaderText role="alert">{view?.role === 'alert' ? message : ''}</ScreenReaderText>
{#if view?.active}<p aria-hidden="true">{message}</p>{/if}
{#if view?.showActions}
	<p><AppLink href="/settings/workspace">{view.selectLabel}</AppLink></p>
	<Button type="button" onclick={onRetry}>{view.retryLabel}</Button>
{/if}
