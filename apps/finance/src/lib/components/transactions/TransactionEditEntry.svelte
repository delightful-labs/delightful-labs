<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '../navigation/page-navigation.js'
	import PageLayout from '../navigation/PageLayout.svelte'
	import PageHeader from '../navigation/PageHeader.svelte'
	import FormFeedback from '../forms/FormFeedback.svelte'
	import TransactionCategoryCreation from './TransactionCategoryCreation.svelte'
	import TransactionDetails from './TransactionDetails.svelte'
	import TransactionForm from './TransactionForm.svelte'
	import TransactionAttachments, { type AttachmentImage } from './TransactionAttachments.svelte'
	import TransactionDeleteActions from './TransactionDeleteActions.svelte'
	import InternalTransferDeleteActions from '../transfers/InternalTransferDeleteActions.svelte'
	import { StatusMessage } from 'delightful-ui'
	import { transactionPages } from '#lib/domain/transaction-kind.js'
	import { m } from '#lib/paraglide/messages.js'
	import type { WorkerFormCommand } from '#lib/contracts/worker-forms.js'
	import type { WorkerTransferEditCommand } from '#lib/contracts/worker-transfers.js'
	import type { WorkerTransactionImageCommand } from '#lib/contracts/worker-images.js'
	let { embedded = false, returnHref }: { embedded?: boolean; returnHref?: string } = $props()
	const { client } = getFinanceWorker()
	const liveView = fromStore(client.view)
	const location = fromStore(client.location)
	const backHref = $derived(
		returnHref ??
			`${transactionPages[liveView.current.transactionKind].path}${location.current.search}`
	)
	const navigation = getPageNavigation()
	const entry = $derived(liveView.current.transactionEdit)
	const transfer = $derived(liveView.current.transferEdit)
	const details = $derived(liveView.current.transactionDetails)
	const scope = $derived(
		`${liveView.current.sessionRevision}:${liveView.current.selection.workspaceId}:${liveView.current.transactionId}`
	)
	let images = $state<AttachmentImage[]>([])
	$effect(() => {
		const sources = (details?.images ?? []).map((image) => ({
			id: image.id,
			fileId: image.fileId,
			name: image.file.name,
			mimeType: image.file.type,
			source: URL.createObjectURL(image.file)
		}))
		images = sources
		return () => sources.forEach((image) => URL.revokeObjectURL(image.source))
	})
	function send(command: WorkerFormCommand) {
		client.transactionEditCommand(command, liveView.current)
	}
	function transferCommand(command: WorkerTransferEditCommand) {
		client.transferEditCommand(command, liveView.current)
	}
	function imageCommand(command: WorkerTransactionImageCommand) {
		client.transactionImageCommand(command, liveView.current)
	}
	function formCommand(event: Event, type: 'SUBMIT' | 'CHANGE') {
		if (type === 'SUBMIT') event.preventDefault()
		if (!(event.currentTarget instanceof HTMLFormElement)) return
		const data = new FormData(event.currentTarget)
		send({
			type,
			values: {
				...Object.fromEntries(data),
				tags: data.getAll('tags'),
				attachments: data
					.getAll('attachments')
					.filter((file) => file instanceof File && file.size > 0)
			}
		})
	}
</script>

{#snippet editor()}
	{#if entry}
		<TransactionCategoryCreation
			kind={entry.kind}
			view={liveView.current}
			onsend={client.classificationCommand}
		>
			{#snippet children(onaddcategory, canAddCategory, createdCategory)}
				{#key scope}
					<FormFeedback
						view={entry.form}
						section="readiness"
						onRetryReadiness={() => send({ type: 'RETRY_READINESS' })}
					/>
					{#if entry.initialTransaction}
						<TransactionForm
							mode="edit"
							{backHref}
							kind={entry.kind}
							paymentEntry={transfer?.state === 'linked'
								? 'inline'
								: transactionPages[entry.kind].paymentEntry}
							initialTransaction={entry.initialTransaction}
							organizationId={liveView.current.selection.workspaceId}
							accounts={entry.accounts}
							categories={entry.categories}
							accountOptions={entry.accountOptions}
							tagSuggestions={entry.tagSuggestions}
							defaultAccountId={entry.initialTransaction.accountId}
							defaultCategoryId={entry.initialTransaction.categoryId}
							view={entry.form}
							attachmentPickerRevision={entry.form.draftRevision}
							onsubmit={(event) => formCommand(event, 'SUBMIT')}
							oninput={(event) => formCommand(event, 'CHANGE')}
							onreset={(event) => {
								event.preventDefault()
								send({ type: 'RESET' })
							}}
							{onaddcategory}
							{canAddCategory}
							{createdCategory}
							transferSuggestions={transfer?.suggestions ?? []}
							transferEditorState={transfer?.state ?? 'unselected'}
							transferConflict={transfer?.conflict ?? false}
							transferSearchEnabled={transfer?.searchEnabled ?? false}
							selectedTransferCandidateId={transfer?.selectedCandidateId ?? null}
							writableTransferSuggestionIds={new Set(transfer?.writableCandidateIds)}
							transferLinkPending={transfer?.linkPending ?? false}
							transferUnlinkPending={transfer?.unlinkPending ?? false}
							transferUnlinkWritable={transfer?.unlinkWritable ?? false}
							transferUnlinkAvailable={transfer?.unlinkAvailable ?? false}
							transferStatusLabel={transfer?.status ?? null}
							linkedCounterpartHref={transfer?.linkedCounterpartHref ?? null}
							onTransferSearchEnabledChange={(enabled) =>
								transferCommand({ type: enabled ? 'ENABLE_SEARCH' : 'DISABLE_SEARCH' })}
							onSelectTransferCandidate={(candidateId) =>
								transferCommand({ type: 'SELECT_COUNTERPART', candidateId })}
							onLinkCounterpart={(candidateId) =>
								transferCommand({ type: 'LINK_COUNTERPART', candidateId })}
							onUnlinkTransfer={() => transferCommand({ type: 'UNLINK_TRANSFER' })}
						>
							{#snippet savedImages()}
								<TransactionAttachments
									{images}
									canEdit={entry.form.fieldsEditable}
									removingIds={details?.editor?.disabledIds ?? details?.removingIds ?? []}
									failedIds={details?.failedIds ?? []}
									editableIds={details?.editor?.editableIds ?? []}
									onremove={(attachmentId) => imageCommand({ type: 'REMOVE', attachmentId })}
									onedit={(attachmentId) => imageCommand({ type: 'EDIT', attachmentId })}
								/>
								{#if details?.editor?.problem}<StatusMessage
										variant="error"
										text={m['images.edit_failed']()}
									/>{/if}
							{/snippet}
						</TransactionForm>
					{/if}
					{#if details?.transaction}
						<TransactionDetails
							transaction={details.transaction}
							creatorProfile={details.creatorProfile}
							editorProfile={details.editorProfile}
						>
							{#snippet form()}{/snippet}
						</TransactionDetails>
					{/if}
					<InternalTransferDeleteActions
						transactionId={entry.transactionId}
						available={transfer?.deleteAvailable ?? false}
						pending={transfer?.deletePending ?? false}
						feedback={transfer?.deleteFeedback ?? null}
						onDelete={(choice) => transferCommand({ type: 'DELETE_LINKED_TRANSFER', choice })}
					/>
					{#if transfer?.singleDelete}
						<TransactionDeleteActions
							view={transfer.singleDelete}
							onDelete={() => transferCommand({ type: 'DELETE_TRANSACTION' })}
						/>
					{/if}
				{/key}
			{/snippet}
		</TransactionCategoryCreation>
	{:else}
		<StatusMessage
			variant={liveView.current.status === 'failed' ? 'error' : 'loading'}
			text={liveView.current.status === 'failed' ? m['forms.load_failed']() : m['status.loading']()}
		/>
	{/if}
{/snippet}

<svelte:head
	>{#if !embedded}<title
			>{m['labels.subject_details']({ subject: m['nouns.transaction']({ count: 1 }) })} · {m[
				'app.name'
			]()}</title
		>{/if}</svelte:head
>

{#if embedded}
	{@render editor()}
{:else}
	<PageLayout {navigation} fillBody>
		{#snippet pageHeading()}<PageHeader
				title={m['labels.subject_details']({ subject: m['nouns.transaction']({ count: 1 }) })}
			/>{/snippet}
		{@render editor()}
	</PageLayout>
{/if}
