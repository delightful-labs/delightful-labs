<script lang="ts">
	import TransactionForm from '../transactions/TransactionForm.svelte'
	import FormFeedback from '../forms/FormFeedback.svelte'
	import type { FinanceWorkerView, WorkerCommandScope } from '../../contracts/worker-application.js'
	import type { WorkerFormCommand } from '../../contracts/worker-forms.js'
	import { transactionPages } from '../../domain/transaction-kind.js'
	let {
		copy,
		view,
		entry = view.transactionEntry,
		onsend,
		oncancel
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

		entry?: FinanceWorkerView['transactionEntry'] | FinanceWorkerView['transactionEdit']
		view: FinanceWorkerView
		oncancel?: (() => void) | undefined
		onsend: (command: WorkerFormCommand, scope: WorkerCommandScope) => void
	} = $props()
	const scopeKey = $derived(
		`${view.sessionRevision}:${view.selection.workspaceId}:${entry?.kind}:${view.transactionId ?? ''}`
	)
	function send(command: WorkerFormCommand) {
		onsend(command, { sessionRevision: view.sessionRevision, selection: view.selection })
	}
	function values(form: HTMLFormElement) {
		const data = new FormData(form)
		const fields = Object.fromEntries(
			[...data].filter((entry): entry is [string, string] => typeof entry[1] === 'string')
		)
		return {
			...fields,
			tags: data.getAll('tags').filter((entry): entry is string => typeof entry === 'string'),
			attachments: data
				.getAll('attachments')
				.filter((entry): entry is File => entry instanceof File && entry.size > 0)
		}
	}
	function submit(event: SubmitEvent) {
		event.preventDefault()
		if (event.currentTarget instanceof HTMLFormElement)
			send({ type: 'SUBMIT', values: values(event.currentTarget) })
	}
	function input(event: Event) {
		if (event.currentTarget instanceof HTMLFormElement)
			send({ type: 'CHANGE', values: values(event.currentTarget) })
	}
	function reset(event: Event) {
		event.preventDefault()
		send({ type: 'RESET' })
	}
</script>

{#if entry}
	<FormFeedback
		view={entry.form}
		section={entry.form.readiness.kind === 'ready' ? 'readiness' : 'all'}
		onRetryReadiness={() => send({ type: 'RETRY_READINESS' })}
	/>
	{#if entry.form.readiness.kind === 'ready' || ('initialTransaction' in entry && entry.initialTransaction)}
		{#key scopeKey}
			<TransactionForm
				{copy}
				mode={'transactionId' in entry ? 'edit' : 'create'}
				initialTransaction={'initialTransaction' in entry
					? (entry.initialTransaction ?? undefined)
					: undefined}
				kind={entry.kind}
				paymentEntry={transactionPages[entry.kind].paymentEntry}
				organizationId={view.selection.workspaceId}
				accounts={entry.accounts}
				defaultAccountId={entry.defaultAccountId ?? undefined}
				categories={entry.categories}
				catalogs={entry.catalogs}
				defaultCategoryId={entry.defaultCategoryId ?? undefined}
				tagSuggestions={entry.tagSuggestions}
				view={entry.form}
				onsubmit={submit}
				oninput={input}
				onreset={reset}
				{oncancel}
				attachmentPickerRevision={entry.form.draftRevision}
			/>
		{/key}
	{/if}
{/if}
