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

export function classificationRows(kind: 'category' | 'tag', observation: ManagementObservation) {
	const rows =
		kind === 'category' ? observation.categories.filter((row) => !row.deleted) : observation.tags
	return rows.map((row) => ({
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
