<script lang="ts">
	import { ACCOUNT_KIND } from '#lib/domain/account-kind.js'
	import { ACCOUNT_CURRENCY, type AccountCurrency } from '#lib/domain/account-currency.js'
	import type { Snippet } from 'svelte'
	import { InputText, Select } from 'delightful-ui'
	import type { AccountCreationView } from '#lib/contracts/account-creation-contract.js'
	import FormModal from '../forms/FormModal.svelte'
	import FormFeedback from '../forms/FormFeedback.svelte'
	let {
		copy,
		scope,
		defaultCurrency,
		view,
		trigger,
		onopen,
		onsubmit,
		onreset,
		onRetryReadiness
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

		scope: unknown
		defaultCurrency: AccountCurrency
		view: AccountCreationView
		trigger?: Snippet<[() => void, boolean]> | undefined
		onopen: () => void
		onsubmit: (event: SubmitEvent) => void
		onreset: (event: Event) => void
		onRetryReadiness: () => void
	} = $props()
	const formId = $props.id()
	const currencyOptions = $derived<readonly { code: AccountCurrency; label: string }[]>([
		{ code: ACCOUNT_CURRENCY.USD, label: copy.currenciesUsDollar },
		{ code: ACCOUNT_CURRENCY.TZS, label: copy.currenciesTanzanianShilling }
	])
</script>

<FormFeedback {view} section="readiness" {onRetryReadiness} />
<FormModal {scope} {trigger} {view} {onopen} {onsubmit} {onreset} label={copy.addAccount}>
	{#snippet fields(form)}
		<InputText
			label={copy.accountName}
			id={`${formId}-name`}
			name="name"
			required
			disabled={!form.fieldsEditable}
		/>
		<Select
			label={copy.accountType}
			id={`${formId}-kind`}
			name="kind"
			required
			disabled={!form.fieldsEditable}
			defaultValue=""
		>
			<option value="" disabled>{copy.selectAccountType}</option>
			<option value={ACCOUNT_KIND.CASH}>{copy.cash}</option>
			<option value={ACCOUNT_KIND.BANK}>{copy.accountsTypeBank}</option>
			<option value={ACCOUNT_KIND.CARD}>{copy.accountsTypeCard}</option>
		</Select>
		{#key defaultCurrency}
			<Select
				label={copy.currency}
				id={`${formId}-currency`}
				name="currency"
				required
				disabled={!form.fieldsEditable}
				defaultValue={defaultCurrency}
			>
				{#each currencyOptions as currency (currency.code)}
					<option value={currency.code}>{currency.label} ({currency.code})</option>
				{/each}
			</Select>
		{/key}
	{/snippet}
	{#snippet feedback(view)}
		<FormFeedback {view} />
	{/snippet}
</FormModal>
