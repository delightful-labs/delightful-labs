<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import type { TransactionKind } from '#lib/domain/transaction-kind.js'
	import { Button, Text } from 'delightful-ui'
	let {
		kind,
		view,
		onadd
	}: {
		kind: TransactionKind
		view:
			| import('zod').z.output<typeof import('#lib/contracts/worker-forms.js').workerSampleView>
			| undefined
		onadd: () => void
	} = $props()
</script>

<div>
	<Button type="button" disabled={!view || view.busy} onclick={onadd}
		>{m['actions.add_sample_count_kind_subjects']({
			count: 25,
			kind: kind === 'income' ? m['nouns.income']({ count: 1 }) : m['nouns.expense']({ count: 1 }),
			subjects: m['nouns.transaction']({ count: 25 })
		})}</Button
	>
	<Text>{m['transactions.samples.description']()}</Text>
	{#if view?.message}<Text role="status">{view.message}</Text>{/if}
</div>
