<script lang="ts">
	import { fromStore, type Readable } from 'svelte/store'
	import { Button, Dialog, StatusMessage } from 'delightful-ui'
	import { m } from '../../paraglide/messages.js'
	import { getFinanceWorker } from '../../runtime/worker/context.js'
	import WorkerRecovery from './WorkerRecovery.svelte'
	import WorkspaceScopeNotice from '../workspaces/WorkspaceScopeNotice.svelte'
	import AppShell from '../navigation/AppShell.svelte'
	import { setContext, type Snippet } from 'svelte'
	import { queryLinksKey, type QueryLinkContext } from '../../filters/query-links.js'
	import type { FinanceWorkerView, WorkerCommandScope } from '../../contracts/worker-application.js'
	import type {
		WorkerAccountOrderCommand,
		WorkerFormCommand
	} from '../../contracts/worker-forms.js'
	import WorkerAccountCreation from './WorkerAccountCreation.svelte'
	let {
		view,
		children: pageContent,
		notices,
		location: observedLocation,
		footer: hostFooter,
		onRetryWorkspaceNavigation,
		onSelectWorkspace,
		onAccountCreation,
		onAccountOrder,
		onSelectAccount,
		onSelectAllAccounts
	}: {
		onRetryWorkspaceNavigation: () => void
		onSelectAccount: (id: string, checked: boolean, scope: WorkerCommandScope) => void
		onSelectAllAccounts: (checked: boolean, scope: WorkerCommandScope) => void
		children: Snippet<[FinanceWorkerView]>
		notices?: Snippet<[FinanceWorkerView]>
		view: Readable<FinanceWorkerView>
		location: Readable<URL>
		footer?: Snippet | undefined
		onSelectWorkspace: (id: string) => void
		onAccountOrder: (command: WorkerAccountOrderCommand, scope: WorkerCommandScope) => void
		onAccountCreation: (command: WorkerFormCommand, scope: WorkerCommandScope) => void
	} = $props()
	const client = getFinanceWorker().client
	const live = $derived(fromStore(view))
	let signOutRevision = $state<number>()
	function requestSignOut() {
		if (!live.current.auth?.canSignOut) return
		if (live.current.auth.signOutRequiresRecovery) signOutRevision = live.current.sessionRevision
		else client.signOut(live.current.sessionRevision)
	}
	function confirmSignOut() {
		if (signOutRevision !== undefined) client.signOut(signOutRevision)
		signOutRevision = undefined
	}
	const route = $derived(fromStore(observedLocation))
	setContext<QueryLinkContext>(queryLinksKey, {
		get href() {
			return route.current.href
		},
		keys: ['workspace']
	})
	const balances = $derived(
		live.current.accounts.some((account) => account.balanceMinor === null)
			? null
			: new Map(live.current.accounts.map((account) => [account.id, account.balanceMinor ?? 0n]))
	)
</script>

<AppShell
	pathname={route.current.pathname}
	canSignOut={live.current.auth?.canSignOut ?? false}
	signOutBusy={live.current.auth?.signOutBusy ?? false}
	onSignOut={requestSignOut}
	organizations={live.current.workspaces ?? undefined}
	accounts={live.current.accounts}
	accountBalances={balances}
	organizationId={live.current.selection.workspaceId}
	selectedAccountIds={live.current.selectedAccountIds}
	organizationQueries={[
		{
			isLoading: live.current.workspaces === null,
			error: live.current.status === 'failed' ? true : null
		}
	]}
	accountQueries={[
		{
			isLoading: live.current.status === 'starting' || live.current.status === 'loading',
			error: live.current.status === 'failed' ? true : null
		}
	]}
	onOrganizationChange={onSelectWorkspace}
	onAccountChange={(id, checked) =>
		onSelectAccount(id, checked, {
			sessionRevision: live.current.sessionRevision,
			selection: live.current.selection
		})}
	onAllAccountsChange={(checked) =>
		onSelectAllAccounts(checked, {
			sessionRevision: live.current.sessionRevision,
			selection: live.current.selection
		})}
	editingAccountOrder={live.current.accountOrder?.editing ?? false}
	canToggleAccountOrder={live.current.accountOrder?.canToggle ?? false}
	canMoveAccount={(id, direction) =>
		live.current.accountOrder?.moves.find((move) => move.id === id)?.[direction] ?? false}
	onEditAccountOrder={() => onAccountOrder({ type: 'EDIT' }, live.current)}
	onDoneAccountOrder={() => onAccountOrder({ type: 'DONE' }, live.current)}
	onMoveAccount={(id, direction) => onAccountOrder({ type: 'MOVE', id, direction }, live.current)}
>
	{#snippet accountCreation(trigger)}
		<WorkerAccountCreation view={live.current} onsend={onAccountCreation} {trigger} />
	{/snippet}
	{#snippet footer()}{@render hostFooter?.()}{/snippet}
	{#snippet children()}
		<div class="application-page">
			<div class="application-notices">
				{#if live.current.auth?.signOutMessage}
					<StatusMessage
						text={live.current.auth.signOutMessage.text}
						variant={live.current.auth.signOutMessage.variant}
					/>
				{/if}
				{@render notices?.(live.current)}
				<WorkspaceScopeNotice
					view={live.current.workspaceNavigation?.notice}
					onRetry={onRetryWorkspaceNavigation}
				/>
			</div>
			<div class="application-content">
				{#if (live.current.workspaceNavigation && route.current.pathname === '/settings/workspace' && (live.current.workspaceDeletion?.canDelete || live.current.workspaceDeletion?.busy || live.current.workspaceDeletion?.messageKey)) || live.current.workspaceNavigation?.showContent || (live.current.status !== 'ready' && (route.current.pathname === '/login' || route.current.pathname === '/account'))}
					{@render pageContent(live.current)}
				{/if}
			</div>
		</div>
	{/snippet}
</AppShell>

<Dialog
	heading={m['actions.sign_out']()}
	open={signOutRevision !== undefined &&
		signOutRevision === live.current.sessionRevision &&
		(live.current.auth?.canSignOut ?? false) &&
		(live.current.auth?.signOutRequiresRecovery ?? false)}
	closedby="closerequest"
	onclose={() => {
		signOutRevision = undefined
	}}
>
	{#if signOutRevision !== undefined && signOutRevision === live.current.sessionRevision && live.current.auth?.signOutRequiresRecovery}
		<WorkerRecovery binding={client.recovery} />
	{/if}
	<Button type="button" onclick={confirmSignOut}>{m['actions.sign_out']()}</Button>
	<Button
		type="button"
		autofocus
		onclick={() => {
			signOutRevision = undefined
		}}>{m['actions.cancel']()}</Button
	>
</Dialog>

<style>
	.application-page {
		display: flex;
		flex-direction: column;
		block-size: 100%;
		min-block-size: 0;
	}
	.application-notices {
		flex: 0 0 auto;
	}
	.application-content {
		flex: 1 1 0%;
		min-block-size: 0;
	}
</style>
