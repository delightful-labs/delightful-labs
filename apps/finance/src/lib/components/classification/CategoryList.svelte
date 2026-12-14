<script lang="ts">
	import type { WorkerClassificationLabels } from '#lib/contracts/worker-forms.js'
	import { TagManager } from 'delightful-ui'
	import type { Category } from '#lib/queries.js'
	import { normalizedName } from '#lib/domain/names.js'
	import { getLocale } from '#lib/paraglide/runtime.js'
	import type {
		ManagementView,
		ClassificationManagementValue
	} from '#lib/contracts/management-contract.js'
	import FormFeedback from '../forms/FormFeedback.svelte'

	let {
		categories,
		counts,
		manageableCategoryIds,
		archiveView,
		onManage,
		labels
	}: {
		categories: readonly Category[]
		labels: WorkerClassificationLabels['category']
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

<FormFeedback view={archiveView} section="result" />
{#if !categories.length}<p>
		{labels.empty}
	</p>{/if}
<TagManager
	normalizeTag={normalizedName}
	rows={labels.rows.map((row) => ({ ...row, readonly: !manageableCategoryIds.includes(row.id) }))}
	disabled={!archiveView.canSubmit}
	{labels}
	onchange={onManage}
>
	{#snippet headers()}
		<th scope="col">{labels.kind}</th>
		<th scope="col">{labels.transactions}</th>
		<th scope="col">{labels.tags}</th>
	{/snippet}
	{#snippet details(id)}
		{@const category = categories.find((row) => row.id === id)}
		{#if category}
			<td>{labels.rows.find((row) => row.id === id)?.kindLabel}</td>
			<td>{numbers.format(counts.get(id)?.transactions ?? 0)}</td>
			<td>{numbers.format(counts.get(id)?.tags ?? 0)}</td>
		{/if}
	{/snippet}
</TagManager>
