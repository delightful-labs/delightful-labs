import { expect, it } from 'vitest'
import { tagNameSchema, tagKey, tagComparisonKey, projectTags, tagOperationSchema } from './tags.js'
import type { TagOperation } from './tags.js'
import { matchesLibraryFilter } from './organization.js'
import type { LibraryArticle } from '../contracts/articles.js'
const article = crypto.randomUUID(),
	libraryId = crypto.randomUUID()
const row: LibraryArticle = {
	readingProgress: 0,
	id: article,
	title: 'Saved',
	url: 'https://example.com',
	readable: false,
	createdAt: '2026-01-01',
	failure: null
}
function tag(name: string, assigned = true, parents: string[] = []): TagOperation {
	return {
		id: crypto.randomUUID(),
		libraryId,
		documentId: article,
		field: 'tag',
		value: name,
		name,
		key: tagKey(name),
		assigned,
		parents
	}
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
it('merges concurrent spellings into one vocabulary and keeps independent tag memberships', () => {
	const a = tag('Straße'),
		b = tag('STRASSE'),
		c = tag('Reading')
	const rows = projectTags([row], [a, b, c])
	expect(rows[0]?.tags).toHaveLength(2)
	const remove = tag('strasse', false, [a.id, b.id])
	const next = projectTags([row], [a, b, c, remove])
	expect(next[0]?.tags?.map((t) => t.key)).toEqual([tagKey('Reading')])
	expect(next[0]?.tagVocabulary).toHaveLength(2)
})
it('validates tag identity, desired membership and exactly one native parent', () => {
	const a = tag('Reading')
	const raw = { ...a, documentId: article, parents: '[]' }
	expect(tagOperationSchema.safeParse(raw).success).toBe(true)
	expect(tagOperationSchema.safeParse({ ...raw, key: 'wrong' }).success).toBe(false)
	expect(tagOperationSchema.safeParse({ ...raw, documentId: null }).success).toBe(false)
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
it('keeps tag histories on their owning Document without attachment aliases', () => {
	const other = { ...row, id: crypto.randomUUID() },
		assigned = tag('Reading'),
		removed = tag('READING', false, [assigned.id]),
		retained = tag('Work'),
		unrelated = { ...tag('Other'), documentId: other.id }
	const rows = projectTags([row, other], [assigned, removed, retained, unrelated])
	expect(rows[0]?.tags?.map((tag) => tag.key)).toEqual([tagKey('Work')])
	expect(rows[1]?.tags?.map((tag) => tag.key)).toEqual([tagKey('Other')])
})
