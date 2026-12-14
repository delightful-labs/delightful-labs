<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import type { WorkerClassificationRows } from '#lib/contracts/worker-forms.js'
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
		rows
	}: {
		tags: readonly Tag[]
		rows: WorkerClassificationRows['tag']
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
		{m['labels.no_subjects_yet']({ subjects: m['nouns.tag']({ count: 2 }) })}
	</p>{/if}
<TagManager
	normalizeTag={tagComparisonKey}
	rows={rows.map((row) => ({ ...row, deletable: deletableTagIds.includes(row.id) }))}
	disabled={!archiveView.canSubmit}
	readonly={archiveView.readiness.kind === 'blocked' && archiveView.readiness.reason === 'readOnly'}
	labels={{
		name: m['nouns.tag']({ count: 2 }),
		filter: m['labels.status_subject']({ subject: m['nouns.archive']({ count: 1 }) }),
		actions: m['labels.actions'](),
		search: m['actions.search_subject']({ subject: m['nouns.tag']({ count: 2 }) }),
		active: m['archive_filter.active'](),
		archived: m['archive_filter.archived'](),
		all: m['archive_filter.all'](),
		save: m['actions.save'](),
		cancel: m['actions.cancel']()
	}}
	onchange={onManage}
>
	{#snippet headers()}
		<th scope="col"
			>{m['labels.subject_type']({ subject: m['nouns.transaction']({ count: 1 }) })}</th
		>
		<th scope="col">{m['nouns.category']({ count: 1 })}</th>
	{/snippet}
	{#snippet details(id)}
		{@const tag = tags.find((row) => row.id === id)}
		{#if tag}
			<td>{rows.find((row) => row.id === id)?.kindLabel}</td>
			<td>{rows.find((row) => row.id === id)?.categoryLabel}</td>
		{/if}
	{/snippet}
</TagManager>
