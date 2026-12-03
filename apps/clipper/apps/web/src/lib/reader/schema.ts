import { z } from 'zod'
import { lowercaseUuidSchema } from '../validation/values.js'
import { archivePathSchema, preparedChapterSchema } from 'delightful-epub/contracts'

import { defaultPreferences, preferenceSchemas } from './preferences.js'
import type { ReaderPreferences } from './preferences.js'
export { defaultPreferences, preferenceSchemas, preferencesSchema } from './preferences.js'
export type { ReaderPreferences } from './preferences.js'

export const readingProgressSchema = z.number().min(0).max(1)
export const resumePositionSchema = z.object({
	version: z.literal(1),
	offset: z.number().int().min(0).max(10_000_000),
	quote: z.string().min(1).max(160),
	prefix: z.string().max(48),
	suffix: z.string().max(48),
	interactedAt: z.date()
})
export type ResumePosition = z.infer<typeof resumePositionSchema>
export const bookResumePositionSchema = resumePositionSchema.extend({
	version: z.literal(2),
	chapterId: lowercaseUuidSchema,
	path: archivePathSchema,
	preparationVersion: preparedChapterSchema.shape.preparationVersion,
	textHash: preparedChapterSchema.shape.textHash
})
export type BookResumePosition = z.infer<typeof bookResumePositionSchema>
export const documentResumePositionSchema = z.discriminatedUnion('version', [
	resumePositionSchema,
	bookResumePositionSchema
])
export const readingMeasurementSchema = resumePositionSchema
	.extend({
		extent: z.number().int().min(1).max(10_000_000),
		atEnd: z.boolean()
	})
	.refine((value) => value.offset < value.extent)
export type ReadingMeasurement = z.infer<typeof readingMeasurementSchema>
/** The worker applies this same calculation to scrolling and final detach measurements. */
export function positionFromMeasurement(value: ReadingMeasurement) {
	const { extent, atEnd, ...position } = readingMeasurementSchema.parse(value)
	return articlePositionSchema.parse({
		...position,
		progress: atEnd ? 1 : position.offset / extent
	})
}
const articlePositionSchema = resumePositionSchema.extend({ progress: readingProgressSchema })
export type ArticleReadingPosition = z.infer<typeof articlePositionSchema>
export const bookPositionSchema = bookResumePositionSchema.extend({
	progress: readingProgressSchema
})
export const positionSchema = z.discriminatedUnion('version', [
	articlePositionSchema,
	bookPositionSchema
])
export type ReadingPosition = z.infer<typeof positionSchema>
export const encodedResumePositionSchema = resumePositionSchema.extend({
	interactedAt: z.iso.datetime()
})
export const encodedBookResumePositionSchema = bookResumePositionSchema.extend({
	interactedAt: z.iso.datetime()
})
const encodedDocumentResumePositionSchema = z.discriminatedUnion('version', [
	encodedResumePositionSchema,
	encodedBookResumePositionSchema
])
export function encodeResumePosition(
	position: ResumePosition
): z.infer<typeof encodedResumePositionSchema>
export function encodeResumePosition(
	position: BookResumePosition
): z.infer<typeof encodedBookResumePositionSchema>
export function encodeResumePosition(
	position: z.infer<typeof documentResumePositionSchema>
): z.infer<typeof encodedDocumentResumePositionSchema>
export function encodeResumePosition(position: z.infer<typeof documentResumePositionSchema>) {
	return { ...position, interactedAt: position.interactedAt.toISOString() }
}
export function decodeResumePosition(value: unknown) {
	const position = encodedDocumentResumePositionSchema.parse(value)
	return documentResumePositionSchema.parse({
		...position,
		interactedAt: new Date(position.interactedAt)
	})
}
/** Native JSON stays encoded in storage and exposes the existing Date DTO. */
export const storedResumePositionSchema = encodedResumePositionSchema
	.nullable()
	.transform((value) =>
		value === null ? null : resumePositionSchema.parse(decodeResumePosition(value))
	)
export const storedBookResumePositionSchema = encodedBookResumePositionSchema
	.nullable()
	.default(null)
	.transform((value) =>
		value === null ? null : bookResumePositionSchema.parse(decodeResumePosition(value))
	)
const preferenceChangeSchema = z.object({ documentId: z.null() })
export const readerPreferenceChangeSchema = z.discriminatedUnion('field', [
	preferenceChangeSchema.extend({ field: z.literal('theme'), value: preferenceSchemas.theme }),
	preferenceChangeSchema.extend({ field: z.literal('font'), value: preferenceSchemas.font }),
	preferenceChangeSchema.extend({ field: z.literal('size'), value: preferenceSchemas.size }),
	preferenceChangeSchema.extend({ field: z.literal('spacing'), value: preferenceSchemas.spacing }),
	preferenceChangeSchema.extend({ field: z.literal('width'), value: preferenceSchemas.width })
])
export type ReaderPreferenceChange = z.infer<typeof readerPreferenceChangeSchema>
export const readerChangeSchema = z.discriminatedUnion('field', [
	...readerPreferenceChangeSchema.options,
	z.object({ documentId: lowercaseUuidSchema, field: z.literal('position'), value: positionSchema })
])
export type ReaderChange = z.infer<typeof readerChangeSchema>
export function isValidReaderChange(value: unknown): value is ReaderChange {
	return readerChangeSchema.safeParse(value).success
}
export function canQueueReaderChange(
	queue: readonly ReaderChange[],
	change: unknown
): change is ReaderChange {
	return (
		isValidReaderChange(change) &&
		(queue.length < 64 || queue.some((item) => readerChangeKey(item) === readerChangeKey(change)))
	)
}
export function readerChangeKey(change: Pick<ReaderChange, 'documentId' | 'field'>) {
	return `${change.documentId ?? 'library'}:${change.field}`
}
export function sameReaderField(a: ReaderChange, b: ReaderChange) {
	return a.documentId === b.documentId && a.field === b.field
}
export const readerDocumentStateSchema = z.object({
	id: lowercaseUuidSchema,
	readingProgress: readingProgressSchema,
	resumePosition: documentResumePositionSchema.nullable()
})
export type ReaderDocumentState = z.infer<typeof readerDocumentStateSchema>
export function projectReaderState(
	preferences: ReaderPreferences = defaultPreferences,
	documents: readonly ReaderDocumentState[] = []
) {
	const positions: Record<string, ReadingPosition> = {},
		progress: Record<string, number> = {}
	for (const document of documents) {
		progress[document.id] = readingProgressSchema.parse(document.readingProgress)
		if (document.resumePosition)
			positions[document.id] = { ...document.resumePosition, progress: document.readingProgress }
	}
	return { preferences, positions, progress }
}

export function documentReadingProgress(
	document: { id: string; readingProgress: number },
	live: Record<string, number>
) {
	const observed = live[document.id]
	return observed === undefined
		? readingProgressSchema.parse(document.readingProgress)
		: readingProgressSchema.parse(observed)
}
