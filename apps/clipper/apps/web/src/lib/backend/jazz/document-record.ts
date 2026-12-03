import { z } from 'zod'
import { storedResumePositionSchema, storedBookResumePositionSchema } from '../../reader/schema.js'
import { documentSchema, documentFieldsSchema } from '../../capture/document-schema.js'
import { captureDocumentSchema } from '../../capture/capture-document-schema.js'
import { lowercaseUuidSchema } from '../../validation/values.js'
const nativeDocumentSchema = documentFieldsSchema
	.extend({
		resumePosition: storedResumePositionSchema,
		epubResumePosition: storedBookResumePositionSchema,
		libraryId: lowercaseUuidSchema,
		attachmentId: lowercaseUuidSchema.nullable(),
		epubId: lowercaseUuidSchema.nullable().default(null)
	})
	.strip()
const captureFields = z.object({
	operationId: captureDocumentSchema.shape.operationId,
	failure: captureDocumentSchema.shape.failure
})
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
	const { libraryId: _library, attachmentId, epubId, epubResumePosition, ...document } = parsed.data
	if (attachmentId !== null && document.attachment === null) throw new Error('incompleteRecord')
	if (epubId !== null && document.epub === null) throw new Error('incompleteRecord')
	if (epubId !== (document.epub?.id ?? null)) throw new Error('invalidRecord')
	if (document.epub) {
		const bookScope = z
			.object({ epub: z.object({ libraryId: lowercaseUuidSchema }) })
			.safeParse(value)
		if (!bookScope.success || bookScope.data.epub.libraryId !== libraryId)
			throw new Error('invalidRecord')
	}
	return documentSchema.parse({
		...document,
		resumePosition: epubId === null ? document.resumePosition : epubResumePosition
	})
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

/** Library metadata admits books directly; article intake still requires its capture envelope. */
export function libraryDocumentRecord(value: unknown, libraryId: string) {
	const document = documentRecord(value, libraryId)
	if (document.epub) {
		const metadata = z.object({ $createdAt: z.date() }).parse(value)
		return { ...document, createdAt: metadata.$createdAt, failure: null }
	}
	const captures = z.object({ captures: z.array(z.unknown()) }).parse(value)
	return captures.captures.length === 0 ? null : captureDocumentRecord(value, libraryId)
}
