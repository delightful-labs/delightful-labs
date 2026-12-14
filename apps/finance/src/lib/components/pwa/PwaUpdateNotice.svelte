<script lang="ts">
	import { Button } from 'delightful-ui'
	import type { PwaUpdatePresentation } from '#lib/machines/pwa/pwa-update.js'
	let {
		view,
		laterLabel,
		onUpdate,
		onLater
	}: {
		view: PwaUpdatePresentation | undefined
		laterLabel: string
		onUpdate: () => void
		onLater: () => void
	} = $props()
</script>

<div>
	<p role="status">{view?.visible ? view.message : ''}</p>
	{#if view?.visible}
		<Button disabled={view.busy} onclick={onUpdate}>{view.actionLabel}</Button>
		{#if view.canLater}<Button onclick={onLater}>{laterLabel}</Button>{/if}
	{/if}
</div>

<style>
	p {
		margin: 0;
	}
</style>
