<script lang="ts">
	import { PAYMENT_METHOD } from '#lib/domain/payment-method.js'
	import type { TransactionKind, TransactionPaymentEntry } from '#lib/domain/transaction-kind.js'
	import {
		Button,
		InputText,
		InputDate,
		Select,
		Textarea,
		InputCurrency,
		FieldFeedback
	} from 'delightful-ui'
	import { untrack, tick, type Snippet } from 'svelte'
	import { amountInputPattern, minorUnitsToInput } from '#lib/domain/money.js'
	import { todayDateOnly } from '#lib/domain/date-only.js'
	import type { Account, Category, Tag, TransactionDetail } from '#lib/queries.js'
	import type { InternalTransferCandidate } from '#lib/domain/internal-transfer.js'
	import type {
		TransactionEditTransferState,
		TransferStatusLabel
	} from '#lib/contracts/worker-transfers.js'
	import type { TransactionEntryView } from '#lib/contracts/transaction-entry-contract.js'
	import type { WorkerTransactionCatalog } from '#lib/contracts/worker-application.js'
	import FormFeedback from '../forms/FormFeedback.svelte'
	import FormContent from '../forms/FormContent.svelte'
	import TransactionCheckFields from './TransactionCheckFields.svelte'
	import TransactionTagInput from './TransactionTagInput.svelte'
	import InternalTransferSuggestions from '../transfers/InternalTransferSuggestions.svelte'
	import TransactionImageInput from './TransactionImageInput.svelte'

	let {
		copy,
		kind,
		paymentEntry,
		mode = 'create',
		initialTransaction,
		organizationId,
		accounts,
		defaultAccountId,
		categories,
		catalogs = [],
		defaultCategoryId,
		tagSuggestions,
		view,
		onsubmit,
		onreset,
		oncancel,
		oninput,
		onattachmentschange,
		attachmentsEnabled = true,
		savedImages,
		attachmentPickerRevision = 0,
		onaddcategory,
		canAddCategory = false,
		createdCategory,
		transferLabels,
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
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'account'
			| 'addAnotherTransaction'
			| 'addCategory'
			| 'addImages'
			| 'amount'
			| 'cancel'
			| 'cash'
			| 'category'
			| 'check'
			| 'checkDate'
			| 'checkNumber'
			| 'close'
			| 'date'
			| 'description'
			| 'editImage'
			| 'enterAmount'
			| 'enterCheckDate'
			| 'enterCheckNumber'
			| 'enterPaymentMethod'
			| 'formsEnterDate'
			| 'formsSelectAccount'
			| 'formsSelectCategory'
			| 'formsValidationError'
			| 'imageDetails'
			| 'imageEditor'
			| 'imagesEditFailed'
			| 'imagesFormats'
			| 'imagesMaxCount'
			| 'imagesMaxFileSize'
			| 'memo'
			| 'paymentMethod'
			| 'removeImage'
			| 'retry'
			| 'saveTransaction'
			| 'selectAccount'
			| 'selectCategory'
			| 'selectImages'
			| 'statusUnavailableAccount'
			| 'statusUnavailableCategory'
			| 'transactionsPaymentElectronic'
			| 'transactionsPaymentTransfer'
			| 'transfersConvertToTransfer'
			| 'unspecified'
		>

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
		categories: readonly Category[]
		catalogs?: readonly WorkerTransactionCatalog[]
		defaultCategoryId: Category['id'] | undefined
		tagSuggestions: readonly Pick<Tag, 'id' | 'name'>[]
		view: TransactionEntryView
		onsubmit: (event: SubmitEvent) => void
		onreset: (event: Event) => void
		oncancel?: (() => void) | undefined
		onaddcategory?: () => void
		canAddCategory?: boolean
		createdCategory?: Category | undefined
		oninput?: (event: Event) => void
		savedImages?: Snippet
		attachmentsEnabled?: boolean
		onattachmentschange?: (files: readonly File[]) => void
		attachmentPickerRevision?: number
		transferLabels?:
			import('#lib/contracts/worker-transfers.js').WorkerTransferControlLabels | undefined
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
	const selectedCatalog = $derived(
		catalogs.find((catalog) => catalog.accountId === selectedAccountId)
	)
	const categoryOptions = $derived(selectedCatalog?.categories ?? categories)
	const suggestions = $derived(selectedCatalog?.tagSuggestions ?? tagSuggestions)
	const selectedAccountCurrency = $derived(
		accounts.find((account) => account.id === selectedAccountId)?.currency ??
			initialTransaction?.currency ??
			'USD'
	)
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
	<FormContent {view} {onsubmit} {onreset} {oninput}>
		{#snippet fields(form)}
			{#if form.content.kind !== 'success'}
				<Select
					label={copy.account}
					id="transaction-account"
					aria-describedby="transaction-account-feedback"
					aria-invalid={fieldInvalid(issues, 'accountId') || undefined}
					name="accountId"
					required
					defaultValue={initialTransaction?.accountId ?? defaultAccountId ?? ''}
					bind:value={selectedAccountId}
				>
					<option value="" disabled>{copy.selectAccount}</option>
					{#if initialTransaction && !accounts.some((account) => account.id === initialTransaction?.accountId)}
						<option value={initialTransaction.accountId} disabled
							>{initialTransaction.accountName ?? copy.statusUnavailableAccount} · {initialTransaction.currency}</option
						>
					{/if}
					{#each accounts as account (account.id)}
						<option value={account.id}>{account.name} · {account.currency}</option>
					{/each}
				</Select>
				<FieldFeedback
					id="transaction-account-feedback"
					errorMessage={fieldInvalid(issues, 'accountId') ? copy.formsSelectAccount : ''}
				/>

				<Select
					label={copy.category}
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
					required
					defaultValue={initialTransaction?.categoryId ??
						selectedCatalog?.defaultCategoryId ??
						defaultCategoryId ??
						''}
				>
					<option value="" disabled>
						{copy.selectCategory}
					</option>
					{#if initialTransaction && !categoryOptions.some((category) => category.id === initialTransaction?.categoryId)}
						<option value={initialTransaction.categoryId} disabled
							>{initialTransaction.categoryName ?? copy.statusUnavailableCategory}</option
						>
					{/if}
					{#each categoryOptions as category (category.id)}
						<option value={category.id}>
							{category.name}
						</option>
					{/each}
				</Select>
				{#if onaddcategory}
					<Button type="button" disabled={!canAddCategory} onclick={onaddcategory}>
						{copy.addCategory}
					</Button>
				{/if}
				<FieldFeedback
					id="transaction-category-feedback"
					errorMessage={fieldInvalid(issues, 'categoryId') ? copy.formsSelectCategory : ''}
				/>

				<InputCurrency
					label={copy.amount}
					currencyLabel={selectedAccountCurrency}
					id="transaction-amount"
					aria-describedby="transaction-amount-feedback"
					aria-invalid={fieldInvalid(issues, 'amount') || undefined}
					name="amount"
					inputmode="decimal"
					autocomplete="off"
					pattern={amountInputPattern(selectedAccountCurrency)}
					defaultValue={initialTransaction
						? minorUnitsToInput(initialTransaction.amountMinor, initialTransaction.currency)
						: ''}
					required
				/>
				<FieldFeedback
					id="transaction-amount-feedback"
					errorMessage={fieldInvalid(issues, 'amount') ? copy.enterAmount : ''}
				/>

				<InputDate
					label={copy.date}
					id="transaction-date"
					aria-describedby="transaction-date-feedback"
					aria-invalid={fieldInvalid(issues, 'bookedOn') || undefined}
					name="bookedOn"
					defaultValue={initialTransaction?.bookedOn ?? todayDateOnly()}
					required
				/>
				<FieldFeedback
					id="transaction-date-feedback"
					errorMessage={fieldInvalid(issues, 'bookedOn') ? copy.formsEnterDate : ''}
				/>

				{#if paymentEntry === 'inline'}
					<Select
						label={copy.paymentMethod}
						id="transaction-payment-method"
						aria-describedby="transaction-payment-method-feedback"
						aria-invalid={fieldInvalid(issues, 'paymentMethod') || undefined}
						name="paymentMethod"
						defaultValue={initialTransaction?.paymentMethod ?? ''}
						{@attach syncPaymentMethod}
						onchange={(event) => {
							const element = event.currentTarget
							syncPaymentMethod(element)
							void tick().then(() => element.dispatchEvent(new Event('input', { bubbles: true })))
						}}
					>
						<option value="">{copy.unspecified}</option>
						<option value={PAYMENT_METHOD.CASH}>{copy.cash}</option>
						<option value={PAYMENT_METHOD.CHECK}>{copy.check}</option>
						<option value={PAYMENT_METHOD.TRANSFER}>{copy.transactionsPaymentTransfer}</option>
						<option value={PAYMENT_METHOD.ELECTRONIC}>{copy.transactionsPaymentElectronic}</option>
					</Select>
					<FieldFeedback
						id="transaction-payment-method-feedback"
						errorMessage={fieldInvalid(issues, 'paymentMethod') ? copy.enterPaymentMethod : ''}
					/>

					{#key resetRevision}
						<TransactionCheckFields
							{copy}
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
				{#if organizationId}
					<TransactionTagInput
						{organizationId}
						{suggestions}
						initialTags={initialTransaction?.tags ?? []}
						initialOptions={initialTransaction?.tagOptions ?? []}
						disabled={!form.fieldsEditable}
					/>
				{/if}
				{#if mode === 'edit' && onLinkCounterpart && transferEditorState !== 'linked' && transferEditorState !== 'conflicted' && !transferConflict}
					<label>
						<input
							type="checkbox"
							checked={transferSearchEnabled}
							onchange={(event) => onTransferSearchEnabledChange?.(event.currentTarget.checked)}
						/>
						{copy.transfersConvertToTransfer}
					</label>
				{/if}
				{#if mode === 'edit' && onLinkCounterpart && (transferEditorState !== 'unselected' || transferStatusLabel !== null)}
					<InternalTransferSuggestions
						labels={transferLabels}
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
				<InputText
					label={copy.description}
					id="transaction-description"
					name="description"
					defaultValue={initialTransaction?.description ?? ''}
				/>
				<Textarea
					label={copy.memo}
					id="transaction-memo"
					name="memo"
					defaultValue={initialTransaction?.memo ?? ''}
				></Textarea>
			{/if}
		{/snippet}
		{#snippet supplemental(form)}
			{#if attachmentsEnabled && form.content.kind !== 'success'}
				{#key attachmentPickerRevision}
					<TransactionImageInput
						{copy}
						disabled={!form.fieldsEditable}
						invalid={attachmentIssue !== undefined}
						describedby={attachmentIssue ? 'transaction-attachments-error' : undefined}
						{savedImages}
						onfileschange={onattachmentschange}
					/>
				{/key}
				{#if attachmentIssue}
					<p id="transaction-attachments-error" role="alert">{copy.formsValidationError}</p>
				{/if}
				<p>{copy.imagesFormats} {copy.imagesMaxCount} {copy.imagesMaxFileSize}</p>
			{/if}
		{/snippet}
		{#snippet controls(form)}
			{#if mode === 'create' && oncancel}
				<Button type="button" onclick={oncancel}>{copy.cancel}</Button>
			{/if}
			{#if form.content.kind === 'success' && mode === 'create'}
				<Button type="reset">{copy.addAnotherTransaction}</Button>
			{:else if mode === 'create' || view.readiness.kind === 'ready'}
				<Button type="submit" variant="primary" disabled={!form.canSubmit}>
					{view.feedback.kind === 'result' &&
					view.feedback.result.outcome === 'failed' &&
					view.feedback.result.code === 'completionFailed'
						? copy.retry
						: copy.saveTransaction}
				</Button>
			{/if}
		{/snippet}
		{#snippet feedback(view)}
			<FormFeedback {view} section="result" />
		{/snippet}
	</FormContent>
{/key}
