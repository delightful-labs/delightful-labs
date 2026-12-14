<script lang="ts">
	import { Button } from 'delightful-ui'

	let {
		copy,
		notice,
		onDismiss
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			'dismiss' | 'syncMutationRejected'
		>
		notice: boolean
		onDismiss: () => void
	} = $props()
</script>

<p role="status" aria-live="polite" aria-atomic="true">
	{#if notice}
		{copy.syncMutationRejected}
		<Button type="button" onclick={onDismiss}>{copy.dismiss}</Button>
	{/if}
</p>

<style>
	p {
		margin: 0;
	}
</style>
