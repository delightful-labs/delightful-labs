<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import { TagManager } from 'delightful-ui'
	import type { Category } from '#lib/queries.js'
	import { normalizedName } from '#lib/domain/names.js'
	import { getLocale } from '#lib/paraglide/runtime.js'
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
		categories,
		counts,
		manageableCategoryIds,
		archiveView,
		onManage,
		onEditOpen,
		scope
	}: {
		categories: readonly Category[]
		counts: ReadonlyMap<string, { transactions: number; tags: number }>
		manageableCategoryIds: readonly string[]
		archiveView: ManagementView<ClassificationManagementValue>
		onEditOpen?: (() => void) | undefined
		scope?: unknown
		onManage: (change: {
			id: string
			action: 'rename' | 'archive' | 'restore'
			name?: string
		}) => void
	} = $props()
	const numbers = $derived(new Intl.NumberFormat(getLocale()))
</script>

{#if !categories.length}<p>
		{m['labels.no_subjects_yet']({ subjects: m['nouns.category']({ count: 2 }) })}
	</p>{/if}
<TagManager
	{scope}
	editPresentation="dialog"
	onedit={onEditOpen}
	allowDelete={false}
	normalizeTag={normalizedName}
	rows={categories
		.filter((row) => !row.deleted)
		.map((row) => ({
			id: row.id,
			name: row.name,
			archived: !!row.archivedAt,
			readonly: !manageableCategoryIds.includes(row.id)
		}))}
	disabled={!archiveView.canSubmit}
	labels={{
		name: m['nouns.category']({ count: 2 }),
		filter: m['labels.status_subject']({ subject: m['nouns.archive']({ count: 1 }) }),
		actions: m['labels.actions'](),
		search: m['actions.search_subject']({ subject: m['nouns.category']({ count: 2 }) }),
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
		{@const row = categories.find((row) => row.id === id)}
		{#if row}<AppLink href={withQueryParams(transactionPages[row.kind].path, { category: id })}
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
		<th scope="col">{m['nouns.transaction']({ count: 2 })}</th>
		<th scope="col">{m['nouns.tag']({ count: 2 })}</th>
	{/snippet}
	{#snippet details(id)}
		{@const category = categories.find((row) => row.id === id)}
		{#if category}
			<td
				>{category.kind === 'expense'
					? m['nouns.expense']({ count: 2 })
					: m['nouns.income']({ count: 1 })}</td
			>
			<td>{numbers.format(counts.get(id)?.transactions ?? 0)}</td>
			<td>{numbers.format(counts.get(id)?.tags ?? 0)}</td>
		{/if}
	{/snippet}
</TagManager>
