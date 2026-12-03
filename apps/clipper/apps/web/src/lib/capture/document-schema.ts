import { epubSchema } from '../epub/schema.js'
import { z } from 'zod'
import { documentResumePositionSchema, readingProgressSchema } from '../reader/schema.js'
import { lowercaseUuidSchema, webUrlSchema } from '../validation/values.js'
import { articleSchema } from './article-schema.js'

export const documentReadingStatusSchema = z.enum(['inbox', 'later', 'archive'])
export const documentStatusSchema = documentReadingStatusSchema
export const librarySchema = z.object({
	id: lowercaseUuidSchema,
	ownerId: lowercaseUuidSchema,
	bootstrapVersion: z.literal('1')
})
export const documentFieldsSchema = z.object({
	id: lowercaseUuidSchema,
	library: librarySchema,
	sourceUrl: webUrlSchema.nullable(),
	readingProgress: readingProgressSchema,
	resumePosition: documentResumePositionSchema.nullable(),
	favorite: z.boolean(),
	trashed: z.boolean(),
	status: documentReadingStatusSchema,
	attachment: articleSchema.nullable(),
	epub: epubSchema.nullable().default(null)
})
export const documentSchema = documentFieldsSchema
	.strict()
	.refine(
		(document) => document.attachment === null || document.epub === null,
		'Exclusive content attachments'
	)
export type Document = z.infer<typeof documentSchema>

const newDocumentSchema = documentSchema.safeExtend({ resumePosition: z.null() })
/** All creation paths supply the same required initial user state. */
export function newDocument(id: string, libraryId: string, sourceUrl: string | null) {
	return newDocumentSchema.parse({
		id,
		library: { id: libraryId, ownerId: libraryId, bootstrapVersion: '1' },
		sourceUrl,
		readingProgress: 0,
		resumePosition: null,
		favorite: false,
		trashed: false,
		attachment: null,
		status: 'inbox'
	})
}
