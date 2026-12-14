<script lang="ts">
	import type { WorkerClassificationLabels } from '#lib/contracts/worker-forms.js'
	import { tagComparisonKey } from 'delightful-tags'
	import { TagManager } from 'delightful-ui'
	import type { Tag } from '#lib/queries.js'
	import type {
		ManagementView,
		ClassificationManagementValue
	} from '#lib/contracts/management-contract.js'
	import FormFeedback from '../forms/FormFeedback.svelte'
	let {
		tags,
		archiveView,
		onManage,
		deletableTagIds = [],
		labels
	}: {
		tags: readonly Tag[]
		labels: WorkerClassificationLabels['tag']
		deletableTagIds?: readonly string[] | undefined
		archiveView: ManagementView<ClassificationManagementValue>
		onManage: (change: {
			id: string
			action: 'rename' | 'archive' | 'restore' | 'delete'
			name?: string
		}) => void
	} = $props()
</script>

<FormFeedback view={archiveView} section="result" />
{#if !tags.length}<p>
		{labels.empty}
	</p>{/if}
<TagManager
	normalizeTag={tagComparisonKey}
	rows={labels.rows.map((row) => ({ ...row, deletable: deletableTagIds.includes(row.id) }))}
	disabled={!archiveView.canSubmit}
	readonly={archiveView.readiness.kind === 'blocked' && archiveView.readiness.reason === 'readOnly'}
	{labels}
	onchange={onManage}
>
	{#snippet headers()}
		<th scope="col">{labels.kind}</th>
		<th scope="col">{labels.category}</th>
	{/snippet}
	{#snippet details(id)}
		{@const tag = tags.find((row) => row.id === id)}
		{#if tag}
			<td>{labels.rows.find((row) => row.id === id)?.kindLabel}</td>
			<td>{labels.rows.find((row) => row.id === id)?.categoryLabel}</td>
		{/if}
	{/snippet}
</TagManager>
