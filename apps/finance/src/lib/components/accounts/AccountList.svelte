<script lang="ts">
	import { Button, Table, StatusMessage } from 'delightful-ui'
	import type { WorkerAccountArchiveView } from '#lib/contracts/worker-accounts.js'
	import AccountArchiveFeedback from './AccountArchiveFeedback.svelte'
	import AccountActionsDialog from './AccountActionsDialog.svelte'
	import { formatSignedMoney } from '#lib/domain/money.js'
	import { getLocale } from '#lib/paraglide/runtime.js'

	let {
		copy,
		view,
		onArchive,
		canShare,
		onShare,
		balances
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'account'
			| 'accountName'
			| 'accountRows'
			| 'accountType'
			| 'accounts'
			| 'accountsEmptyTitle'
			| 'actions'
			| 'calculatedBalance'
			| 'currency'
		>

		view: WorkerAccountArchiveView
		onArchive: (accountId: string) => void
		canShare: boolean
		onShare: (accountId: string) => void
		balances: ReadonlyMap<string, bigint> | null
	} = $props()

	let selectedAccountId = $state<string | null>(null)
	let dialogOpen = $state(false)
	const selectedRow = $derived(
		view.kind === 'ready'
			? view.rows.find((row) => row.account.id === selectedAccountId)
			: undefined
	)
	$effect(() => {
		if (!selectedRow) dialogOpen = false
	})
</script>

{#if view.kind === 'sessionUnavailable'}
	<p role="status">{view.statusText}</p>
{:else if view.kind === 'loading'}
	<StatusMessage variant="loading" text={view.statusText} />
{:else if view.kind === 'selectWorkspace'}
	<p>{view.statusText}</p>
{:else if view.kind === 'loadFailed'}
	<StatusMessage variant="error" text={view.statusText} />
{:else if view.kind === 'ready'}
	<AccountArchiveFeedback feedback={view.feedback} />
	{#if view.rows.length === 0}
		<p>{copy.accountsEmptyTitle}</p>
	{:else}
		<Table caption={copy.accounts}>
			<thead>
				<tr>
					<th scope="col">{copy.accountName}</th>
					<th scope="col">{copy.accountType}</th>
					<th scope="col">{copy.currency}</th>
					<th scope="col">{copy.calculatedBalance}</th>
					<th scope="col">{copy.actions}</th>
				</tr>
			</thead>
			<tbody>
				{#each view.rows as row (row.account.id)}
					{@const account = row.account}
					<tr>
						<td>{account.name}</td>
						<td>
							{copy.accountRows[account.id]?.kindLabel}
						</td>
						<td>{account.currency}</td>
						<td>
							{balances === null
								? '—'
								: formatSignedMoney(balances.get(account.id) ?? 0n, account.currency, getLocale())}
						</td>
						<td>
							<Button
								type="button"
								aria-label={copy.accountRows[account.id]?.manage}
								onclick={() => {
									selectedAccountId = account.id
									dialogOpen = true
								}}
							>
								{copy.accountRows[account.id]?.manage}
							</Button>
						</td>
					</tr>
				{/each}
			</tbody>
		</Table>
		<AccountActionsDialog
			{copy}
			account={selectedRow?.account}
			archiveControl={selectedRow?.control}
			{canShare}
			bind:open={dialogOpen}
			onArchive={() => selectedRow && onArchive(selectedRow.account.id)}
			onShare={() => selectedRow && onShare(selectedRow.account.id)}
		/>
	{/if}
{/if}
