<script lang="ts">
	import { tagComparisonKey } from 'delightful-tags'
	import { TagManager } from 'delightful-ui'
	import type { Tag } from '#lib/queries.js'
	import type {
		ManagementView,
		ClassificationManagementValue
	} from '#lib/contracts/management-contract.js'
	import { m } from '#lib/paraglide/messages.js'
	import { formReasonText } from '#lib/forms/form-messages.js'
	import FormFeedback from '../forms/FormFeedback.svelte'
	let {
		tags,
		categoryNames,
		archiveView,
		onManage,
		deletableTagIds = []
	}: {
		tags: readonly Tag[]
		categoryNames: ReadonlyMap<string, string>
		deletableTagIds?: readonly string[] | undefined
		archiveView: ManagementView<ClassificationManagementValue>
		onManage: (change: {
			id: string
			action: 'rename' | 'archive' | 'restore' | 'delete'
			name?: string
		}) => void
	} = $props()
</script>

<FormFeedback
	view={archiveView}
	subject={m['nouns.tag']({ count: 1 })}
	reasonText={(reason) => formReasonText[reason]()}
	section="result"
	successMessage={(value) =>
		m[value.message]({ subject: m['nouns.tag']({ count: 1 }), name: value.name })}
/>
{#if !tags.length}<p>
		{m['labels.no_subjects_yet']({ subjects: m['nouns.tag']({ count: 2 }) })}
	</p>{/if}
<TagManager
	normalizeTag={tagComparisonKey}
	rows={tags.map((tag) => ({
		id: tag.id,
		name: tag.name,
		archived: !!tag.archivedAt,
		deletable: deletableTagIds.includes(tag.id)
	}))}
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
		edit: (name) => m['actions.edit_subject']({ subject: name }),
		save: m['actions.save'](),
		archive: (name) => m['actions.archive_subject']({ subject: name }),
		restore: (name) => m['actions.restore_subject']({ subject: name }),
		delete: (name) => m['actions.delete_subject']({ subject: name }),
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
			<td
				>{tag.kind === 'expense'
					? m['nouns.expense']({ count: 2 })
					: m['nouns.income']({ count: 1 })}</td
			>
			<td
				>{tag.categoryId
					? (categoryNames.get(tag.categoryId) ??
						m['status.unavailable_subject']({ subject: m['nouns.category']({ count: 1 }) }))
					: m['labels.no_subject']({ subject: m['nouns.category']({ count: 1 }) })}</td
			>
		{/if}
	{/snippet}
</TagManager>
