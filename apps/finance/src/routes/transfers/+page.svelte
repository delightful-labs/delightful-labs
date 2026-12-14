<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	const controlView = fromStore(getFinanceWorker().client.view)
</script>

<svelte:head><title>{m['nouns.transfer']({ count: 2 })} · {m['app.name']()}</title></svelte:head>
