<script lang="ts">
	import { Button, Checkbox } from 'delightful-ui'
	import type { Account } from '../../queries.js'
	import Icon from '../navigation/AppIcon.svelte'
	import ExpensesIcon from 'tdesign-icons-svg/src/arrow-up.svg?component'
	import IncomeIcon from 'tdesign-icons-svg/src/arrow-down.svg?component'
	import { formatSignedMoney } from '../../domain/money.js'
	import { getLocale } from '../../paraglide/runtime.js'
	let {
		copy,
		accounts,
		accountBalances = null,
		selectedAccountIds,
		onAccountChange,
		onAllAccountsChange,
		ordering
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'accountRows'
			| 'allAccounts'
			| 'calculatedBalance'
			| 'editOrder'
			| 'filterAccounts'
			| 'statusDone'
		>

		accounts: readonly Pick<Account, 'id' | 'name' | 'currency'>[]
		accountBalances?: ReadonlyMap<string, bigint> | null
		selectedAccountIds: readonly string[] | null
		onAccountChange: (accountId: string, checked: boolean) => void
		onAllAccountsChange: (checked: boolean) => void
		ordering?:
			| {
					editing: boolean
					canToggle: boolean
					canMove: (id: string, direction: 'up' | 'down') => boolean
					onMove: (id: string, direction: 'up' | 'down') => void
					onEdit: () => void
					onDone: () => void
			  }
			| undefined
	} = $props()
</script>

<fieldset class="account-filters">
	<legend>{copy.filterAccounts}</legend>
	<ul>
		<li class="account-filter">
			<Checkbox
				name="accountIds"
				value="all"
				checked={selectedAccountIds === null ||
					accounts.every((account) => selectedAccountIds?.includes(account.id))}
				label={copy.allAccounts}
				onchange={(event) => onAllAccountsChange(event.currentTarget.checked)}
			/>
		</li>
		{#each accounts as account (account.id)}
			<li class="account-filter">
				<Checkbox
					name="accountIds"
					value={account.id}
					checked={selectedAccountIds === null || selectedAccountIds.includes(account.id)}
					label={account.name}
					onchange={(event) => onAccountChange(account.id, event.currentTarget.checked)}
				/>
				<span class="account-balance" title={copy.calculatedBalance}>
					{accountBalances === null
						? '—'
						: formatSignedMoney(
								accountBalances.get(account.id) ?? 0n,
								account.currency,
								getLocale()
							)}
				</span>
				{#if ordering?.editing}
					<span class="account-order-controls">
						<Button
							type="button"
							appearance="flat"
							disabled={!ordering?.canMove(account.id, 'up')}
							aria-label={copy.accountRows[account.id]?.moveUp}
							onclick={() => ordering?.onMove(account.id, 'up')}
							><Icon icon={ExpensesIcon} style="width: 1rem; height: 1rem;" /></Button
						>
						<Button
							type="button"
							appearance="flat"
							disabled={!ordering?.canMove(account.id, 'down')}
							aria-label={copy.accountRows[account.id]?.moveDown}
							onclick={() => ordering?.onMove(account.id, 'down')}
							><Icon icon={IncomeIcon} style="width: 1rem; height: 1rem;" /></Button
						>
					</span>
				{/if}
			</li>
		{/each}
	</ul>
</fieldset>
{#if ordering?.canToggle}
	<Button
		type="button"
		appearance="flat"
		aria-pressed={ordering.editing}
		onclick={ordering.editing ? ordering.onDone : ordering.onEdit}
		>{ordering.editing ? copy.statusDone : copy.editOrder}</Button
	>
{/if}

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.account-filters {
		margin: 0;
		padding: 0;
		border: 0;
		min-inline-size: 0;
	}

	legend {
		font-size: var(--dui-font-size-sm, 0.875rem);
	}

	.account-filter {
		display: flex;
		align-items: center;
		gap: var(--dui-space-xs, 0.5rem);
	}

	.account-balance {
		font-size: var(--dui-font-size-xs, 0.75rem);
	}

	.account-order-controls {
		margin-inline-start: auto;
		display: flex;
	}
</style>
