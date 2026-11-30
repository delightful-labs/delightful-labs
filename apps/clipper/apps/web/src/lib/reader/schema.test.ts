import { expect, it } from 'vitest'
import {
	defaultPreferences,
	isValidReaderChange,
	projectReaderState,
	documentReadingProgress
} from './schema.js'
const documentId = crypto.randomUUID()
const position = (
	offset: number,
	progress: number,
	interactedAt = '2026-11-05T12:00:00.000Z'
): import('./schema.js').ReadingPosition => ({
	version: 1,
	offset,
	quote: 'Reading',
	prefix: '',
	suffix: '',
	progress,
	interactedAt: new Date(interactedAt)
})
it('validates independent preference bounds and representation-scoped positions', () => {
	expect(isValidReaderChange({ documentId: null, field: 'size', value: 33 })).toBe(false)
	expect(isValidReaderChange({ documentId, field: 'size', value: 20 })).toBe(false)
	expect(isValidReaderChange({ documentId: null, field: 'theme', value: 'dark' })).toBe(true)
	expect(isValidReaderChange({ documentId, field: 'position', value: position(10, 0.5) })).toBe(
		true
	)
	expect(isValidReaderChange({ documentId, field: 'position', value: position(-1, 0.5) })).toBe(
		false
	)
	expect(isValidReaderChange({ documentId, field: 'position', value: position(1, 2) })).toBe(false)
})

it('projects progress and the matching current Document resume location', () => {
	const { progress: _progress, ...resumePosition } = position(10, 0.2)
	const state = projectReaderState(defaultPreferences, [
		{ id: documentId, readingProgress: 0.2, resumePosition }
	])
	expect(state.positions[documentId]?.offset).toBe(10)
	expect(state.progress[documentId]).toBe(0.2)
	expect(state.positions[documentId]?.interactedAt).toBeInstanceOf(Date)
})
it('shows backward live progress instead of retaining the stored maximum', () => {
	const document = { id: documentId, readingProgress: 0.8 }
	expect(documentReadingProgress(document, {})).toBe(0.8)
	expect(documentReadingProgress(document, { [documentId]: 0.2 })).toBe(0.2)
	expect(() => documentReadingProgress(document, { [documentId]: 1.01 })).toThrow()
})
it('never reconstructs Document progress from preference history or another Document', () => {
	const otherId = crypto.randomUUID()
	const state = projectReaderState({ ...defaultPreferences, theme: 'dark' }, [
		{ id: documentId, readingProgress: 0.4, resumePosition: null },
		{ id: otherId, readingProgress: 0.9, resumePosition: null }
	])
	expect(state.progress).toEqual({ [documentId]: 0.4, [otherId]: 0.9 })
	expect(state.positions).toEqual({})
})
