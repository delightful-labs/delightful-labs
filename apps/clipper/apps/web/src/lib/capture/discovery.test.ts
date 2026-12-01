import { expect, it } from 'vitest'
import { tagNameSchema, tagKey, tagComparisonKey } from './tags.js'
import { matchesLibraryFilter } from './organization.js'
import type { LibraryArticle } from '../contracts/articles.js'
const article = crypto.randomUUID()
const row: LibraryArticle = {
	readingProgress: 0,
	id: article,
	title: 'Saved',
	url: 'https://example.com',
	readable: false,
	createdAt: '2026-01-01',
	failure: null
}
it('version-folds Unicode names while retaining accents and punctuation', () => {
	expect(tagKey(' Straße ')).toBe(tagKey('STRASSE'))
	expect(tagKey('ΟΣ')).toBe(tagKey('ος'))
	expect(tagKey('Cafe\u0301')).toBe(tagKey('Café'))
	expect(tagKey('cafe')).not.toBe(tagKey('café'))
	expect(tagKey('a-b')).not.toBe(tagKey('ab'))
	expect(tagNameSchema.parse('  Café ')).toBe('Café')
	expect(tagNameSchema.safeParse(' ').success).toBe(false)
	expect(tagNameSchema.safeParse('🦊'.repeat(64)).success).toBe(true)
	expect(tagNameSchema.safeParse('🦊'.repeat(65)).success).toBe(false)
})
it('Trash filters retain the independent reading status and favorite fields', () => {
	const trashed: LibraryArticle = { ...row, status: 'later', favorite: true, trashed: true }
	expect(matchesLibraryFilter(trashed, 'all', false)).toBe(false)
	expect(matchesLibraryFilter(trashed, 'trash', true)).toBe(true)
	const restored = { ...trashed, trashed: false }
	expect(matchesLibraryFilter(restored, 'later', true)).toBe(true)
	expect(matchesLibraryFilter(restored, 'trash', true)).toBe(false)
})

it('shares draft comparison and durable key folding without validating incomplete drafts', () => {
	for (const name of [' Straße ', 'STRASSE', 'Cafe\u0301', 'Café', 'ΟΣ', 'ος'])
		expect(tagKey(name)).toBe('cf-1.1.2:' + tagComparisonKey(name))
	expect(tagComparisonKey('')).toBe('')
	expect(tagComparisonKey('a'.repeat(65))).toBe('a'.repeat(65))
	expect(tagNameSchema.safeParse('a'.repeat(65)).success).toBe(false)
})
