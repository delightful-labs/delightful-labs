import { z } from 'zod'
import {
	nativeOrganizationRowSchema,
	organizationFromNative
} from '../../capture/native-organization.js'
import { storedResumePositionSchema } from '../../reader/schema.js'
import { documentFieldsSchema, documentSchema } from '../../capture/document-schema.js'
import { captureDocumentSchema } from '../../capture/capture-document-schema.js'
import { lowercaseUuidSchema } from '../../validation/values.js'
const nativeDocumentSchema = documentFieldsSchema.omit({ resumePosition: true }).extend({
	...nativeOrganizationRowSchema.shape,
	resumeLocation: storedResumePositionSchema,
	libraryId: lowercaseUuidSchema,
	attachmentId: lowercaseUuidSchema.nullable()
})
const captureFields = captureDocumentSchema.options[0]
	.pick({ operationId: true, failure: true })
	.strip()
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
	const {
		resumeLocation,
		libraryId: _library,
		attachmentId,
		previousStatus: _previousStatus,
		status: _status,
		readingStatus: _readingStatus,
		isFavorite: _isFavorite,
		trashed: _trashed,
		...fields
	} = parsed.data
	if (attachmentId !== null && fields.attachment === null) throw new Error('incompleteRecord')
	const organization = organizationFromNative(parsed.data)
	return documentSchema.parse({
		...fields,
		resumePosition: resumeLocation,
		favorite: organization.favorite,
		status: organization.trashed ? 'trashed' : organization.status,
		...(organization.trashed ? { previousStatus: organization.status } : {})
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
