<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import type { Snippet } from 'svelte'
	import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
	import { InputText, Select } from 'delightful-ui'
	import type { Category } from '#lib/queries.js'
	import type { ManagementView } from '#lib/contracts/management-contract.js'
	import FormModal from '../forms/FormModal.svelte'
	import FormFeedback from '../forms/FormFeedback.svelte'
	let {
		scope,
		view,
		onopen,
		onsubmit,
		onreset,
		onRetryReadiness,
		fixedKind,
		accountId,
		creationAccounts = [],
		trigger
	}: {
		scope: unknown
		view: ManagementView<Category>
		onopen: () => void
		onsubmit: (event: SubmitEvent) => void
		onreset: (event: Event) => void
		onRetryReadiness: () => void
		fixedKind?: Category['kind']
		accountId?: string | undefined
		creationAccounts?: readonly { accountId: string | null; name: string }[]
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
	label={m['actions.add_subject']({ subject: m['nouns.category']({ count: 1 }) })}
	{view}
	{onopen}
	{onsubmit}
	{onreset}
>
	{#snippet fields(form)}
		{#if accountId}
			<input type="hidden" name="accountId" value={accountId} />
		{:else if creationAccounts.length > 0}
			<Select
				label={m['nouns.account']({ count: 1 })}
				id="category-target"
				name="accountId"
				defaultValue={creationAccounts[0]?.accountId ?? ''}
				disabled={!form.fieldsEditable}
			>
				{#each creationAccounts as target (target.accountId)}
					<option value={target.accountId ?? ''}>{target.name}</option>
				{/each}
			</Select>
		{/if}
		<InputText
			label={m['labels.subject_name']({ subject: m['nouns.category']({ count: 1 }) })}
			id="category-name"
			name="name"
			required
			disabled={!form.fieldsEditable}
		/>
		{#if fixedKind}
			<input type="hidden" name="kind" value={fixedKind} />
		{:else}
			<Select
				label={m['labels.subject_type']({ subject: m['nouns.transaction']({ count: 1 }) })}
				id="category-kind"
				name="kind"
				required
				disabled={!form.fieldsEditable}
				defaultValue={EXPENSE}
			>
				<option value={EXPENSE}>{m['nouns.expense']({ count: 2 })}</option>
				<option value={INCOME}>{m['nouns.income']({ count: 1 })}</option>
			</Select>
		{/if}
	{/snippet}
	{#snippet feedback(view)}
		<FormFeedback {view} section="all" />
	{/snippet}
</FormModal>
