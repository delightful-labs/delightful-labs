<script lang="ts">
	import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
	import { InputText, Select } from 'delightful-ui'
	import type { Tag, Category } from '#lib/queries.js'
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
		categories,
		catalogs = []
	}: {
		labels: WorkerClassificationLabels['tag']['form']
		scope: unknown
		view: ManagementView<Tag>
		onopen: () => void
		onsubmit: (event: SubmitEvent) => void
		onreset: (event: Event) => void
		onRetryReadiness: () => void
		categories: readonly Category[]
		catalogs?: readonly {
			catalogAccountId: string | null
			name: string
			categories: readonly Category[]
		}[]
	} = $props()
	let kind = $state<string>(EXPENSE)
	let categoryId = $state('')
	let catalogAccountId = $state('')
	const defaultCatalogAccountId = $derived(catalogs[0]?.catalogAccountId ?? '')
	const categoryOptions = $derived(
		catalogs.find((catalog) => (catalog.catalogAccountId ?? '') === catalogAccountId)?.categories ??
			categories
	)
	const draftRevision = $derived(view.draftRevision)
	$effect(() => {
		void scope
		void draftRevision
		kind = EXPENSE
		categoryId = ''
		catalogAccountId = defaultCatalogAccountId
	})
</script>

<FormFeedback {view} section="readiness" {onRetryReadiness} />
<FormModal {scope} label={labels.add} {view} {onopen} {onsubmit} {onreset}>
	{#snippet fields(form)}
		{#if catalogs.length > 0}
			<Select
				label={labels.account}
				id="tag-catalog"
				name="catalogAccountId"
				defaultValue={catalogs[0]?.catalogAccountId ?? ''}
				bind:value={catalogAccountId}
				disabled={!form.fieldsEditable}
				onchange={() => {
					categoryId = ''
				}}
			>
				{#each catalogs as catalog (catalog.catalogAccountId)}
					<option value={catalog.catalogAccountId ?? ''}>{catalog.name}</option>
				{/each}
			</Select>
		{/if}
		<InputText
			label={labels.name}
			id="tag-name"
			name="name"
			required
			disabled={!form.fieldsEditable}
		/>
		<Select
			label={labels.kind}
			id="tag-kind"
			name="kind"
			required
			defaultValue={EXPENSE}
			bind:value={kind}
			disabled={!form.fieldsEditable}
			onchange={() => {
				categoryId = ''
			}}
		>
			<option value={EXPENSE}>{labels.expense}</option>
			<option value={INCOME}>{labels.income}</option>
		</Select>
		<p>
			{labels.kindHelp}
		</p>
		<Select
			label={labels.category}
			id="tag-category"
			name="categoryId"
			defaultValue=""
			bind:value={categoryId}
			disabled={!form.fieldsEditable}
		>
			<option value="">{labels.noCategory}</option>
			{#each categoryOptions.filter((category) => category.kind === kind) as category (category.id)}
				<option value={category.id}
					>{category.name} ({category.kind === EXPENSE ? labels.expense : labels.income})</option
				>
			{/each}
		</Select>
	{/snippet}
	{#snippet feedback(view)}
		<FormFeedback {view} section="all" />
	{/snippet}
</FormModal>
