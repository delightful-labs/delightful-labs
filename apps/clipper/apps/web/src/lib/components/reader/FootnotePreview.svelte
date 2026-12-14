<script lang="ts">
	import type { ReaderControlLabels } from '../../machines/reader/experience.js'
	import { Popover } from 'delightful-ui'
	import type { ReaderFootnote } from '../../reader/structure.js'
	let {
		labels,
		id,
		note,
		onfullnote,
		onclose
	}: {
		labels: ReaderControlLabels
		id: string
		note: ReaderFootnote | undefined
		onfullnote: () => void
		onclose: () => void
	} = $props()
</script>

<Popover
	{id}
	role="note"
	tabindex={-1}
	aria-label={labels.note}
	ontoggle={(event) => {
		if (event.newState === 'open') event.currentTarget.focus()
		if (event.newState === 'closed' && !event.currentTarget.matches(':popover-open')) onclose()
	}}
>
	{#if note}<p>{note.text}</p>
		<a href={'#' + note.targetId} onclick={onfullnote}>{labels.openNote}</a>{/if}
</Popover>
