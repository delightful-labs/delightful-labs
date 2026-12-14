<script lang="ts">
	import { Button, Dialog } from 'delightful-ui'
	import AccountArchiveButton from './AccountArchiveButton.svelte'
	import type { Account } from '#lib/queries.js'
	let {
		copy,
		account,
		archiveControl,
		canShare,
		open = $bindable(false),
		onArchive,
		onShare
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			'account' | 'accountRows' | 'actions'
		>

		account: Account | undefined
		archiveControl:
			import('#lib/contracts/worker-accounts.js').WorkerAccountArchiveControl | undefined
		canShare: boolean
		open?: boolean
		onArchive: () => void
		onShare: () => void
	} = $props()
</script>

<Dialog heading={account?.name ?? copy.account} bind:open closedby="any">
	{#if account}
		<section>
			<h3>{copy.actions}</h3>
			<AccountArchiveButton view={archiveControl} onarchive={onArchive} />
			{#if canShare}
				<Button
					type="button"
					onclick={() => {
						open = false
						onShare()
					}}>{copy.accountRows[account.id]?.share}</Button
				>
			{/if}
		</section>
	{/if}
</Dialog>
