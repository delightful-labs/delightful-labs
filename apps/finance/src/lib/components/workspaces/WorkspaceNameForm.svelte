<script lang="ts">
	import { Button, InputText, Select } from 'delightful-ui'
	import { ACCOUNT_CURRENCY, type AccountCurrency } from '#lib/domain/account-currency.js'
	import type { WorkspaceRenameView } from '#lib/contracts/workspace-rename-contract.js'
	import FormContent from '../forms/FormContent.svelte'
	import FormFeedback from '../forms/FormFeedback.svelte'

	let {
		copy,
		name,
		defaultCurrency,
		view,
		onsubmit,
		onreset,
		oninput,
		onRetryReadiness
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			'currenciesTanzanianShilling' | 'currenciesUsDollar' | 'currency' | 'save' | 'workspaceName'
		>

		name: string
		defaultCurrency: AccountCurrency
		view: WorkspaceRenameView
		onsubmit: (event: SubmitEvent) => void
		oninput: (event: Event) => void
		onreset: (event: Event) => void
		onRetryReadiness: () => void
	} = $props()

	const currencyOptions = $derived<readonly { code: AccountCurrency; label: string }[]>([
		{ code: ACCOUNT_CURRENCY.USD, label: copy.currenciesUsDollar },
		{ code: ACCOUNT_CURRENCY.TZS, label: copy.currenciesTanzanianShilling }
	])
</script>

{#snippet formFeedback(section: 'readiness' | 'result')}
	<FormFeedback {view} {section} {onRetryReadiness} />
{/snippet}
{@render formFeedback('readiness')}

<FormContent {view} {onsubmit} {onreset} {oninput}>
	{#snippet fields(form)}
		<InputText
			label={copy.workspaceName}
			id="workspace-name"
			name="name"
			value={name}
			required
			disabled={!form.fieldsEditable || view.readiness.kind !== 'ready'}
		/>
		<Select
			label={copy.currency}
			id="workspace-default-currency"
			name="defaultCurrency"
			value={defaultCurrency}
			required
			disabled={!form.fieldsEditable || view.readiness.kind !== 'ready'}
		>
			{#each currencyOptions as currency (currency.code)}
				<option value={currency.code}>{currency.label} ({currency.code})</option>
			{/each}
		</Select>
	{/snippet}
	{#snippet controls(form)}
		<Button type="submit" disabled={!form.canSubmit}>
			{copy.save}
		</Button>
	{/snippet}
	{#snippet feedback()}
		{@render formFeedback('result')}
	{/snippet}
</FormContent>
