import { expect, it } from 'vitest'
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
