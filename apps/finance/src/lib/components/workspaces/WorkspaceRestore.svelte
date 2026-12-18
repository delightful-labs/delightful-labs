<script lang="ts">
	import { Button, Dialog, InputText } from 'delightful-ui'
	import { m } from '#lib/paraglide/messages.js'
	import type {
		WorkspaceRestoreView,
		WorkspaceRestoreCommand
	} from '#lib/machines/workspaces/workspace-restore.js'
	type Props = {
		disabled?: boolean
		notice?: boolean
		resume?: boolean
		scope?: string | null
		view: WorkspaceRestoreView
		onrestore: (file: File, password: string) => void
		oncommand: (type: WorkspaceRestoreCommand['type']) => void
	}
	let props: Props = $props()
	let open = $state(false)
	let password = $state('')
	let file = $state<File | undefined>()
	const title = $derived(
		m['actions.restore_subject']({ subject: m['nouns.workspace']({ count: 1 }) })
	)
	const busy = $derived(props.view.busy)
	const scope = $derived(props.scope)
	$effect(() => {
		if (props.notice || props.resume) open = true
	})
	$effect(() => {
		scope
		password = ''
		file = undefined
	})
	function close() {
		password = ''
		file = undefined
		open = false
		props.oncommand('DISMISS')
	}
	$effect(() => {
		if (!props.view.editable) {
			password = ''
		}
	})
	function submit(event: SubmitEvent) {
		event.preventDefault()
		if (file) props.onrestore(file, password)
		password = ''
	}
</script>

{#if !props.notice}
	<Button type="button" disabled={props.disabled} onclick={() => (open = true)}>{title}</Button>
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
		<section
			aria-label={m['actions.restore_subject']({ subject: m['nouns.workspace']({ count: 1 }) })}
		>
			{#if props.view.editable}
				<form onsubmit={submit}>
					<label for="workspace-restore-file">{m['nouns.backup']({ count: 1 })}</label>
					<input
						id="workspace-restore-file"
						type="file"
						disabled={props.disabled}
						accept=".dlf"
						required={!file}
						onchange={(event) => {
							file = event.currentTarget.files?.[0]
							password = ''
							props.oncommand('DISMISS')
						}}
					/>
					{#if file}<p>{file.name}</p>{/if}
					{#if props.view.needsPassword}<InputText
							id="workspace-restore-password"
							type="password"
							disabled={props.disabled}
							label={m['labels.password']()}
							bind:value={password}
							autocomplete="current-password"
							required
						/>{/if}
					<Button type="submit" disabled={props.disabled || !file}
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
				<Button type="button" disabled={props.disabled} onclick={() => props.oncommand('CONFIRM')}
					>{props.view.confirmAction === 'retry'
						? m['actions.retry']()
						: m['actions.create_subject']({
								subject: m['nouns.workspace']({ count: 1 })
							})}</Button
				>
			{/if}
			{#if props.view.canRetryRelease}<Button
					type="button"
					disabled={props.disabled}
					onclick={() => props.oncommand('RETRY_RELEASE')}>{m['actions.retry']()}</Button
				>{/if}
			{#if props.view.canReload}<Button
					type="button"
					disabled={props.disabled}
					onclick={() => props.oncommand('RELOAD')}>{m['actions.retry']()}</Button
				>{/if}
			{#if props.view.canCancel}<Button
					type="button"
					disabled={props.disabled}
					onclick={() => props.oncommand('CANCEL')}>{m['actions.cancel']()}</Button
				>{/if}
			{#if props.view.canOpen}<Button
					type="button"
					disabled={props.disabled}
					onclick={() => props.oncommand('OPEN')}
					>{m['actions.open_subject']({ subject: m['nouns.workspace']({ count: 1 }) })}</Button
				>{/if}
			{#if props.view.message}<p role={props.view.alert ? 'alert' : 'status'}>
					{props.view.messageText}
				</p>{/if}
		</section>
		{#if !busy}<Button type="button" disabled={props.disabled} onclick={close}
				>{m['actions.close']()}</Button
			>{/if}
	{/if}
</Dialog>
