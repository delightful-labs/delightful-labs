import { tagManagementRefusal } from './organization.js'
import { expect, it } from 'vitest'
import type { OrganizationRequest } from './organization.js'
import { matchesLibraryFilter, organizationRequestSchema } from './organization.js'
import type { LibraryArticle } from '../contracts/articles.js'
const id = crypto.randomUUID()
const row: LibraryArticle = {
	id,
	readingProgress: 0,
	title: 'Article',
	url: null,
	readable: true,
	createdAt: '',
	failure: null,
	status: 'later',
	favorite: true
}
it('combines reading status and favorites with AND and excludes Trash from active views', () => {
	expect(matchesLibraryFilter(row, 'all', true)).toBe(true)
	expect(matchesLibraryFilter(row, 'later', true)).toBe(true)
	expect(matchesLibraryFilter(row, 'inbox', true)).toBe(false)
	expect(matchesLibraryFilter({ ...row, favorite: false }, 'later', true)).toBe(false)
	expect(matchesLibraryFilter({ ...row, trashed: true }, 'later', false)).toBe(false)
	expect(matchesLibraryFilter({ ...row, trashed: true }, 'trash', true)).toBe(true)
})
it('rejects invalid status, nonboolean favorite and malformed identities without coercion', () => {
	for (const request of [
		{ id, field: 'status', value: 'trash' },
		{ id, field: 'favorite', value: 'true' },
		{ id: 'bad', field: 'trashed', value: true }
	])
		expect(organizationRequestSchema.safeParse(request).success).toBe(false)
})

it.each([
	{ field: 'tagName', duplicate: false, deleted: false, reason: undefined },
	{ field: 'tagName', duplicate: true, deleted: false, reason: 'duplicateName' },
	{ field: 'tagArchived', duplicate: true, deleted: false, reason: 'duplicateName' },
	{ field: 'tagDeleted', duplicate: false, deleted: true, reason: 'unavailableReference' },
	{ field: 'tagDeleted', duplicate: false, deleted: false, reason: undefined }
] satisfies {
	field: 'tagName' | 'tagArchived' | 'tagDeleted'
	duplicate: boolean
	deleted: boolean
	reason: string | undefined
}[])(
	'assesses global $field with duplicate=$duplicate deleted=$deleted',
	({ field, duplicate, deleted, reason }) => {
		const row = {
			id: 'existing',
			key: 'cf-1.1.2:work',
			archivedAt: field === 'tagArchived' ? new Date() : null,
			$deletedAt: deleted ? new Date() : null
		}
		const request: OrganizationRequest =
			field === 'tagName'
				? { id: row.id, field, value: 'WORK' }
				: field === 'tagArchived'
					? { id: row.id, field, value: false }
					: { id: row.id, field, value: true }
		expect(
			tagManagementRefusal(
				request,
				duplicate ? [row, { ...row, id: 'other', archivedAt: null, $deletedAt: null }] : [row]
			)
		).toBe(reason)
	}
)
