<script lang="ts">
	import { fromStore } from 'svelte/store'
	import type { Snippet } from 'svelte'
	import { getFinanceWorker } from '#lib/runtime/worker/context.js'
	import type { TransactionKind } from '#lib/domain/transaction-kind.js'
	import PageLayout from '../navigation/PageLayout.svelte'
	import WorkerLedgerFilters from '../worker/WorkerLedgerFilters.svelte'
	import FloatingActionLink from '../navigation/FloatingActionLink.svelte'
	import WorkerLedger from '../worker/WorkerLedger.svelte'
	import WorkerAccountCreation from '../worker/WorkerAccountCreation.svelte'
	import { withQueryParams } from '#lib/domain/query-params.js'
	import { transactionListLocation } from '#lib/domain/transaction-list-routes.js'
	let {
		copy,
		navigation,
		kind,
		heading,
		listPath,
		closeControl,
		showHeading = true
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'accountName'
			| 'accountType'
			| 'accountsTypeBank'
			| 'accountsTypeCard'
			| 'addAccount'
			| 'addExpenses'
			| 'addIncome'
			| 'allCategories'
			| 'archiveFilterAll'
			| 'cash'
			| 'currenciesTanzanianShilling'
			| 'currenciesUsDollar'
			| 'currency'
			| 'custom'
			| 'endDate'
			| 'errorsDateRangeInvalid'
			| 'filterCategory'
			| 'filterCurrency'
			| 'filterDates'
			| 'filterTransactions'
			| 'lastMonth'
			| 'lastWeek'
			| 'morePages'
			| 'nextPage'
			| 'previousPage'
			| 'searchTransactions'
			| 'selectAccountType'
			| 'startDate'
			| 'statusLoadingTransactions'
			| 'statusUnavailableCategory'
			| 'transactions'
			| 'transactionsEmptyTitle'
			| 'transactionsNoAccounts'
			| 'transactionsNoAccountsSelected'
			| 'transactionsPaginationLabel'
		>

		navigation: Snippet
		kind: TransactionKind
		heading: string
		listPath: string
		closeControl?: Snippet | undefined
		showHeading?: boolean
	} = $props()
	const client = getFinanceWorker().client
	const state = fromStore(client.view)
	const location = fromStore(client.location)
	const newHref = $derived(
		withQueryParams(`${listPath}/new`, {
			page:
				state.current.ledger && state.current.ledger.requestedPage > 1
					? state.current.ledger.requestedPage
					: null
		})
	)
</script>

<PageLayout {navigation}>
	{#snippet pageHeading()}
		<WorkerLedgerFilters
			{copy}
			view={state.current}
			value={transactionListLocation(location.current.search).filters}
			title={showHeading ? heading : copy.transactions}
			{closeControl}
			onchange={(change) => client.setLedgerFilters(change, state.current)}
		/>
	{/snippet}
	{#if state.current.transactionKind === kind}
		{#if state.current.status === 'ready' && state.current.accounts.length === 0}
			<p>{copy.transactionsNoAccounts}</p>
			<WorkerAccountCreation {copy} view={state.current} onsend={client.accountCreationCommand} />
		{/if}
		<WorkerLedger
			{copy}
			showFilters={false}
			view={state.current}
			filters={transactionListLocation(location.current.search).filters}
			onOpen={client.navigateTransaction}
			onPage={client.selectLedgerPage}
			onFilters={client.setLedgerFilters}
		/>
	{/if}
	<FloatingActionLink
		href={newHref}
		label={kind === 'income' ? copy.addIncome : copy.addExpenses}
	/>
</PageLayout>
