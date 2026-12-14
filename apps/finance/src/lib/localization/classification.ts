import { m } from '../paraglide/messages.js'
import type { Category, Tag } from '../queries.js'
import type { ManagementObservation } from '../contracts/management-contract.js'

export function classificationSubject(kind: 'category' | 'tag', count = 1): string {
	if (kind === 'category') return m['nouns.category']({ count })
	return m['nouns.tag']({ count })
}
function classificationCategoryLabel(row: Category | Tag, categories: readonly Category[]): string {
	const subject = m['nouns.category']({ count: 1 })
	if (!('categoryId' in row) || !row.categoryId) return m['labels.no_subject']({ subject })
	return (
		categories.find((category) => category.id === row.categoryId && !category.deleted)?.name ??
		m['status.unavailable_subject']({ subject })
	)
}

export function classificationLabels(kind: 'category' | 'tag', observation: ManagementObservation) {
	const subject = ({ count }: { count: number }) => classificationSubject(kind, count)
	const rows =
		kind === 'category' ? observation.categories.filter((row) => !row.deleted) : observation.tags
	return {
		loading: m['status.loading_subject']({ subject: subject({ count: 2 }) }),
		error: m['errors.load_subject']({ subject: subject({ count: 2 }) }),
		form: {
			add: m['actions.add_subject']({ subject: subject({ count: 1 }) }),
			account: m['nouns.account']({ count: 1 }),
			name: m['labels.subject_name']({ subject: subject({ count: 1 }) }),
			kind: m['labels.subject_type']({ subject: m['nouns.transaction']({ count: 1 }) }),
			expense: m['nouns.expense']({ count: 2 }),
			income: m['nouns.income']({ count: 1 }),
			kindHelp: m['forms.select_subject']({
				subject: m['labels.subject_type']({ subject: m['nouns.transaction']({ count: 1 }) })
			}),
			category: m['nouns.category']({ count: 1 }),
			noCategory: m['labels.no_subject']({ subject: m['nouns.category']({ count: 1 }) })
		},
		name: subject({ count: 2 }),
		filter: m['labels.status_subject']({ subject: m['nouns.archive']({ count: 1 }) }),
		actions: m['labels.actions'](),
		search: m['actions.search_subject']({ subject: subject({ count: 2 }) }),
		active: m['archive_filter.active'](),
		archived: m['archive_filter.archived'](),
		all: m['archive_filter.all'](),
		save: m['actions.save'](),
		cancel: m['actions.cancel'](),
		empty: m['labels.no_subjects_yet']({ subjects: subject({ count: 2 }) }),
		kind: m['labels.subject_type']({ subject: m['nouns.transaction']({ count: 1 }) }),
		transactions: m['nouns.transaction']({ count: 2 }),
		tags: m['nouns.tag']({ count: 2 }),
		category: m['nouns.category']({ count: 1 }),
		rows: rows.map((row) => ({
			id: row.id,
			name: row.name,
			archived: !!row.archivedAt,
			kindLabel:
				row.kind === 'expense' ? m['nouns.expense']({ count: 2 }) : m['nouns.income']({ count: 1 }),
			categoryLabel: classificationCategoryLabel(row, observation.categories),
			actions: {
				edit: m['actions.edit_subject']({ subject: row.name }),
				archive: m['actions.archive_subject']({ subject: row.name }),
				restore: m['actions.restore_subject']({ subject: row.name }),
				delete: m['actions.delete_subject']({ subject: row.name })
			}
		}))
	}
}
