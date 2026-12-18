import { expect, it } from 'vitest'
import { acknowledgesNoteDraft, noteDraftSchema, noteTextSchema } from './schema.js'
const target = { libraryId: crypto.randomUUID(), noteId: crypto.randomUUID() }
it('preserves literal Unicode, whitespace, links and empty text with a UTF-8 byte bound', () => {
	for (const text of ['', '  \n', '<b>literal</b> https://example.com 😀 e\u0301'])
		expect(noteTextSchema.parse(text)).toBe(text)
	expect(noteTextSchema.safeParse('😀'.repeat(65536)).success).toBe(true)
	expect(noteTextSchema.safeParse('😀'.repeat(65537)).success).toBe(false)
	expect(noteTextSchema.safeParse('a'.repeat(262145)).success).toBe(false)
})

it('rejects delayed or mismatched acknowledgments without clearing a newer draft', () => {
	const draft = noteDraftSchema.parse({
		...target,
		sequence: 2,
		text: 'newer',
		baseRevisionIds: [crypto.randomUUID()]
	})
	expect(acknowledgesNoteDraft(draft, { ...draft })).toBe(true)
	for (const change of [
		{ sequence: 1 },
		{ text: 'older' },
		{ noteId: crypto.randomUUID() },
		{ libraryId: crypto.randomUUID() },
		{ baseRevisionIds: [] }
	])
		expect(acknowledgesNoteDraft(draft, { ...draft, ...change })).toBe(false)
	expect(noteDraftSchema.safeParse({ ...draft, sequence: -1 }).success).toBe(false)
	expect(noteDraftSchema.safeParse({ ...draft, sequence: 1.5 }).success).toBe(false)
})
