import { z } from 'zod'
import {
	metadataSchema,
	publicationSchema,
	navigationTargetSchema,
	preparedChapterSchema,
	preparedBookSchema,
	resourceReferenceSchema,
	preparationVersion
} from 'delightful-epub/contracts'
import { lowercaseUuidSchema } from '../validation/values.js'
import { assetSchema } from '../capture/article-schema.js'

export const archiveHashSchema = preparedChapterSchema.shape.textHash
export const epubSchema = z.object({
	id: lowercaseUuidSchema,
	archiveHash: archiveHashSchema,
	sourceBytes: preparedBookSchema.shape.sourceBytes,
	metadata: metadataSchema,
	spine: publicationSchema.shape.chapters,
	publicationSchema,
	preparationVersion: z.literal(preparationVersion),
	navigation: z.array(navigationTargetSchema).max(5000)
})
export const epubChapterSchema = preparedChapterSchema.omit({ resources: true }).extend({
	id: lowercaseUuidSchema,
	libraryId: lowercaseUuidSchema,
	epubId: lowercaseUuidSchema
})
export const epubResourceSchema = resourceReferenceSchema.extend({
	id: lowercaseUuidSchema,
	libraryId: lowercaseUuidSchema,
	epubId: lowercaseUuidSchema,
	byteLength: z.number().int().nonnegative(),
	asset: assetSchema
})
export type Epub = z.infer<typeof epubSchema>
