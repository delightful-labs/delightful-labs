<script lang="ts">
	import { getLocale } from '#lib/paraglide/runtime.js'
	import { formatSharingAction } from 'delightful-local-first/workspace/sharing/messages'
	import { m } from '#lib/paraglide/messages.js'
	import { Button, Dialog, InputText } from 'delightful-ui'
	import FormContent from '../forms/FormContent.svelte'
	import FormFeedback from '../forms/FormFeedback.svelte'
	import type { WorkerClassificationForms, WorkerFormCommand } from '#lib/contracts/worker-forms.js'
	import AccountArchiveButton from './AccountArchiveButton.svelte'
	import type { Account } from '#lib/queries.js'
	import { untrack } from 'svelte'
	let {
		account,
		archiveControl,
		canShare,
		canRename = false,
		renameView,
		onRenameCommand,
		open = $bindable(false),
		onArchive,
		onShare
	}: {
		account: Account | undefined
		archiveControl:
			import('#lib/contracts/worker-accounts.js').WorkerAccountArchiveControl | undefined
		canShare: boolean
		canRename?: boolean
		renameView?: WorkerClassificationForms['renameAccount'] | undefined
		onRenameCommand?: ((command: WorkerFormCommand) => void) | undefined
		open?: boolean
		onArchive: () => void
		onShare: () => void
	} = $props()
	const formId = $props.id()
	const draftAccountId = $derived(account?.id)
	let draftName = $state('')
	$effect(() => {
		if (open && draftAccountId) draftName = untrack(() => account?.name ?? '')
	})
	function renameCommand(event: Event, type: 'CHANGE' | 'SUBMIT') {
		if (type === 'SUBMIT') event.preventDefault()
		const form = event.currentTarget
		if (form instanceof HTMLFormElement)
			onRenameCommand?.({ type, values: Object.fromEntries(new FormData(form)) })
	}
</script>

<Dialog
	heading={account?.name ?? m['nouns.account']({ count: 1 })}
	bind:open
	closedby="any"
	onclose={() => onRenameCommand?.({ type: 'CANCEL' })}
>
	{#if account}
		{#if open && canRename && renameView}
			<FormContent
				view={renameView}
				onsubmit={(event) => renameCommand(event, 'SUBMIT')}
				oninput={(event) => renameCommand(event, 'CHANGE')}
				onreset={(event) => {
					event.preventDefault()
					onRenameCommand?.({ type: 'RESET' })
				}}
			>
				{#snippet fields(form)}
					<input type="hidden" name="accountId" value={account.id} />
					<input type="hidden" name="organizationId" value={account.organizationId} />
					<InputText
						id={`${formId}-name`}
						name="name"
						label={m['labels.subject_name']({ subject: m['nouns.account']({ count: 1 }) })}
						bind:value={draftName}
						required
						disabled={!form.fieldsEditable}
					/>
				{/snippet}
				{#snippet controls(form)}
					<Button type="submit" disabled={!form.canSubmit}>{m['actions.save']()}</Button>
				{/snippet}
				{#snippet feedback()}
					<FormFeedback view={renameView} section="all" />
				{/snippet}
			</FormContent>
		{/if}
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
