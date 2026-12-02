import { z } from 'zod'
import {
	limitsSchema,
	preparationOutcomeSchema,
	failureCodeSchema
} from 'delightful-epub/contracts'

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

export const epubImportRequestSchema = z.object({
	operationId: scopeSchema.shape.operationId,
	file: z.instanceof(Blob)
})
export type EpubImportRequest = z.infer<typeof epubImportRequestSchema>
export const epubImportResultSchema = z.discriminatedUnion('kind', [
	z.object({
		kind: z.literal('available'),
		operationId: scopeSchema.shape.operationId,
		documentId: z.uuid(),
		source: z.enum(['existing', 'restored', 'imported'])
	}),
	z.object({ kind: z.literal('cancelled'), operationId: scopeSchema.shape.operationId }),
	z.object({ kind: z.literal('unknown'), operationId: scopeSchema.shape.operationId }),
	z.object({
		kind: z.literal('failed'),
		operationId: scopeSchema.shape.operationId,
		code: z.union([failureCodeSchema, z.enum(['readFailed', 'storageFailed', 'restoreFailed'])])
	})
])
export type EpubImportResult = z.infer<typeof epubImportResultSchema>
export type EpubImportOutcome = {
	result: EpubImportResult
	receipts: import('../contracts/storage.js').SyncReceipt[]
}
