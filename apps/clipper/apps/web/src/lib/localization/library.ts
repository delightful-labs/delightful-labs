import { t, action, noun } from './index.js'
import { libraryViews, articleStatuses } from '../capture/organization.js'
import type { LibraryArticle } from '../contracts/articles.js'
import type { LibraryControlLabels } from '../contracts/library.js'
import type { ComponentProps } from 'svelte'
import type { TagManager } from 'delightful-ui'
import { readerControlLabels, readingProgressText } from './reader.js'
import { annotationLabels } from './annotations.js'
import { previewLabels } from './publication.js'
import type { selectLibraryView } from '../machines/capture/library.js'

export function libraryControlText(): LibraryControlLabels {
	return {
		heading: t('library.heading'),
		openTags: action('open', 'tag', 2),
		search: action('search', 'article', 2),
		filter: action('filter', 'article', 2),
		retry: t('actions.retry'),
		tags: noun('tag', 2),
		tag: noun('tag'),
		addTag: action('add', 'tag'),
		more: action('show', 'article', 2),
		capture: {
			add: action('add', 'link'),
			restore: action('restore', 'article'),
			url: t('capture.url_label'),
			close: t('actions.close')
		},
		import: {
			add: action('import', 'book'),
			open: action('open', 'book'),
			cancel: t('actions.cancel')
		},
		filters: {
			status: t('library.status_label'),
			tags: noun('tag', 2),
			favorites: t('library.views.favorites'),
			options: libraryViews.map((value) => ({
				value,
				label: value === 'trash' ? noun('trash') : t(`library.views.${value}`)
			}))
		}
	}
}
export function libraryTagText(): ComponentProps<typeof TagManager>['labels'] {
	return {
		name: noun('tag', 2),
		search: action('search', 'tag', 2),
		filter: t('library.status_label'),
		actions: t('labels.actions'),
		active: t('archive_filter.active'),
		archived: t('archive_filter.archived'),
		all: t('archive_filter.all'),
		save: action('save', 'tag'),
		cancel: t('actions.cancel')
	}
}
export function articleControlLabels(row: LibraryArticle) {
	return {
		progress: readingProgressText(row.readingProgress),
		manage: row.contentKind === 'epub' ? action('manage', 'book') : t('library.article_actions'),
		retry: t('actions.retry'),
		status: t('library.status_label'),
		statuses: articleStatuses.map((value) => ({ value, label: t(`library.views.${value}`) })),
		favorite: t(row.favorite ? 'library.unfavorite' : 'library.favorite'),
		trash: row.trashed ? action('restore', 'article') : action('move_to', 'trash'),
		tags: noun('tag', 2)
	}
}
export type ArticleControlLabels = ReturnType<typeof articleControlLabels>

/** Add fixed copy to the already selected workflow view; no machine-state decisions. */
export function prepareLibraryView(view: ReturnType<typeof selectLibraryView>) {
	return {
		...view,
		labels: libraryControlText(),
		tagLabels: libraryTagText(),
		articleLabels: Object.fromEntries(view.rows.map((row) => [row.id, articleControlLabels(row)])),
		readerExperience: { ...view.readerExperience, labels: readerControlLabels() },
		annotations: {
			...view.annotations,
			labels: annotationLabels(),
			preview: { ...view.annotations.preview, labels: previewLabels() }
		}
	}
}
