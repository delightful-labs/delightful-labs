<script lang="ts">
	import { fromStore } from 'svelte/store'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import { getPageNavigation } from '../navigation/page-navigation.js'
	import type { TransactionKind } from '#lib/domain/transaction-kind.js'
	import PageLayout from '../navigation/PageLayout.svelte'
	import PageHeader from '../navigation/PageHeader.svelte'
	import WorkerTransactionEntry from '../worker/WorkerTransactionEntry.svelte'
	import WorkerAccountCreation from '../worker/WorkerAccountCreation.svelte'
	let {
		copy,
		kind
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'account'
			| 'accountName'
			| 'accountType'
			| 'accountsTypeBank'
			| 'accountsTypeCard'
			| 'addAccount'
			| 'addAnotherTransaction'
			| 'addCategory'
			| 'addExpenses'
			| 'addImages'
			| 'addIncome'
			| 'amount'
			| 'appName'
			| 'cancel'
			| 'cash'
			| 'category'
			| 'check'
			| 'checkDate'
			| 'checkNumber'
			| 'close'
			| 'currenciesTanzanianShilling'
			| 'currenciesUsDollar'
			| 'currency'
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
			| 'selectAccountType'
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
	} = $props()
	const client = getFinanceWorker().client
	const state = fromStore(client.view)
	const navigation = getPageNavigation()
	const title = $derived(kind === 'income' ? copy.addIncome : copy.addExpenses)
</script>

<svelte:head><title>{title} · {copy.appName}</title></svelte:head>
<PageLayout {navigation}>
	{#snippet pageHeading()}<PageHeader {title} />{/snippet}
	{#if state.current.transactionKind === kind}
		<WorkerTransactionEntry
			{copy}
			view={state.current}
			onsend={client.transactionEntryCommand}
			oncancel={() => client.navigateTransaction(null, state.current)}
		/>
		{#if state.current.transactionEntry?.form.readiness.kind === 'blocked' && state.current.transactionEntry.form.readiness.reason === 'noAccounts'}
			<WorkerAccountCreation {copy} view={state.current} onsend={client.accountCreationCommand} />
		{/if}
	{/if}
</PageLayout>
