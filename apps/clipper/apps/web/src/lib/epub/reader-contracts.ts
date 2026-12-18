import { z } from 'zod'
import { archivePathSchema, preparedResourceSchema, defaultLimits } from 'delightful-epub/contracts'
import { documentFieldsSchema } from '../capture/document-schema.js'
import { epubSchema, epubChapterSchema } from './schema.js'
import type { ReadCapabilities } from '../contracts/storage.js'

export const bookTargetSchema = z.object({
	id: documentFieldsSchema.shape.id,
	requestId: z.uuid(),
	chapter: archivePathSchema.optional(),
	fragment: z.string().max(4096).optional()
})
// Transport admits bounded text so the reader can report invalid archive syntax
// as unavailable before issuing any native reads.
export const bookRequestSchema = bookTargetSchema.extend({
	chapter: z
		.string()
		.max(archivePathSchema.maxLength ?? 0)
		.optional()
})
export const readerBookSchema = z.object({
	id: documentFieldsSchema.shape.id,
	epub: epubSchema,
	readingProgress: documentFieldsSchema.shape.readingProgress.default(0),
	resumePosition: documentFieldsSchema.shape.resumePosition.default(null)
})
export const chapterMetricSchema = epubChapterSchema
	.pick({
		id: true,
		path: true,
		index: true,
		linear: true,
		preparationVersion: true,
		textHash: true
	})
	.extend({ extent: z.number().int().min(0).max(defaultLimits.chapterTextUnits) })
export const bookMetricsSchema = z.array(chapterMetricSchema).max(defaultLimits.entries)
export const bookAttachmentSchema = z.object({
	requestId: bookTargetSchema.shape.requestId,
	generation: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
	chapterId: epubChapterSchema.shape.id
})
export type BookAttachmentIdentity = z.infer<typeof bookAttachmentSchema>
export type BookMetrics = z.infer<typeof bookMetricsSchema>
export const bookResourcePathsSchema = z.array(archivePathSchema).max(defaultLimits.entries)
export const bookChapterPayloadSchema = z.object({
	book: readerBookSchema,
	chapter: epubChapterSchema.omit({ libraryId: true, epubId: true }),
	resources: z.array(preparedResourceSchema).max(defaultLimits.entries)
})
export type BookTarget = z.infer<typeof bookTargetSchema>
export type ReaderBook = z.infer<typeof readerBookSchema>
export type BookChapterPayload = z.infer<typeof bookChapterPayloadSchema>
export type BookChapter = z.infer<typeof epubChapterSchema>
export type BookResource = z.infer<typeof preparedResourceSchema>
export type BookReaderCapability = Pick<ReadCapabilities, 'isCurrent' | 'observeConnection'> & {
	document: (id: string, signal: AbortSignal) => Promise<ReaderBook | null>
	metrics: (book: ReaderBook, signal: AbortSignal) => Promise<BookMetrics | null>
	chapter: (book: ReaderBook, path: string, signal: AbortSignal) => Promise<BookChapter | null>
	resources: (
		book: ReaderBook,
		paths: string[],
		signal: AbortSignal
	) => Promise<BookResource[] | null>
}
