<script lang="ts">
	import type { Snippet } from 'svelte'
	import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
	import { InputText, Select } from 'delightful-ui'
	import type { Category } from '#lib/queries.js'
	import type { ManagementView } from '#lib/contracts/management-contract.js'
	import type { WorkerClassificationLabels } from '#lib/contracts/worker-forms.js'
	import FormModal from '../forms/FormModal.svelte'
	import FormFeedback from '../forms/FormFeedback.svelte'
	let {
		labels,
		scope,
		view,
		onopen,
		onsubmit,
		onreset,
		onRetryReadiness,
		fixedKind,
		catalogs = [],
		trigger
	}: {
		labels: WorkerClassificationLabels['category']['form']
		scope: unknown
		view: ManagementView<Category>
		onopen: () => void
		onsubmit: (event: SubmitEvent) => void
		onreset: (event: Event) => void
		onRetryReadiness: () => void
		fixedKind?: Category['kind']
		catalogs?: readonly { catalogAccountId: string | null; name: string }[]
		trigger?: Snippet<[() => void, boolean]>
	} = $props()
	let modal: { openModal: () => void } | undefined = $state()
	export function open() {
		modal?.openModal()
	}
</script>

<FormFeedback {view} section="readiness" {onRetryReadiness} />
<FormModal
	bind:this={modal}
	{trigger}
	{scope}
	label={labels.add}
	{view}
	{onopen}
	{onsubmit}
	{onreset}
>
	{#snippet fields(form)}
		{#if catalogs.length > 0}
			<Select
				label={labels.account}
				id="category-catalog"
				name="catalogAccountId"
				defaultValue={catalogs[0]?.catalogAccountId ?? ''}
				disabled={!form.fieldsEditable}
			>
				{#each catalogs as catalog (catalog.catalogAccountId)}
					<option value={catalog.catalogAccountId ?? ''}>{catalog.name}</option>
				{/each}
			</Select>
		{/if}
		<InputText
			label={labels.name}
			id="category-name"
			name="name"
			required
			disabled={!form.fieldsEditable}
		/>
		{#if fixedKind}
			<input type="hidden" name="kind" value={fixedKind} />
		{:else}
			<Select
				label={labels.kind}
				id="category-kind"
				name="kind"
				required
				disabled={!form.fieldsEditable}
				defaultValue={EXPENSE}
			>
				<option value={EXPENSE}>{labels.expense}</option>
				<option value={INCOME}>{labels.income}</option>
			</Select>
		{/if}
	{/snippet}
	{#snippet feedback(view)}
		<FormFeedback {view} section="all" />
	{/snippet}
</FormModal>
