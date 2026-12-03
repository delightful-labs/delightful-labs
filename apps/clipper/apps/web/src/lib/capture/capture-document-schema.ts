import { z } from 'zod'
import { documentSchema } from './document-schema.js'
import { resumePositionSchema } from '../reader/schema.js'
import { lowercaseUuidSchema } from '../validation/values.js'

// Worker capture envelope. Processing state and Jazz creation metadata are not Document fields.
const captureFields = {
	libraryId: lowercaseUuidSchema,
	operationId: lowercaseUuidSchema.nullable(),
	failure: z.string().max(100).nullable(),
	createdAt: z.date()
}
export const captureDocumentSchema = documentSchema
	.safeExtend({ ...captureFields, resumePosition: resumePositionSchema.nullable() })
	.refine((document) => document.epub === null, 'Article capture required')
export type CaptureDocument = z.infer<typeof captureDocumentSchema>
