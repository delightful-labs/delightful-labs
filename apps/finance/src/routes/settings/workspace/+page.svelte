<script lang="ts">
	import { getLocale } from '#lib/paraglide/runtime.js'
	import { formatSharingAction } from 'delightful-local-first/workspace/sharing/messages'
	import { m } from '#lib/paraglide/messages.js'
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '#lib/components/navigation/page-navigation.js'
	import PageLayout from '#lib/components/navigation/PageLayout.svelte'
	import PageHeader from '#lib/components/navigation/PageHeader.svelte'
	import WorkspaceSelector from '#lib/components/workspaces/WorkspaceSelector.svelte'
	import WorkspaceNameForm from '#lib/components/workspaces/WorkspaceNameForm.svelte'
	import WorkspaceCreation from '#lib/components/workspaces/WorkspaceCreation.svelte'
	import WorkspaceBackup from '#lib/components/workspaces/WorkspaceBackup.svelte'
	import WorkspaceRestore from '#lib/components/workspaces/WorkspaceRestore.svelte'
	import { Heading, Button } from 'delightful-ui'
	import { WorkspaceDeletionDialog } from 'delightful-local-first/workspace'
	const client = getFinanceWorker().client
	const state = fromStore(client.view)

	const navigation = getPageNavigation()
	function fields(type: 'CHANGE' | 'SUBMIT', event: Event) {
		event.preventDefault()
		if (event.currentTarget instanceof HTMLFormElement)
			client.workspaceSettingsCommand(
				{ type, values: Object.fromEntries(new FormData(event.currentTarget)) },
				state.current
			)
	}
	function reset(event: Event) {
		event.preventDefault()
		client.workspaceSettingsCommand({ type: 'RESET' }, state.current)
	}
</script>

<svelte:head><title>{m['nouns.workspace']({ count: 1 })} · {m['app.name']()}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}<PageHeader title={m['nouns.workspace']({ count: 1 })} />{/snippet}
	<WorkspaceSelector
		organizations={state.current.workspaces ?? undefined}
		organizationId={state.current.selection.workspaceId}
		label={m['actions.select_subject']({
			subject: m['nouns.workspace']({ count: 1 })
		})}
		onchange={client.navigateWorkspace}
	/>
	{#if state.current.selection.workspaceId && state.current.workspace}
		<Heading level="h2"
			>{m['labels.subject_settings']({
				subject: m['nouns.workspace']({ count: 1 })
			})}</Heading
		>
		<WorkspaceNameForm
			name={state.current.workspace.row?.name ?? ''}
			defaultCurrency={state.current.workspace.row?.defaultCurrency ?? 'USD'}
			view={state.current.workspace.form}
			onsubmit={(event) => fields('SUBMIT', event)}
			oninput={(event) => fields('CHANGE', event)}
			onreset={reset}
			onRetryReadiness={() =>
				client.workspaceSettingsCommand({ type: 'RETRY_READINESS' }, state.current)}
		/>
		{#if state.current.backup}
			<WorkspaceBackup
				disabled={!state.current.workspaceNavigation}
				resume={state.current.backup.busy}
				workspaces={state.current.workspaces ?? undefined}
				workspaceId={state.current.selection.workspaceId}
				scope={`${state.current.sessionRevision}:${state.current.identityId ?? ''}:${state.current.selection.workspaceId ?? ''}`}
				view={state.current.backup}
				ondownload={(workspaceId, protection, password) =>
					client.startBackup(protection, password, state.current, workspaceId)}
				oncancel={() => client.backupCommand('CANCEL', state.current)}
				onreload={() => client.backupCommand('RELOAD', state.current)}
			/>
		{/if}
	{/if}
	{#if state.current.workspaceRestore}
		<WorkspaceRestore
			disabled={!state.current.workspaceNavigation}
			resume={state.current.workspaceRestore.visibleOutsideSettings}
			scope={`${state.current.sessionRevision}:${state.current.identityId ?? ''}`}
			view={state.current.workspaceRestore}
			onrestore={(file, password) => client.startWorkspaceRestore(file, password, state.current)}
			oncommand={(command) => client.workspaceRestoreCommand(command, state.current)}
		/>
	{/if}
	{#if state.current.canLeaveWorkspace && state.current.selection.workspaceId}
		<Button
			type="button"
			onclick={() => {
				const workspaceId = state.current.selection.workspaceId
				if (workspaceId) client.sharingCommand({ type: 'LEAVE', workspaceId }, state.current)
			}}
			>{formatSharingAction(
				getLocale(),
				'leave',
				state.current.workspace?.row?.name ?? m['nouns.workspace']({ count: 1 })
			)}</Button
		>
	{/if}
	{#if state.current.workspaceDeletion}
		{@const deletion = state.current.workspaceDeletion}
		<WorkspaceDeletionDialog
			scope={`${state.current.sessionRevision}:${state.current.selection.revision}`}
			name={deletion.name}
			canDelete={deletion.canDelete}
			messages={{
				heading: m['actions.delete_subject']({ subject: m['nouns.workspace']({ count: 1 }) }),
				confirmation: (name) => m['status.confirm_delete_name']({ name }),
				cancel: m['actions.cancel']()
			}}
			onDelete={() => client.deleteWorkspace(state.current)}
		/>
		<div role="status">
			{deletion.priority === 'status' && deletion.messageKey
				? m[deletion.messageKey]({
						subject: m['nouns.workspace']({ count: 1 }),
						name: deletion.messageName
					})
				: ''}
		</div>
		<div role="alert">
			{deletion.priority === 'alert' && deletion.messageKey
				? m[deletion.messageKey]({
						subject: m['nouns.workspace']({ count: 1 }),
						name: deletion.messageName
					})
				: ''}
		</div>
		{#if deletion.canRetryNavigation}
			<Button onclick={() => client.retryDeleteNavigation(state.current)}
				>{m['actions.retry']()}</Button
			>
		{/if}
	{/if}
	<WorkspaceCreation />
</PageLayout>
