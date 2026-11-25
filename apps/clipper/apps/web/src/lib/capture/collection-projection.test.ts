import { expect, it } from 'vitest'
import { emptyCollectionProjection, projectCollection } from './collection-projection.js'
import { fixtureDocument, fixtureAttachment } from './fixtures.test-support.js'
import type { NativeTag } from './tags.js'
import { emptyLibraryIndex, reconcileLibraryIndex, indexedRow } from './library-index.js'
it('shares unchanged published rows and excerpts through native progress and resume observations', () => {
	const a = fixtureDocument({
			id: crypto.randomUUID(),
			attachment: fixtureAttachment({ text: 'First body' })
		}),
		b = fixtureDocument({
			id: crypto.randomUUID(),
			attachment: fixtureAttachment({ text: 'Second body' })
		})
	const tags: NativeTag[] = []
	const first = projectCollection([a, b], tags, emptyCollectionProjection())
	const changed = projectCollection([{ ...a, readingProgress: 0.7 }, { ...b }], tags, first)
	const beforeA = first.rows.find((row) => row.id === a.id),
		beforeB = first.rows.find((row) => row.id === b.id)
	expect(changed.rows.find((row) => row.id === a.id)).toMatchObject({
		readingProgress: 0.7,
		excerpt: 'First body'
	})
	expect(changed.rows.find((row) => row.id === b.id)).toBe(beforeB)
	expect(beforeA?.readingProgress).toBe(0)
	const resumed = projectCollection(
		[
			{
				...a,
				readingProgress: 0.7,
				resumePosition: {
					version: 1,
					offset: 1,
					quote: 'First',
					prefix: '',
					suffix: '',
					interactedAt: new Date()
				}
			},
			b
		],
		tags,
		changed
	)
	expect(resumed.rows).toBe(changed.rows)
	expect(resumed.tagIndex).toBe(first.tagIndex)
})
it('updates content, organization, creation order, membership and vocabulary without mutating prior views', () => {
	const a = fixtureDocument({
			id: crypto.randomUUID(),
			createdAt: new Date('2026-01-01'),
			attachment: fixtureAttachment({ text: 'First body' })
		}),
		b = fixtureDocument({ id: crypto.randomUUID(), createdAt: new Date('2026-01-02') })
	const tagId = crypto.randomUUID(),
		libraryId = a.libraryId
	const tags: NativeTag[] = [
		{
			id: tagId,
			libraryId,
			key: 'cf-1.1.2:work',
			name: 'Work',
			memberships: [{ id: crypto.randomUUID(), libraryId, documentId: a.id, tagId, assigned: true }]
		}
	]
	const first = projectCollection([a, b], tags, emptyCollectionProjection())
	expect(first.rows.map((row) => row.id)).toEqual([b.id, a.id])
	expect(first.rows[1]?.tags).toEqual([{ key: 'cf-1.1.2:work', name: 'Work' }])
	const changed = projectCollection(
		[
			{
				...a,
				status: 'archive',
				favorite: true,
				attachment: fixtureAttachment({ ...a.attachment, text: 'New body', title: 'New title' })
			}
		],
		tags.map((tag) => ({
			...tag,
			memberships: tag.memberships.map((member) => ({ ...member, assigned: false }))
		})),
		first
	)
	expect(changed.rows).toEqual([
		expect.objectContaining({
			id: a.id,
			title: 'New title',
			excerpt: 'New body',
			status: 'archive',
			favorite: true,
			tags: [],
			tagVocabulary: [{ key: 'cf-1.1.2:work', name: 'Work' }]
		})
	])
	expect(first.rows[1]).toMatchObject({
		excerpt: 'First body',
		favorite: false,
		status: 'inbox',
		tags: [{ name: 'Work' }]
	})
})
it('retains metadata, readability and tag indexes for progress and replaces only changed binding facts', () => {
	const projection = projectCollection(
		[fixtureDocument({ attachment: fixtureAttachment() })],
		[],
		emptyCollectionProjection()
	)
	const row = projection.rows[0]
	if (!row) throw new Error('Missing row')
	const first = reconcileLibraryIndex(emptyLibraryIndex(), projection.rows)
	const progressRows = [{ ...row, readingProgress: 0.8 }]
	expect(reconcileLibraryIndex(first, progressRows)).toBe(first)
	expect(indexedRow(progressRows, first, row.id)?.readingProgress).toBe(0.8)
	const favorite = reconcileLibraryIndex(first, [{ ...row, favorite: true }])
	expect(favorite).not.toBe(first)
	expect(favorite.positions).toBe(first.positions)
	expect(favorite.readable).toBe(first.readable)
	expect(favorite.tags).toBe(first.tags)
	const unreadable = reconcileLibraryIndex(favorite, [{ ...row, readable: false }])
	expect(unreadable.readable[row.id]).toBe(false)
	expect(first.readable[row.id]).toBe(true)
	const tagged = reconcileLibraryIndex(first, [{ ...row, tags: [{ key: 'work', name: 'Work' }] }])
	expect(tagged.tags[row.id]).toEqual([{ key: 'work', name: 'Work' }])
	expect(first.tags[row.id]).toEqual([])
	expect(indexedRow([], reconcileLibraryIndex(tagged, []), row.id)).toBeUndefined()
})
