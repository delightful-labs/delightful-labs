import { z } from 'zod'
import { limitsSchema, preparationOutcomeSchema } from 'delightful-epub'

const scopeSchema = z.object({ operationId: z.uuid(), generation: z.number().int().nonnegative() })
export const epubParserRequestSchema = scopeSchema.extend({
	type: z.literal('PREPARE'),
	file: z.instanceof(Blob),
	limits: limitsSchema.partial().optional()
})
export const epubParserCancelSchema = scopeSchema.extend({ type: z.literal('CANCEL') })
export const epubParserReplySchema = scopeSchema.extend({
	type: z.literal('RESULT'),
	outcome: preparationOutcomeSchema
})
export type EpubParserRequest = z.infer<typeof epubParserRequestSchema>
export type EpubParserReply = z.infer<typeof epubParserReplySchema>
