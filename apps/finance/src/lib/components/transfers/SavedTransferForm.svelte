<script lang="ts">
	import type { Account, TransactionRow } from '#lib/queries.js'
	import TransactionFields from '../transactions/TransactionFields.svelte'
	import { m } from '#lib/paraglide/messages.js'
	import AppLink from '../navigation/AppLink.svelte'
	let {
		expense,
		income,
		accounts,
		expenseEditHref,
		incomeEditHref,
		editing = false
	}: {
		expense: Pick<
			TransactionRow,
			'id' | 'accountId' | 'amountMinor' | 'currency' | 'bookedOn' | 'description'
		>
		income: Pick<
			TransactionRow,
			'id' | 'accountId' | 'amountMinor' | 'currency' | 'bookedOn' | 'description'
		>
		expenseEditHref: string
		incomeEditHref: string
		editing?: boolean
		accounts: readonly Pick<Account, 'id' | 'name' | 'currency'>[]
	} = $props()
	const id = $props.id()
</script>

<nav aria-label={m['labels.subject_details']({ subject: m['nouns.transfer']({ count: 1 }) })}>
	<AppLink href={expenseEditHref}
		>{m['actions.edit_subject']({ subject: m['nouns.expense']({ count: 1 }) })}</AppLink
	>
	<AppLink href={incomeEditHref}
		>{m['actions.edit_subject']({ subject: m['nouns.income']({ count: 1 }) })}</AppLink
	>
</nav>
{#if !editing}
	<form onsubmit={(event) => event.preventDefault()}>
		{#each [{ row: expense, source: true, path: '/expenses' }, { row: income, source: false, path: '/income' }] as side (side.row.id)}
			<TransactionFields
				{accounts}
				initialTransaction={side.row}
				selectedAccountId={side.row.accountId}
				idPrefix={`${id}-${side.row.id}`}
				disabled
				hideEmptyDescription
				accountLabel={side.source
					? m['transfers.source_subject']({ subject: m['nouns.account']({ count: 1 }) })
					: m['transfers.destination_subject']({ subject: m['nouns.account']({ count: 1 }) })}
				amountLabel={side.source
					? m['transfers.source_subject']({ subject: m['labels.amount']() })
					: m['transfers.destination_subject']({ subject: m['labels.amount']() })}
				dateLabel={side.source
					? m['transfers.source_subject']({ subject: m['nouns.date']({ count: 1 }) })
					: m['transfers.destination_subject']({ subject: m['nouns.date']({ count: 1 }) })}
			/>
			<AppLink href={`${side.path}/${encodeURIComponent(side.row.id)}`}
				>{m['labels.subject_details']({
					subject: side.source ? m['nouns.expense']({ count: 1 }) : m['nouns.income']({ count: 1 })
				})}</AppLink
			>
		{/each}
	</form>
{/if}

<style>
	nav,
	form {
		display: grid;
		gap: var(--dui-spacing-md);
	}
</style>
