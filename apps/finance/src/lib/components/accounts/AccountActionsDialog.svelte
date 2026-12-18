<script lang="ts">
	import { getLocale } from '#lib/paraglide/runtime.js'
	import { formatSharingAction } from 'delightful-local-first/workspace/sharing/messages'
	import { m } from '#lib/paraglide/messages.js'
	import { Button, Dialog } from 'delightful-ui'
	import AccountArchiveButton from './AccountArchiveButton.svelte'
	import type { Account } from '#lib/queries.js'
	let {
		account,
		archiveControl,
		canShare,
		open = $bindable(false),
		onArchive,
		onShare
	}: {
		account: Account | undefined
		archiveControl:
			import('#lib/contracts/worker-accounts.js').WorkerAccountArchiveControl | undefined
		canShare: boolean
		open?: boolean
		onArchive: () => void
		onShare: () => void
	} = $props()
</script>

<Dialog heading={account?.name ?? m['nouns.account']({ count: 1 })} bind:open closedby="any">
	{#if account}
		<section>
			<h3>{m['labels.actions']()}</h3>
			<AccountArchiveButton view={archiveControl} onarchive={onArchive} />
			{#if canShare}
				<Button
					type="button"
					onclick={() => {
						open = false
						onShare()
					}}>{formatSharingAction(getLocale(), 'share', account.name)}</Button
				>
			{/if}
		</section>
	{/if}
</Dialog>
