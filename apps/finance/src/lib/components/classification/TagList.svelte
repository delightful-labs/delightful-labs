<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { tagComparisonKey } from 'delightful-tags'
	import { TagManager } from 'delightful-ui'
	import type { Tag } from '#lib/queries.js'
	import type {
		ManagementView,
		ClassificationManagementValue
	} from '#lib/contracts/management-contract.js'
	import AppLink from '../navigation/AppLink.svelte'
	import { transactionPages } from '#lib/domain/transaction-kind.js'
	import { withQueryParams } from '#lib/domain/query-params.js'
	import TableActionContent from '../shared/TableActionContent.svelte'
	import FormFeedback from '../forms/FormFeedback.svelte'
	let {
		tags,
		categoryNames,
		archiveView,
		onManage,
		onEditOpen,
		scope,
		manageableTagIds = []
	}: {
		tags: readonly Tag[]
		categoryNames: ReadonlyMap<string, string>
		manageableTagIds?: readonly string[] | undefined
		archiveView: ManagementView<ClassificationManagementValue>
		onEditOpen?: (() => void) | undefined
		scope?: unknown
		onManage: (change: {
			id: string
			action: 'rename' | 'archive' | 'restore'
			name?: string
		}) => void
	} = $props()
</script>

{#if !tags.length}<p>
		{m['labels.no_subjects_yet']({ subjects: m['nouns.tag']({ count: 2 }) })}
	</p>{/if}
<TagManager
	{scope}
	editPresentation="dialog"
	onedit={onEditOpen}
	allowDelete={false}
	normalizeTag={tagComparisonKey}
	rows={tags.map((row) => ({
		id: row.id,
		name: row.name,
		archived: !!row.archivedAt,
		readonly: !manageableTagIds.includes(row.id)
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
		archive: (name) => m['actions.archive_subject']({ subject: name }),
		restore: (name) => m['actions.restore_subject']({ subject: name }),
		delete: (name) => m['actions.delete_subject']({ subject: name }),
		save: m['actions.save'](),
		cancel: m['actions.cancel']()
	}}
	onchange={(change) => {
		if (change.action !== 'delete') onManage({ ...change, action: change.action })
	}}
>
	{#snippet feedback()}<FormFeedback view={archiveView} section="all" />{/snippet}
	{#snippet rowName(id, name)}
		{@const row = tags.find((row) => row.id === id)}
		{#if row}<AppLink href={withQueryParams(transactionPages[row.kind].path, { tag: id })}
				>{name}</AppLink
			>{:else}{name}{/if}
	{/snippet}
	{#snippet actionContent(action, label)}
		<TableActionContent {action} {label} />
	{/snippet}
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
