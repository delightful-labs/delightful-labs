<script lang="ts">
	import { PAYMENT_METHOD } from '#lib/domain/payment-method.js'
	import type { TransactionKind, TransactionPaymentEntry } from '#lib/domain/transaction-kind.js'
	import { Button, Select, Textarea, FieldFeedback } from 'delightful-ui'
	import { untrack, tick, type Snippet } from 'svelte'
	import type { Account, Category, Tag, TransactionDetail } from '#lib/queries.js'
	import type { InternalTransferCandidate } from '#lib/domain/internal-transfer.js'
	import type {
		TransactionEditTransferState,
		TransferStatusLabel
	} from '#lib/contracts/worker-transfers.js'
	import type { TransactionEntryView } from '#lib/contracts/transaction-entry-contract.js'
	import type { WorkerTransactionAccountOptions } from '#lib/contracts/worker-application.js'
	import FormFeedback from '../forms/FormFeedback.svelte'
	import { m } from '#lib/paraglide/messages.js'
	import FormContent from '../forms/FormContent.svelte'
	import TransactionFields from './TransactionFields.svelte'
	import TransactionCheckFields from './TransactionCheckFields.svelte'
	import AppLink from '../navigation/AppLink.svelte'
	import TransactionTagInput from './TransactionTagInput.svelte'
	import InternalTransferSuggestions from '../transfers/InternalTransferSuggestions.svelte'
	import TransactionImageInput from './TransactionImageInput.svelte'

	let {
		kind,
		paymentEntry,
		mode = 'create',
		initialTransaction,
		organizationId,
		accounts,
		defaultAccountId,
		categories,
		accountOptions = [],
		defaultCategoryId,
		tagSuggestions,
		view,
		onsubmit,
		onreset,
		oncancel,
		backHref,
		oninput,
		onattachmentschange,
		attachmentsEnabled = true,
		savedImages,
		attachmentPickerRevision = 0,
		onaddcategory,
		canAddCategory = false,
		createdCategory,
		transferSuggestions = [],
		transferSearchEnabled = false,
		transferEditorState = 'unselected',
		transferConflict = false,
		selectedTransferCandidateId = null,
		writableTransferSuggestionIds = new Set<string>(),
		transferLinkPending = false,
		transferStatusLabel = null,
		transferUnlinkAvailable = false,
		transferUnlinkWritable = false,
		transferUnlinkPending = false,
		linkedCounterpartHref = null,
		onLinkCounterpart,
		onTransferSearchEnabledChange,
		onSelectTransferCandidate,
		onUnlinkTransfer
	}: {
		kind: TransactionKind
		paymentEntry: TransactionPaymentEntry
		mode?: 'create' | 'edit'
		initialTransaction?:
			| (Pick<
					TransactionDetail,
					'accountId' | 'categoryId' | 'amountMinor' | 'currency' | 'bookedOn'
			  > &
					Partial<Pick<TransactionDetail, 'description' | 'memo' | 'paymentMethod' | 'checkId'>> & {
						accountName?: Account['name'] | undefined
						categoryName?: Category['name'] | undefined
						check?:
							Pick<NonNullable<TransactionDetail['check']>, 'checkNumber' | 'checkDate'> | undefined
						tags: readonly string[]
						tagOptions?: readonly Pick<Tag, 'id' | 'name'>[] | undefined
					})
			| undefined
		organizationId: TransactionDetail['organizationId'] | null
		accounts: readonly Account[]
		defaultAccountId: Account['id'] | undefined
		accountOptions?: readonly WorkerTransactionAccountOptions[]
		categories: readonly Category[]
		defaultCategoryId: Category['id'] | undefined
		tagSuggestions: readonly Pick<Tag, 'id' | 'name'>[]
		view: TransactionEntryView
		onsubmit: (event: SubmitEvent) => void
		onreset: (event: Event) => void
		oncancel?: (() => void) | undefined
		backHref?: string | undefined
		onaddcategory?: (accountId: string) => void
		canAddCategory?: boolean
		createdCategory?: Category | undefined
		oninput?: (event: Event) => void
		savedImages?: Snippet
		attachmentsEnabled?: boolean
		onattachmentschange?: (files: readonly File[]) => void
		attachmentPickerRevision?: number
		transferSuggestions?: readonly (InternalTransferCandidate & {
			accountName?: Account['name'] | undefined
			description: TransactionDetail['description'] | undefined
		})[]
		transferSearchEnabled?: boolean
		transferEditorState?: TransactionEditTransferState
		transferConflict?: boolean
		selectedTransferCandidateId?: string | null
		onTransferSearchEnabledChange?: (enabled: boolean) => void
		onSelectTransferCandidate?: (transactionId: string) => void
		writableTransferSuggestionIds?: ReadonlySet<string>
		transferLinkPending?: boolean
		transferStatusLabel?: TransferStatusLabel | null
		transferUnlinkAvailable?: boolean
		transferUnlinkWritable?: boolean
		transferUnlinkPending?: boolean
		linkedCounterpartHref?: string | null
		onLinkCounterpart?: (transactionId: string) => void
		onUnlinkTransfer?: () => void
	} = $props()

	const resetRevision = $derived(view.draftRevision)
	let activeCheckFieldsKey = $state('')
	let selectedAccountId = $state('')
	const selectedAccountOptions = $derived(
		accountOptions.find((options) => options.accountId === selectedAccountId)
	)
	const categoryOptions = $derived(selectedAccountOptions?.categories ?? categories)
	const suggestions = $derived(selectedAccountOptions?.tagSuggestions ?? tagSuggestions)

	const formId = $props.id()
	const createCategoryValue = `create-category-${formId}`
	let selectedCategoryId = ''
	function selectCategory(event: Event) {
		const element = event.currentTarget
		if (!(element instanceof HTMLSelectElement)) return
		if (element.value !== createCategoryValue) {
			selectedCategoryId = element.value
			return
		}
		event.stopPropagation()
		element.value = Array.from(element.options).some(
			(option) => option.value === selectedCategoryId
		)
			? selectedCategoryId
			: ''
		if (onaddcategory && canAddCategory && selectedAccountId) {
			element.focus()
			onaddcategory(selectedAccountId)
		}
	}

	let appliedCategoryId = $state<string>()
	let categorySelect: HTMLSelectElement | undefined = $state()
	$effect(() => {
		const category = createdCategory
		const element = categorySelect
		if (
			!category ||
			!element ||
			appliedCategoryId === category.id ||
			!categoryOptions.some((row) => row.id === category.id)
		)
			return
		untrack(() => {
			appliedCategoryId = category.id
			selectedCategoryId = category.id
			element.value = category.id
			element.dispatchEvent(new Event('input', { bubbles: true }))
		})
	})
	$effect(() => {
		void resetRevision
		untrack(() => {
			activeCheckFieldsKey =
				initialTransaction?.paymentMethod === PAYMENT_METHOD.CHECK ? PAYMENT_METHOD.CHECK : ''
			selectedAccountId = initialTransaction?.accountId ?? defaultAccountId ?? ''
			selectedCategoryId = initialTransaction?.categoryId ?? defaultCategoryId ?? ''
		})
	})
	function syncPaymentMethod(element: HTMLSelectElement) {
		activeCheckFieldsKey = element.value === PAYMENT_METHOD.CHECK ? PAYMENT_METHOD.CHECK : ''
	}
	const issues = $derived(
		view.feedback.kind === 'result' && view.feedback.result.outcome === 'invalid'
			? view.feedback.result.issues
			: []
	)
	const attachmentIssue = $derived(issues.find(({ path }) => path[0] === 'attachments'))

	// Finance maps validation paths to translated messages; the UI stays independent of Zod.
	function fieldInvalid(issues: readonly { path: readonly PropertyKey[] }[], field: string) {
		return issues.some(
			({ path }) =>
				path[0] === field ||
				(field === 'amount' && path[0] === 'money') ||
				(path[0] === 'check' && path[path.length - 1] === field)
		)
	}
</script>

{#key `${organizationId}:${kind}`}
	<FormContent stickyControls {view} {onsubmit} {onreset} {oninput}>
		{#snippet fields(form)}
			{#if form.content.kind !== 'success'}
				<TransactionFields
					inlineAmountDate
					autofocus={mode === 'create'}
					{accounts}
					{initialTransaction}
					{defaultAccountId}
					{issues}
					bind:selectedAccountId
				>
					{#snippet afterAccount()}
						<Select
							label={m['nouns.category']({ count: 1 })}
							id="transaction-category"
							{@attach (element) => {
								categorySelect = element
								return () => {
									categorySelect = undefined
								}
							}}
							aria-describedby="transaction-category-feedback"
							aria-invalid={fieldInvalid(issues, 'categoryId') || undefined}
							name="categoryId"
							oninput={selectCategory}
							onchange={selectCategory}
							required
							defaultValue={initialTransaction?.categoryId ?? defaultCategoryId ?? ''}
						>
							<option value="" disabled>
								{m['actions.select_subject']({ subject: m['nouns.category']({ count: 1 }) })}
							</option>
							{#if initialTransaction && !categoryOptions.some((category) => category.id === initialTransaction?.categoryId)}
								<option value={initialTransaction.categoryId} disabled
									>{initialTransaction.categoryName ??
										m['status.unavailable_subject']({
											subject: m['nouns.category']({ count: 1 })
										})}</option
								>
							{/if}
							{#each categoryOptions as category (category.id)}
								<option value={category.id}>
									{category.name}
								</option>
							{/each}
							{#if onaddcategory}
								<option
									value={createCategoryValue}
									disabled={!canAddCategory || !selectedAccountId}
								>
									{m['actions.add_subject']({ subject: m['nouns.category']({ count: 1 }) })}
								</option>
							{/if}
						</Select>
						<FieldFeedback
							id="transaction-category-feedback"
							errorMessage={fieldInvalid(issues, 'categoryId')
								? m['forms.select_subject']({ subject: m['nouns.category']({ count: 1 }) })
								: ''}
						/>
						{#if organizationId}
							<TransactionTagInput
								{organizationId}
								{suggestions}
								initialTags={initialTransaction?.tags ?? []}
								initialOptions={initialTransaction?.tagOptions ?? []}
								disabled={!form.fieldsEditable}
							/>
						{/if}
					{/snippet}
					{#snippet afterDate()}
						{#if paymentEntry === 'inline'}
							<Select
								label={m['labels.subject_method']({ subject: m['nouns.payment']({ count: 1 }) })}
								id="transaction-payment-method"
								aria-describedby="transaction-payment-method-feedback"
								aria-invalid={fieldInvalid(issues, 'paymentMethod') || undefined}
								name="paymentMethod"
								defaultValue={initialTransaction?.paymentMethod ?? ''}
								{@attach syncPaymentMethod}
								onchange={(event) => {
									const element = event.currentTarget
									syncPaymentMethod(element)
									void tick().then(() =>
										element.dispatchEvent(new Event('input', { bubbles: true }))
									)
								}}
							>
								<option value="">{m['labels.unspecified']()}</option>
								<option value={PAYMENT_METHOD.CASH}>{m['labels.cash']()}</option>
								<option value={PAYMENT_METHOD.CHECK}>{m['nouns.check']({ count: 1 })}</option>
								<option value={PAYMENT_METHOD.TRANSFER}
									>{m['transactions.payment.transfer']()}</option
								>
								<option value={PAYMENT_METHOD.ELECTRONIC}
									>{m['transactions.payment.electronic']()}</option
								>
							</Select>
							<FieldFeedback
								id="transaction-payment-method-feedback"
								errorMessage={fieldInvalid(issues, 'paymentMethod')
									? m['forms.enter_subject']({
											subject: m['labels.subject_method']({
												subject: m['nouns.payment']({ count: 1 })
											})
										})
									: ''}
							/>

							{#key resetRevision}
								<TransactionCheckFields
									active={activeCheckFieldsKey === PAYMENT_METHOD.CHECK}
									{issues}
									initialCheck={initialTransaction?.checkId && initialTransaction.check
										? { id: initialTransaction.checkId, ...initialTransaction.check }
										: undefined}
								/>
							{/key}
						{/if}

						{#if paymentEntry === 'preserve' && initialTransaction?.paymentMethod}
							<input type="hidden" name="paymentMethod" value={initialTransaction.paymentMethod} />
							{#if initialTransaction.checkId}<input
									type="hidden"
									name="checkId"
									value={initialTransaction.checkId}
								/>{/if}
						{/if}
						{#if mode === 'edit' && onLinkCounterpart && transferEditorState !== 'linked' && transferEditorState !== 'conflicted' && !transferConflict}
							<label>
								<input
									type="checkbox"
									checked={transferSearchEnabled}
									onchange={(event) => onTransferSearchEnabledChange?.(event.currentTarget.checked)}
								/>
								{m['transfers.convert_to_transfer']()}
							</label>
						{/if}
						{#if mode === 'edit' && onLinkCounterpart && (transferEditorState !== 'unselected' || transferStatusLabel !== null)}
							<InternalTransferSuggestions
								suggestions={transferSuggestions}
								writableSuggestionIds={writableTransferSuggestionIds}
								editorState={transferConflict ? 'conflicted' : transferEditorState}
								selectedId={selectedTransferCandidateId}
								onSelect={onSelectTransferCandidate}
								pending={transferLinkPending}
								statusLabel={transferStatusLabel}
								unlinkAvailable={transferUnlinkAvailable}
								unlinkWritable={transferUnlinkWritable}
								unlinkPending={transferUnlinkPending}
								{linkedCounterpartHref}
								onLink={onLinkCounterpart}
								onUnlink={onUnlinkTransfer}
							/>
						{/if}
					{/snippet}
					{#snippet afterDescription()}
						<Textarea
							label={m['labels.memo']()}
							id="transaction-memo"
							name="memo"
							rows={1}
							defaultValue={initialTransaction?.memo ?? ''}
						></Textarea>
					{/snippet}
				</TransactionFields>
			{/if}
		{/snippet}
		{#snippet supplemental(form)}
			{#if attachmentsEnabled && form.content.kind !== 'success'}
				{#key attachmentPickerRevision}
					<TransactionImageInput
						disabled={!form.fieldsEditable}
						invalid={attachmentIssue !== undefined}
						describedby={attachmentIssue ? 'transaction-attachments-error' : undefined}
						{savedImages}
						onfileschange={onattachmentschange}
					/>
				{/key}
				{#if attachmentIssue}
					<p id="transaction-attachments-error" role="alert">{m['forms.validation_error']()}</p>
				{/if}
				<p>
					{m['attachments.formats']()}
					{m['images.max_count']()}
					{m['attachments.max_file_size']()}
				</p>
			{/if}
		{/snippet}
		{#snippet controls(form)}
			{#if backHref}<AppLink href={backHref}
					>{m['actions.back_to_subject']({ subject: m['nouns.list']({ count: 1 }) })}</AppLink
				>{/if}
			{#if mode === 'create' && oncancel}
				<Button type="button" onclick={oncancel}>{m['actions.cancel']()}</Button>
			{/if}
			{#if form.content.kind === 'success' && mode === 'create'}
				<Button type="reset"
					>{m['actions.add_another_subject']({
						subject: m['nouns.transaction']({ count: 1 })
					})}</Button
				>
			{:else if mode === 'create' || view.readiness.kind === 'ready'}
				<Button type="submit" variant="primary" disabled={!form.canSubmit}>
					{view.feedback.kind === 'result' &&
					view.feedback.result.outcome === 'failed' &&
					view.feedback.result.code === 'completionFailed'
						? m['actions.retry']()
						: m['actions.save_subject']({ subject: m['nouns.transaction']({ count: 1 }) })}
				</Button>
			{/if}
		{/snippet}
		{#snippet feedback(view)}
			<FormFeedback {view} section="result" />
		{/snippet}
	</FormContent>
{/key}
