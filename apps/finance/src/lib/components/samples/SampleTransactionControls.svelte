<script lang="ts">
	import { Button, Text } from 'delightful-ui'
	let {
		view,
		onadd
	}: {
		view:
			| import('zod').z.output<typeof import('#lib/contracts/worker-forms.js').workerSampleView>
			| undefined
		onadd: () => void
	} = $props()
</script>

{#if view}<div>
		<Button type="button" disabled={view.busy} onclick={onadd}>{view.addLabel}</Button>
		<Text>{view.description}</Text>
		{#if view.message}<Text role="status">{view.message}</Text>{/if}
	</div>{/if}
