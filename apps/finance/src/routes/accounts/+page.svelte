<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker, requireFinanceControls } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import AccountList from '#lib/components/accounts/AccountList.svelte'
	import WorkerAccountCreation from '#lib/components/worker/WorkerAccountCreation.svelte'
	const client = getFinanceWorker().client
	const state = fromStore(client.view)
	const copy = $derived(requireFinanceControls(state.current))
	const navigation = getPageNavigation()
	const balances = $derived(
		state.current.accounts.some((account) => account.balanceMinor === null)
			? null
			: new Map(state.current.accounts.map((account) => [account.id, account.balanceMinor ?? 0n]))
	)
</script>

<svelte:head><title>{copy.accounts} · {copy.appName}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}<PageHeader title={copy.accounts} />{/snippet}
	<WorkerAccountCreation {copy} view={state.current} onsend={client.accountCreationCommand} />
	{#if state.current.accountArchive}
		<AccountList
			{copy}
			view={state.current.accountArchive}
			{balances}
			onArchive={(id) => client.archiveAccount(id, state.current)}
			canShare={state.current.canOpenSharing}
			onShare={(accountId) => client.sharingCommand({ type: 'OPEN', accountId }, state.current)}
		/>
	{/if}
</PageLayout>
