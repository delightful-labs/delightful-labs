import { documentReadingStatusSchema } from './document-schema.js'
import { z } from 'zod'
import { tagRequestSchema, tagKey } from './tags.js'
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
/** The native transaction supplies the current vocabulary in this library. */
export function tagManagementRefusal(
	request: OrganizationRequest,
	tags: readonly {
		id: string
		key: string
		archivedAt?: Date | null
		$deletedAt?: Date | null
	}[]
) {
	const row = tags.find((tag) => tag.id === request.id)
	if (request.field !== 'tagCreate' && (!row || row.$deletedAt)) return 'unavailableReference'
	if (
		request.field !== 'tagCreate' &&
		request.field !== 'tagName' &&
		!(request.field === 'tagArchived' && !request.value)
	)
		return undefined
	const key =
		request.field === 'tagCreate' || request.field === 'tagName' ? tagKey(request.value) : row?.key
	if (
		tags.some(
			(tag) =>
				(request.field === 'tagCreate' || tag.id !== request.id) &&
				!tag.$deletedAt &&
				!tag.archivedAt &&
				tag.key === key
		)
	)
		return 'duplicateName'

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
