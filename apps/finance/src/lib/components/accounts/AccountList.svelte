<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { Button, Table, StatusMessage } from 'delightful-ui'
	import type { WorkerAccountArchiveView } from '#lib/contracts/worker-accounts.js'
	import AppLink from '../navigation/AppLink.svelte'
	import { withQueryParams } from '#lib/domain/query-params.js'
	import TableActionContent from '../shared/TableActionContent.svelte'
	import AccountArchiveFeedback from './AccountArchiveFeedback.svelte'
	import AccountActionsDialog from './AccountActionsDialog.svelte'
	import { formatSignedMoney } from '#lib/domain/money.js'
	import { getLocale } from '#lib/paraglide/runtime.js'
	import type { WorkerClassificationForms, WorkerFormCommand } from '#lib/contracts/worker-forms.js'

	let {
		view,
		onArchive,
		canShare,
		renameView,
		onRenameCommand,
		onShare,
		balances
	}: {
		view: WorkerAccountArchiveView
		onArchive: (accountId: string) => void
		canShare: boolean
		renameView?: WorkerClassificationForms['renameAccount'] | undefined
		onRenameCommand?: ((command: WorkerFormCommand) => void) | undefined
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
	function accountKindLabel(kind: import('#lib/domain/account-kind.js').AccountKind) {
		if (kind === 'cash') return m['labels.cash']()
		if (kind === 'bank') return m['accounts.type.bank']()
		return m['accounts.type.card']()
	}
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
		<p>{m['accounts.empty.title']()}</p>
	{:else}
		<Table caption={m['nouns.account']({ count: 2 })}>
			<thead>
				<tr>
					<th scope="col"
						>{m['labels.subject_name']({ subject: m['nouns.account']({ count: 1 }) })}</th
					>
					<th scope="col"
						>{m['labels.subject_type']({ subject: m['nouns.account']({ count: 1 }) })}</th
					>
					<th scope="col">{m['labels.currency']()}</th>
					<th scope="col">{m['labels.calculated_balance']()}</th>
					<th scope="col">{m['labels.actions']()}</th>
				</tr>
			</thead>
			<tbody>
				{#each view.rows as row (row.account.id)}
					{@const account = row.account}
					<tr>
						<td
							><AppLink href={withQueryParams('/', { account: account.id })}>{account.name}</AppLink
							></td
						>
						<td>
							{accountKindLabel(account.kind)}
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
								onclick={() => {
									selectedAccountId = account.id
									onRenameCommand?.({ type: 'RESET' })
									dialogOpen = true
								}}
							>
								<TableActionContent
									action="manage"
									label={m['actions.manage_subject']({ subject: account.name })}
								/>
							</Button>
						</td>
					</tr>
				{/each}
			</tbody>
		</Table>
		<AccountActionsDialog
			account={selectedRow?.account}
			archiveControl={selectedRow?.control}
			canRename={selectedRow?.canRename ?? false}
			{renameView}
			{onRenameCommand}
			{canShare}
			bind:open={dialogOpen}
			onArchive={() => selectedRow && onArchive(selectedRow.account.id)}
			onShare={() => selectedRow && onShare(selectedRow.account.id)}
		/>
	{/if}
{/if}
