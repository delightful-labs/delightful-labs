<script lang="ts">
	import { Button, Dialog } from 'delightful-ui'
	import { formatSharingAction } from 'delightful-local-first/workspace/sharing/messages'
	import AccountArchiveButton from './AccountArchiveButton.svelte'
	import type { Account } from '#lib/queries.js'
	import { m } from '#lib/paraglide/messages.js'
	import { getLocale } from '#lib/paraglide/runtime.js'
	let {
		account,
		archiveAction,
		canShare,
		open = $bindable(false),
		onArchive,
		onShare
	}: {
		account: Account | undefined
		archiveAction: 'available' | 'archiving' | 'disabled' | 'unavailable' | undefined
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
			<AccountArchiveButton action={archiveAction} onarchive={onArchive} />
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
