import { z } from 'zod'
import { storedResumePositionSchema } from '../../reader/schema.js'
import { documentSchema } from '../../capture/document-schema.js'
import { captureDocumentSchema } from '../../capture/capture-document-schema.js'
import { lowercaseUuidSchema } from '../../validation/values.js'
const nativeDocumentSchema = documentSchema
	.extend({
		resumePosition: storedResumePositionSchema,
		libraryId: lowercaseUuidSchema,
		attachmentId: lowercaseUuidSchema.nullable()
	})
	.strip()
const captureFields = captureDocumentSchema.pick({ operationId: true, failure: true }).strip()
const captureMetadataSchema = z.object({
	$createdAt: z.date(),
	captures: z
		.array(captureFields.extend({ id: lowercaseUuidSchema, documentId: lowercaseUuidSchema }))
		.length(1)
})
export function documentRecord(value: unknown, libraryId: string) {
	const parsed = nativeDocumentSchema.safeParse(value)
	if (
		!parsed.success ||
		parsed.data.libraryId !== libraryId ||
		parsed.data.library.id !== libraryId
	)
		throw new Error('invalidRecord')
	const { libraryId: _library, attachmentId, ...document } = parsed.data
	if (attachmentId !== null && document.attachment === null) throw new Error('incompleteRecord')
	return documentSchema.parse(document)
}
export function captureDocumentRecord(value: unknown, libraryId: string) {
	const document = documentRecord(value, libraryId),
		metadata = captureMetadataSchema.safeParse(value)
	if (!metadata.success) throw new Error('invalidRecord')
	const capture = metadata.data.captures[0]
	if (!capture || capture.id !== document.id || capture.documentId !== document.id)
		throw new Error('invalidRecord')
	return captureDocumentSchema.parse({
		...document,
		libraryId,
		createdAt: metadata.data.$createdAt,
		operationId: capture.operationId,
		failure: capture.failure
	})
}
