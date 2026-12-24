import { z } from 'zod'
export const MAX_TRANSACTION_ATTACHMENT_BYTES = 50 * 1024 * 1024
export const MAX_TRANSACTION_ATTACHMENTS = 5
export const TRANSACTION_IMAGE_TYPES: readonly ('image/jpeg' | 'image/png' | 'image/webp')[] = [
	'image/jpeg',
	'image/png',
	'image/webp'
]
export const TRANSACTION_ATTACHMENT_TYPES: readonly (
	(typeof TRANSACTION_IMAGE_TYPES)[number] | 'application/pdf'
)[] = [...TRANSACTION_IMAGE_TYPES, 'application/pdf']

export type AttachmentSelectionResult =
	| { kind: 'accepted'; files: readonly File[] }
	| { kind: 'unsupportedType' }
	| { kind: 'tooLarge' }
	| { kind: 'limitReached' }

export function isTransactionAttachmentType(
	type: string
): type is (typeof TRANSACTION_ATTACHMENT_TYPES)[number] {
	return TRANSACTION_ATTACHMENT_TYPES.some((supportedType) => supportedType === type)
}

export function isTransactionImageType(
	type: string
): type is (typeof TRANSACTION_IMAGE_TYPES)[number] {
	return TRANSACTION_IMAGE_TYPES.some((supportedType) => supportedType === type)
}

export function validateAttachmentSelection(
	files: readonly File[],
	currentCount: number
): AttachmentSelectionResult {
	if (currentCount + files.length > MAX_TRANSACTION_ATTACHMENTS) return { kind: 'limitReached' }
	if (files.some((file) => !isTransactionAttachmentType(file.type)))
		return { kind: 'unsupportedType' }
	if (files.some((file) => file.size <= 0 || file.size > MAX_TRANSACTION_ATTACHMENT_BYTES))
		return { kind: 'tooLarge' }
	return { kind: 'accepted', files }
}

export type AttachmentFileContents = {
	fileName: string
	mimeType: string
	sizeBytes: number
	data: Uint8Array | null
}
/** Native bytes shared by saved previews and replacement editing. */
export function attachmentFile(contents: AttachmentFileContents): File | undefined {
	if (
		!isTransactionAttachmentType(contents.mimeType) ||
		contents.sizeBytes < 1 ||
		contents.sizeBytes > MAX_TRANSACTION_ATTACHMENT_BYTES ||
		contents.data?.byteLength !== contents.sizeBytes
	)
		return
	return new File([new Uint8Array(contents.data)], contents.fileName, { type: contents.mimeType })
}

/** Shared form and mutation validation; empty browser file placeholders are omitted by the bridge. */
export const transactionAttachmentSelectionSchema = z
	.array(z.custom<File>((value) => typeof File !== 'undefined' && value instanceof File))
	.superRefine((files, context) => {
		const result = validateAttachmentSelection(files, 0)
		if (result.kind !== 'accepted') context.addIssue({ code: 'custom', message: result.kind })
	})
	.optional()
