<script lang="ts">
	import {
		classificationManagementRow,
		classificationManagementLabels
	} from './management-presentation.js'
	import { EXPENSE } from '#lib/domain/transaction-kind.js'
	import { TagManager } from 'delightful-ui'
	import type { Category } from '#lib/queries.js'
	import { normalizedName } from '#lib/domain/names.js'
	import { getLocale } from '#lib/paraglide/runtime.js'
	import type {
		ManagementView,
		ClassificationManagementValue
	} from '#lib/contracts/management-contract.js'
	import { formReasonText } from '#lib/forms/form-messages.js'
	import FormFeedback from '../forms/FormFeedback.svelte'
	import { m } from '#lib/paraglide/messages.js'

	let {
		categories,
		counts,
		manageableCategoryIds,
		archiveView,
		onManage
	}: {
		categories: readonly Category[]
		counts: ReadonlyMap<string, { transactions: number; tags: number }>
		manageableCategoryIds: readonly string[]
		archiveView: ManagementView<ClassificationManagementValue>
		onManage: (change: {
			id: string
			action: 'rename' | 'archive' | 'restore' | 'delete'
			name?: string
		}) => void
	} = $props()
	const numbers = $derived(new Intl.NumberFormat(getLocale()))
</script>

<FormFeedback
	view={archiveView}
	subject={m['nouns.category']({ count: 1 })}
	reasonText={(reason) => formReasonText[reason]()}
	invalidMessage={m['forms.enter_subject']({
		subject: m['labels.subject_name']({ subject: m['nouns.category']({ count: 1 }) })
	})}
	successMessage={(value) =>
		m[value.message]({ subject: m['nouns.category']({ count: 1 }), name: value.name })}
	section="result"
/>
{#if !categories.length}<p>
		{m['labels.no_subjects_yet']({ subjects: m['nouns.category']({ count: 2 }) })}
	</p>{/if}
<TagManager
	normalizeTag={normalizedName}
	rows={categories.map((category) => ({
		...classificationManagementRow(category),
		readonly: !manageableCategoryIds.includes(category.id)
	}))}
	disabled={!archiveView.canSubmit}
	labels={classificationManagementLabels(m['nouns.category']({ count: 2 }))}
	onchange={onManage}
>
	{#snippet headers()}
		<th scope="col"
			>{m['labels.subject_type']({ subject: m['nouns.transaction']({ count: 1 }) })}</th
		>
		<th scope="col">{m['nouns.transaction']({ count: 2 })}</th>
		<th scope="col">{m['nouns.tag']({ count: 2 })}</th>
	{/snippet}
	{#snippet details(id)}
		{@const category = categories.find((row) => row.id === id)}
		{#if category}
			<td
				>{category.kind === EXPENSE
					? m['nouns.expense']({ count: 2 })
					: m['nouns.income']({ count: 1 })}</td
			>
			<td>{numbers.format(counts.get(id)?.transactions ?? 0)}</td>
			<td>{numbers.format(counts.get(id)?.tags ?? 0)}</td>
		{/if}
	{/snippet}
</TagManager>
