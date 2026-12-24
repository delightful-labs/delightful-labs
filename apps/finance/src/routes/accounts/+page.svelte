<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import AccountList from '#lib/components/accounts/AccountList.svelte'
	import WorkerAccountCreation from '#lib/components/worker/WorkerAccountCreation.svelte'
	const client = getFinanceWorker().client
	const state = fromStore(client.view)

	const navigation = getPageNavigation()
	const balances = $derived(
		state.current.accounts.some((account) => account.balanceMinor === null)
			? null
			: new Map(state.current.accounts.map((account) => [account.id, account.balanceMinor ?? 0n]))
	)
</script>

<svelte:head><title>{m['nouns.account']({ count: 2 })} · {m['app.name']()}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}
		<PageHeader title={m['nouns.account']({ count: 2 })}>
			{#snippet actions()}
				<WorkerAccountCreation view={state.current} onsend={client.accountCreationCommand} />
			{/snippet}
		</PageHeader>
	{/snippet}
	{#if state.current.accountArchive}
		{#key `${state.current.sessionRevision}:${state.current.selection.revision}`}
			<AccountList
				view={state.current.accountArchive}
				{balances}
				onArchive={(id) => client.archiveAccount(id, state.current)}
				canShare={state.current.canOpenSharing}
				renameView={state.current.classification?.forms.renameAccount}
				onRenameCommand={(command) =>
					client.classificationCommand('renameAccount', command, state.current)}
				onShare={(accountId) => client.sharingCommand({ type: 'OPEN', accountId }, state.current)}
			/>
		{/key}
	{/if}
</PageLayout>
