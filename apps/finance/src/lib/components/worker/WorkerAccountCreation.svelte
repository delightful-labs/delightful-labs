<script lang="ts">
	import AccountForm from '../accounts/AccountForm.svelte'
	import type { Snippet } from 'svelte'
	import type { FinanceWorkerView, WorkerCommandScope } from '../../contracts/worker-application.js'
	import type { WorkerFormCommand } from '../../contracts/worker-forms.js'
	let {
		copy,
		view,
		trigger,
		onsend
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			| 'accountName'
			| 'accountType'
			| 'accountsTypeBank'
			| 'accountsTypeCard'
			| 'addAccount'
			| 'cash'
			| 'currenciesTanzanianShilling'
			| 'currenciesUsDollar'
			| 'currency'
			| 'selectAccountType'
		>

		trigger?: Snippet<[() => void, boolean]> | undefined
		view: FinanceWorkerView
		onsend: (command: WorkerFormCommand, scope: WorkerCommandScope) => void
	} = $props()
	const scopeKey = $derived(
		`${view.sessionRevision}:${view.selection.workspaceId}:${view.selection.activation?.attachment}:${view.selection.activation?.epoch}`
	)
	const currency = $derived(
		view.workspaces?.find((row) => row.id === view.selection.workspaceId)?.defaultCurrency ?? 'USD'
	)
	function send(command: WorkerFormCommand) {
		onsend(command, { sessionRevision: view.sessionRevision, selection: view.selection })
	}
	function submit(event: SubmitEvent) {
		event.preventDefault()
		if (!(event.currentTarget instanceof HTMLFormElement)) return
		send({ type: 'SUBMIT', values: Object.fromEntries(new FormData(event.currentTarget)) })
	}
	function reset(event: Event) {
		event.preventDefault()
		send({ type: 'RESET' })
	}
</script>

{#if view.accountCreation}
	<AccountForm
		{copy}
		{trigger}
		scope={scopeKey}
		defaultCurrency={currency}
		view={view.accountCreation}
		onopen={() => send({ type: 'OPEN' })}
		onsubmit={submit}
		onreset={reset}
		onRetryReadiness={() => send({ type: 'RETRY_READINESS' })}
	/>
{/if}
