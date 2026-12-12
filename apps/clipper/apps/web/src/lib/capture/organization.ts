import type { TagChange } from 'delightful-tags'
import { documentReadingStatusSchema } from './document-schema.js'
import { z } from 'zod'
import { tagRequestSchema } from './tags.js'
import type { LibraryArticle } from '../contracts/articles.js'
export const articleStatuses = documentReadingStatusSchema.options
export const libraryViewSchema = z.enum(['all', ...articleStatuses, 'trash'])
export const libraryViews = libraryViewSchema.options
export type ArticleStatus = (typeof articleStatuses)[number]
export function isArticleStatus(value: string): value is ArticleStatus {
	return articleStatuses.some((status) => status === value)
}
export type LibraryView = (typeof libraryViews)[number]
const organizationTargetSchema = tagRequestSchema.pick({ id: true })
const articleStatusSchema = documentReadingStatusSchema
export const organizationRequestSchema = z.discriminatedUnion('field', [
	organizationTargetSchema.extend({ field: z.literal('status'), value: articleStatusSchema }),
	organizationTargetSchema.extend({ field: z.literal('favorite'), value: z.boolean() }),
	organizationTargetSchema.extend({ field: z.literal('trashed'), value: z.boolean() }),
	tagRequestSchema,
	organizationTargetSchema.extend({
		field: z.literal('tagName'),
		value: z.string().max(8192)
	}),
	organizationTargetSchema.extend({
		field: z.literal('tagCreate'),
		value: z.string().max(8192)
	}),
	organizationTargetSchema.extend({ field: z.literal('tagArchived'), value: z.boolean() }),
	organizationTargetSchema.extend({ field: z.literal('tagDeleted'), value: z.literal(true) })
])
export type OrganizationRequest = z.infer<typeof organizationRequestSchema>
export function isTagManagementRequest(request: OrganizationRequest) {
	return (
		request.field === 'tagCreate' ||
		request.field === 'tagName' ||
		request.field === 'tagArchived' ||
		request.field === 'tagDeleted'
	)
}
export function tagManagementChange(request: OrganizationRequest): TagChange | undefined {
	if (request.field === 'tagCreate')
		return { action: 'create', id: request.id, name: request.value }
	if (request.field === 'tagName') return { action: 'rename', id: request.id, name: request.value }
	if (request.field === 'tagArchived')
		return { action: request.value ? 'archive' : 'restore', id: request.id }
	if (request.field === 'tagDeleted') return { action: 'delete', id: request.id }
	return undefined
}

export function matchesLibraryFilter(
	row: Pick<LibraryArticle, 'status' | 'favorite' | 'trashed'>,
	view: LibraryView,
	favorites: boolean
) {
	return (
		(view === 'trash'
			? row.trashed === true
			: (row.trashed === true) !== true && (view === 'all' || (row.status ?? 'inbox') === view)) &&
		(!favorites || row.favorite === true)
	)
}
export function canOrganizeArticle(article: unknown, document: unknown) {
	return article != null || document != null
}

export function canRequestOrganization(rows: LibraryArticle[], request: OrganizationRequest) {
	if (!organizationRequestSchema.safeParse(request).success) return false
	if (isTagManagementRequest(request)) return true
	return rows.some((row) => row.id === request.id)
}
