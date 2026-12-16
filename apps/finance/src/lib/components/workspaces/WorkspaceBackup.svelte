<script lang="ts">
	import { Button, Dialog, InputText, Select } from 'delightful-ui'
	import WorkspaceSelector from './WorkspaceSelector.svelte'
	import { m } from '#lib/paraglide/messages.js'
	import type {
		selectWorkspaceBackup,
		BackupMessage
	} from '#lib/machines/workspaces/workspace-backup.js'
	import type {
		WorkspaceRestoreView,
		WorkspaceRestoreCommand
	} from '#lib/machines/workspaces/workspace-restore.js'
	type Props = {
		notice?: boolean
		resume?: boolean
		scope?: string | null
	} & (
		| {
				kind: 'download'
				workspaces?: readonly { id: string; name: string }[] | undefined
				workspaceId?: string | null
				view: ReturnType<typeof selectWorkspaceBackup>
				ondownload: (workspaceId: string, protection: 'none' | 'password', password: string) => void
				oncancel: () => void
				onreload: () => void
		  }
		| {
				kind: 'restore'
				view: WorkspaceRestoreView
				onrestore: (file: File, password: string) => void
				oncommand: (type: WorkspaceRestoreCommand['type']) => void
		  }
	)
	let props: Props = $props()
	let open = $state(false)
	const title = $derived(
		props.kind === 'download'
			? m['actions.backup_subject']({ subject: m['nouns.workspace']({ count: 1 }) })
			: m['actions.restore_subject']({ subject: m['nouns.workspace']({ count: 1 }) })
	)
	const busy = $derived(props.view.busy)
	const scope = $derived(props.scope)
	const defaultWorkspaceId = $derived(
		props.kind === 'download' ? (props.workspaceId ?? null) : null
	)
	$effect(() => {
		if (props.notice || props.resume) open = true
	})
	$effect(() => {
		scope
		password = ''
		file = undefined
		targetWorkspaceId = defaultWorkspaceId
	})
	function close() {
		password = ''
		file = undefined
		targetWorkspaceId = defaultWorkspaceId
		open = false
		if (props.kind === 'restore') props.oncommand('DISMISS')
	}
	let targetWorkspaceId = $state<string | null>(null)
	let protection = $state('password'),
		password = $state(''),
		file = $state<File | undefined>()
	const messages: Record<
		Exclude<BackupMessage, undefined> | 'restoring' | 'done' | 'conflict',
		() => string
	> = {
		preparing: () => m['status.preparing_subject']({ subject: m['nouns.backup']({ count: 1 }) }),
		restoring: () => m['status.restoring_subject']({ subject: m['nouns.workspace']({ count: 1 }) }),
		done: () => m['status.done'](),
		conflict: () => m['errors.data_changed'](),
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
		if (props.kind === 'download' && targetWorkspaceId)
			props.ondownload(targetWorkspaceId, protection === 'none' ? 'none' : 'password', password)
		else if (props.kind === 'restore' && file) props.onrestore(file, password)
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
		{#if props.kind === 'download'}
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
		{:else}
			<section
				aria-label={m['actions.restore_subject']({ subject: m['nouns.workspace']({ count: 1 }) })}
			>
				{#if props.view.editable}
					<form onsubmit={submit}>
						<label for="workspace-restore-file">{m['nouns.backup']({ count: 1 })}</label>
						<input
							id="workspace-restore-file"
							type="file"
							accept=".dlf"
							required={!file}
							onchange={(event) => {
								file = event.currentTarget.files?.[0]
								password = ''
								if (props.kind === 'restore') props.oncommand('DISMISS')
							}}
						/>
						{#if file}<p>{file.name}</p>{/if}
						{#if props.view.needsPassword}<InputText
								id="workspace-restore-password"
								type="password"
								label={m['labels.password']()}
								bind:value={password}
								autocomplete="current-password"
								required
							/>{/if}
						<Button type="submit" disabled={!file}
							>{m['actions.restore_subject']({
								subject: m['nouns.workspace']({ count: 1 })
							})}</Button
						>
					</form>
				{/if}
				{#if props.view.canConfirm}
					<p>
						{m['labels.subject_name']({ subject: m['nouns.workspace']({ count: 1 }) })}: {props.view
							.workspaceName}
					</p>
					<Button
						type="button"
						onclick={() => props.kind === 'restore' && props.oncommand('CONFIRM')}
						>{props.view.confirmAction === 'retry'
							? m['actions.retry']()
							: m['actions.create_subject']({
									subject: m['nouns.workspace']({ count: 1 })
								})}</Button
					>
				{/if}
				{#if props.view.canRetryRelease}<Button
						type="button"
						onclick={() => props.kind === 'restore' && props.oncommand('RETRY_RELEASE')}
						>{m['actions.retry']()}</Button
					>{/if}
				{#if props.view.canReload}<Button
						type="button"
						onclick={() => props.kind === 'restore' && props.oncommand('RELOAD')}
						>{m['actions.retry']()}</Button
					>{/if}
				{#if props.view.canCancel}<Button
						type="button"
						onclick={() => props.kind === 'restore' && props.oncommand('CANCEL')}
						>{m['actions.cancel']()}</Button
					>{/if}
				{#if props.view.canOpen}<Button
						type="button"
						onclick={() => props.kind === 'restore' && props.oncommand('OPEN')}
						>{m['actions.open_subject']({ subject: m['nouns.workspace']({ count: 1 }) })}</Button
					>{/if}
				{#if props.view.message}<p role={props.view.alert ? 'alert' : 'status'}>
						{messages[props.view.message]()}
					</p>{/if}
			</section>
		{/if}

		{#if !busy}<Button type="button" onclick={close}>{m['actions.close']()}</Button>{/if}
	{/if}
</Dialog>
