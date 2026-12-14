<script lang="ts">
	import type { ReaderControlLabels } from '../../machines/reader/experience.js'
	import { Button } from 'delightful-ui'
	let {
		labels,
		trashed,
		archived,
		enabled,
		onrestore,
		onarchive
	}: {
		labels: ReaderControlLabels
		trashed: boolean
		archived: boolean
		enabled: boolean
		onrestore: () => void
		onarchive: () => void
	} = $props()
</script>

{#if trashed}<Button appearance="flat" disabled={!enabled} onclick={onrestore}
		>{labels.restore}</Button
	>
{:else if !archived}<Button appearance="flat" disabled={!enabled} onclick={onarchive}
		>{labels.archive}</Button
	>{/if}
