<script lang="ts">
	import { Button, Dialog, InputText, Select } from 'delightful-ui'
	import WorkspaceSelector from './WorkspaceSelector.svelte'
	import { m } from '#lib/paraglide/messages.js'
	import type {
		selectWorkspaceBackup,
		BackupMessage
	} from '#lib/machines/workspaces/workspace-backup.js'
	type Props = {
		notice?: boolean
		resume?: boolean
		scope?: string | null
		workspaces?: readonly { id: string; name: string }[] | undefined
		workspaceId?: string | null
		view: ReturnType<typeof selectWorkspaceBackup>
		ondownload: (workspaceId: string, protection: 'none' | 'password', password: string) => void
		oncancel: () => void
		onreload: () => void
	}
	let props: Props = $props()
	let open = $state(false)
	let targetWorkspaceId = $state<string | null>(null)
	let protection = $state('password')
	let password = $state('')
	const title = $derived(
		m['actions.backup_subject']({ subject: m['nouns.workspace']({ count: 1 }) })
	)
	const busy = $derived(props.view.busy)
	const scope = $derived(props.scope)
	const defaultWorkspaceId = $derived(props.workspaceId ?? null)
	$effect(() => {
		if (props.notice || props.resume) open = true
	})
	$effect(() => {
		scope
		password = ''
		targetWorkspaceId = defaultWorkspaceId
	})
	function close() {
		password = ''
		targetWorkspaceId = defaultWorkspaceId
		open = false
	}
	const messages: Record<Exclude<BackupMessage, undefined>, () => string> = {
		preparing: () => m['status.preparing_subject']({ subject: m['nouns.backup']({ count: 1 }) }),
		downloaded: () => m['status.download_started'](),
		cancelled: () => m['status.cancelled'](),
		permissionDenied: () => m['errors.permission_denied'](),
		dataChanged: () => m['errors.data_changed'](),
		failed: () => m['errors.operation_failed'](),
		password: () => m['forms.enter_subject']({ subject: m['labels.password']() })
	}
	$effect(() => {
		if (!props.view.editable) {
			password = ''
		}
	})
	function submit(event: SubmitEvent) {
		event.preventDefault()
		if (targetWorkspaceId)
			props.ondownload(targetWorkspaceId, protection === 'none' ? 'none' : 'password', password)
		password = ''
	}
</script>

{#if !props.notice}
	<Button type="button" onclick={() => (open = true)}>{title}</Button>
{/if}
<Dialog
	heading={title}
	bind:open
	closedby={busy ? 'none' : 'any'}
	onclose={(event) => {
		// Navigation removes the old dialog; its native close must not dismiss the replacement.
		if (event.currentTarget.isConnected && !event.currentTarget.open) close()
	}}
>
	{#if open}
		{#if !busy && props.workspaces}
			<WorkspaceSelector
				organizations={props.workspaces}
				organizationId={targetWorkspaceId}
				label={m['actions.select_subject']({ subject: m['nouns.workspace']({ count: 1 }) })}
				onchange={(id) => {
					targetWorkspaceId = id
					password = ''
				}}
			/>
		{/if}
		<form onsubmit={submit}>
			<Select
				id="workspace-backup-protection"
				label={m['nouns.backup']({ count: 1 })}
				bind:value={protection}
				disabled={!props.view.editable}
			>
				<option value="password">{m['labels.with_password']()}</option><option value="none"
					>{m['labels.without_password']()}</option
				>
			</Select>
			{#if protection === 'password'}<InputText
					id="workspace-backup-password"
					type="password"
					label={m['labels.password']()}
					bind:value={password}
					autocomplete="new-password"
					disabled={!props.view.editable}
				/>{/if}
			<Button type="submit" disabled={!props.view.canDownload || !targetWorkspaceId}
				>{m['actions.download_subject']({ subject: m['nouns.backup']({ count: 1 }) })}</Button
			>
			{#if props.view.canCancel}<Button type="button" onclick={props.oncancel}
					>{m['actions.cancel']()}</Button
				>{/if}
			{#if props.view.canReload}<Button type="button" onclick={props.onreload}
					>{m['actions.retry']()}</Button
				>{/if}
			{#if props.view.message}<p role={props.view.alert ? 'alert' : 'status'}>
					{messages[props.view.message]()}
				</p>{/if}
		</form>
		{#if !busy}<Button type="button" onclick={close}>{m['actions.close']()}</Button>{/if}
	{/if}
</Dialog>
