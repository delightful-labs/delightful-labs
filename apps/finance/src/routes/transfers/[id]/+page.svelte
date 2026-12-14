<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)
</script>

<svelte:head
	><title
		>{m['labels.subject_details']({
			subject: m['nouns.transfer']({ count: 1 })
		})} · {m['app.name']()}</title
	></svelte:head
>
