import type { ComponentProps } from 'svelte'
import type { TagManager } from 'delightful-ui'
import type { Category } from '../../queries.js'
import { m } from '../../paraglide/messages.js'

export function classificationManagementRow(entry: Pick<Category, 'id' | 'name' | 'archivedAt'>) {
	return { id: entry.id, name: entry.name, archived: !!entry.archivedAt }
}

/** Resolve existing approved copy at render time for the current locale. */
export function classificationManagementLabels(
	name: string
): ComponentProps<typeof TagManager>['labels'] {
	return {
		name,
		filter: m['labels.status_subject']({ subject: m['nouns.archive']({ count: 1 }) }),
		actions: m['labels.actions'](),
		search: m['actions.search_subject']({ subject: name }),
		active: m['archive_filter.active'](),
		archived: m['archive_filter.archived'](),
		all: m['archive_filter.all'](),
		edit: (name) => m['actions.edit_subject']({ subject: name }),
		save: m['actions.save'](),
		archive: (name) => m['actions.archive_subject']({ subject: name }),
		restore: (name) => m['actions.restore_subject']({ subject: name }),
		delete: (name) => m['actions.delete_subject']({ subject: name }),
		cancel: m['actions.cancel']()
	}
}
