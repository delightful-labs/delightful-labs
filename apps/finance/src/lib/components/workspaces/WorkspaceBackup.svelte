<script lang="ts">
	import { Button, Heading, InputText, Select } from 'delightful-ui'
	import type { selectWorkspaceBackup } from '#lib/machines/workspaces/workspace-backup.js'
	import type {
		WorkspaceRestoreView,
		WorkspaceRestoreCommand
	} from '#lib/machines/workspaces/workspace-restore.js'
	type Props = {
		disabled?: boolean
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'backup'
			| 'cancel'
			| 'close'
			| 'createWorkspace'
			| 'downloadBackup'
			| 'openWorkspace'
			| 'password'
			| 'restoreWorkspace'
			| 'retry'
			| 'withPassword'
			| 'withoutPassword'
			| 'workspaceName'
		>
	} & (
		| {
				kind: 'download'
				view: ReturnType<typeof selectWorkspaceBackup>
				ondownload: (protection: 'none' | 'password', password: string) => void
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
	const copy = $derived(props.copy)
	let protection = $state('password'),
		password = $state(''),
		file = $state<File | undefined>()
	$effect(() => {
		if (!props.view.editable) {
			password = ''
			file = undefined
		}
	})
	function submit(event: SubmitEvent) {
		event.preventDefault()
		if (props.disabled) return
		if (props.kind === 'download')
			props.ondownload(protection === 'none' ? 'none' : 'password', password)
		else if (file) props.onrestore(file, password)
		password = ''
	}
</script>

{#if props.kind === 'download'}
	<Heading level="h2">{copy.backup}</Heading>
	<form onsubmit={submit}>
		<Select
			id="workspace-backup-protection"
			label={copy.backup}
			bind:value={protection}
			disabled={props.disabled || !props.view.editable}
		>
			<option value="password">{copy.withPassword}</option><option value="none"
				>{copy.withoutPassword}</option
			>
		</Select>
		{#if protection === 'password'}<InputText
				id="workspace-backup-password"
				type="password"
				label={copy.password}
				bind:value={password}
				autocomplete="new-password"
				disabled={props.disabled || !props.view.editable}
			/>{/if}
		<Button type="submit" disabled={props.disabled || !props.view.canDownload}
			>{copy.downloadBackup}</Button
		>
		{#if props.view.canCancel}<Button
				type="button"
				disabled={props.disabled}
				onclick={props.oncancel}>{copy.cancel}</Button
			>{/if}
		{#if props.view.canReload}<Button
				type="button"
				disabled={props.disabled}
				onclick={props.onreload}>{copy.retry}</Button
			>{/if}
		{#if props.view.message}<p role={props.view.alert ? 'alert' : 'status'}>
				{props.view.messageText}
			</p>{/if}
	</form>
{:else}
	<section aria-label={copy.restoreWorkspace}>
		<Heading level="h2">{copy.restoreWorkspace}</Heading>
		{#if props.view.editable}
			<form onsubmit={submit}>
				<label for="workspace-restore-file">{copy.backup}</label>
				<input
					id="workspace-restore-file"
					type="file"
					disabled={props.disabled}
					accept=".dlf"
					required
					onchange={(event) => {
						file = event.currentTarget.files?.[0]
					}}
				/>
				<InputText
					id="workspace-restore-password"
					type="password"
					label={copy.password}
					bind:value={password}
					autocomplete="current-password"
					disabled={props.disabled}
				/>
				<Button type="submit" disabled={props.disabled || !file}>{copy.restoreWorkspace}</Button>
			</form>
		{/if}
		{#if props.view.canConfirm}
			<p>
				{copy.workspaceName}: {props.view.workspaceName}
			</p>
			<Button
				type="button"
				disabled={props.disabled}
				onclick={() => props.kind === 'restore' && props.oncommand('CONFIRM')}
				>{props.view.confirmAction === 'retry' ? copy.retry : copy.createWorkspace}</Button
			>
		{/if}
		{#if props.view.canRetryRelease}<Button
				type="button"
				disabled={props.disabled}
				onclick={() => props.kind === 'restore' && props.oncommand('RETRY_RELEASE')}
				>{copy.retry}</Button
			>{/if}
		{#if props.view.canReload}<Button
				type="button"
				disabled={props.disabled}
				onclick={() => props.kind === 'restore' && props.oncommand('RELOAD')}>{copy.retry}</Button
			>{/if}
		{#if props.view.canCancel}<Button
				type="button"
				disabled={props.disabled}
				onclick={() => props.kind === 'restore' && props.oncommand('CANCEL')}>{copy.cancel}</Button
			>{/if}
		{#if props.view.canOpen}<Button
				type="button"
				disabled={props.disabled}
				onclick={() => props.kind === 'restore' && props.oncommand('OPEN')}
				>{copy.openWorkspace}</Button
			>{/if}
		{#if !props.view.busy && props.view.visibleOutsideSettings}<Button
				type="button"
				disabled={props.disabled}
				onclick={() => props.kind === 'restore' && props.oncommand('DISMISS')}>{copy.close}</Button
			>{/if}
		{#if props.view.message}<p role={props.view.alert ? 'alert' : 'status'}>
				{props.view.messageText}
			</p>{/if}
	</section>
{/if}
