import { expect, it } from 'vitest'
import { articleId } from './source.js'
import { tagIdentity, projectNativeTags, tagSelectionChange } from './tags.js'
import { projectLibraryArticles } from './library-articles.js'
import { fixtureDocument } from './fixtures.test-support.js'
it('retains article identity and separates versioned tag scopes with Unicode equivalence', async () => {
	const library = '00000000-0000-4000-8000-000000000001',
		document = '00000000-0000-4000-8000-000000000002'
	// Fixed pre-extraction article identity; do not recompute this compatibility oracle.
	expect(await articleId(library, 'https://example.com/path')).toBe(
		'08918515-423b-8ad7-9abf-11cb968c4ca0'
	)
	const first = await tagIdentity(library, document, 'Straße'),
		equivalent = await tagIdentity(library, document, 'STRASSE')
	expect(first).toEqual(equivalent)
	expect(first.tagId).not.toBe(first.membershipId)
	expect((await tagIdentity(library, crypto.randomUUID(), 'Straße')).tagId).toBe(first.tagId)
	expect((await tagIdentity(crypto.randomUUID(), document, 'Straße')).tagId).not.toBe(first.tagId)
	expect((await tagIdentity(library, crypto.randomUUID(), 'Straße')).membershipId).not.toBe(
		first.membershipId
	)
	expect(await tagIdentity(library, document, 'e\u0301')).toEqual(
		await tagIdentity(library, document, 'É')
	)
})
it('joins current memberships while retaining removed vocabulary and computing canonical form diffs', () => {
	const row = projectLibraryArticles([fixtureDocument()])[0]
	if (!row) throw new Error('Missing fixture document')
	const tag = {
		id: 'tag',
		libraryId: 'library',
		key: 'cf-1.1.2:strasse',
		name: 'Straße',
		memberships: [
			{ id: 'membership', libraryId: 'library', documentId: row.id, tagId: 'tag', assigned: false }
		]
	}
	const removed = projectNativeTags([row], [tag])[0]
	expect(removed?.tags).toEqual([])
	expect(removed?.tagVocabulary).toEqual([{ key: tag.key, name: tag.name }])
	const assigned = projectNativeTags(
		[row],
		[{ ...tag, memberships: [{ ...tag.memberships[0]!, assigned: true }] }]
	)[0]
	expect(assigned?.tags).toEqual(removed?.tagVocabulary)
	expect(tagSelectionChange(assigned?.tags ?? [], ['STRASSE'])).toEqual({ kind: 'unchanged' })
	expect(tagSelectionChange(assigned?.tags ?? [], [])).toEqual({
		kind: 'changed',
		name: 'Straße',
		assigned: false
	})
})
