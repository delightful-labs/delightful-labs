import { expect, it } from 'vitest'
import { articleId } from './source.js'
import { tagSelectionChange } from './tags.js'
import { emptyCollectionProjection, projectCollection } from './collection-projection.js'
import { fixtureDocument } from './fixtures.test-support.js'
it('retains the existing article identity', async () => {
	const library = '00000000-0000-4000-8000-000000000001'
	// Fixed pre-extraction article identity; do not recompute this compatibility oracle.
	expect(await articleId(library, 'https://example.com/path')).toBe(
		'08918515-423b-8ad7-9abf-11cb968c4ca0'
	)
})

it('joins current memberships while retaining removed vocabulary and computing canonical form diffs', () => {
	const row = fixtureDocument()
	const tag = {
		id: 'tag',
		libraryId: 'library',
		name: 'Straße',
		memberships: [
			{ id: 'membership', libraryId: 'library', documentId: row.id, tagId: 'tag', assigned: false }
		]
	}
	const removed = projectCollection([row], [tag], emptyCollectionProjection()).rows[0]
	expect(removed?.tags).toEqual([])
	expect(removed?.tagVocabulary).toEqual([{ id: tag.id, name: tag.name }])
	const assigned = projectCollection(
		[row],
		[{ ...tag, memberships: [{ ...tag.memberships[0]!, assigned: true }] }],
		emptyCollectionProjection()
	).rows[0]
	expect(assigned?.tags).toEqual(removed?.tagVocabulary)
	expect(tagSelectionChange(assigned?.tags?.map((tag) => tag.id) ?? [], ['tag'])).toEqual({
		kind: 'unchanged'
	})
	expect(tagSelectionChange(assigned?.tags?.map((tag) => tag.id) ?? [], [])).toEqual({
		kind: 'changed',
		id: 'tag',
		assigned: false
	})
})

it('keeps conflicting identities recoverable without duplicate filter keys or chips', () => {
	const row = fixtureDocument()
	const membership = {
		id: 'one',
		libraryId: 'library',
		documentId: row.id,
		tagId: 'first',
		assigned: true
	}
	const tag = {
		id: 'first',
		libraryId: 'library',
		name: 'Work',
		memberships: [membership]
	}
	const other = {
		...tag,
		id: 'second',
		name: 'WORK',
		memberships: [{ ...membership, id: 'two', tagId: 'second' }]
	}
	const projection = projectCollection([row], [tag, other], emptyCollectionProjection())
	expect(projection.tags).toHaveLength(2)
	expect(projection.rows[0]?.tagVocabulary).toEqual([
		{ id: tag.id, name: 'Work' },
		{ id: other.id, name: 'WORK' }
	])
	expect(projection.rows[0]?.tags).toEqual([
		{ id: tag.id, name: 'Work' },
		{ id: other.id, name: 'WORK' }
	])
})
