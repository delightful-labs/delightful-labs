<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import type { WorkerClassificationRows } from '#lib/contracts/worker-forms.js'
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
		rows
	}: {
		categories: readonly Category[]
		rows: WorkerClassificationRows['category']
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
		{m['labels.no_subjects_yet']({ subjects: m['nouns.category']({ count: 2 }) })}
	</p>{/if}
<TagManager
	normalizeTag={normalizedName}
	rows={rows.map((row) => ({ ...row, readonly: !manageableCategoryIds.includes(row.id) }))}
	disabled={!archiveView.canSubmit}
	labels={{
		name: m['nouns.category']({ count: 2 }),
		filter: m['labels.status_subject']({ subject: m['nouns.archive']({ count: 1 }) }),
		actions: m['labels.actions'](),
		search: m['actions.search_subject']({ subject: m['nouns.category']({ count: 2 }) }),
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
		<th scope="col">{m['nouns.transaction']({ count: 2 })}</th>
		<th scope="col">{m['nouns.tag']({ count: 2 })}</th>
	{/snippet}
	{#snippet details(id)}
		{@const category = categories.find((row) => row.id === id)}
		{#if category}
			<td>{rows.find((row) => row.id === id)?.kindLabel}</td>
			<td>{numbers.format(counts.get(id)?.transactions ?? 0)}</td>
			<td>{numbers.format(counts.get(id)?.tags ?? 0)}</td>
		{/if}
	{/snippet}
</TagManager>
