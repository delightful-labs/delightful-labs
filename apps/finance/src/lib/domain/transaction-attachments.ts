export const MAX_TRANSACTION_ATTACHMENT_BYTES = 10 * 1024 * 1024
export const MAX_TRANSACTION_ATTACHMENTS = 5
export const TRANSACTION_IMAGE_TYPES: readonly ('image/jpeg' | 'image/png' | 'image/webp')[] = [
	'image/jpeg',
	'image/png',
	'image/webp'
]
export const TRANSACTION_ATTACHMENT_TYPES: readonly (
	(typeof TRANSACTION_IMAGE_TYPES)[number] | 'application/pdf'
)[] = [...TRANSACTION_IMAGE_TYPES, 'application/pdf']

type PositionedAttachment = { id: string; position?: number | null }
/** Keep pre-position restore plans byte-compatible with their recorded fingerprints. */
export function attachmentPositionFields<Value extends { position?: number | null | undefined }>(
	value: Value
) {
	const { position, ...fields } = value
	return position == null ? fields : { ...fields, position }
}

export function orderedTransactionAttachments<Value extends PositionedAttachment>(
	values: readonly Value[]
): Value[] {
	return [...values].sort((left, right) => {
		const order = (left.position ?? -1) - (right.position ?? -1)
		return order || (left.id === right.id ? 0 : left.id < right.id ? -1 : 1)
	})
}

export function nextAttachmentPosition(values: readonly PositionedAttachment[]): number {
	return values.reduce((position, value) => Math.max(position, (value.position ?? -1) + 1), 0)
}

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
