import { describe, expect, it } from 'vitest'
import {
	MAX_TRANSACTION_ATTACHMENT_BYTES,
	MAX_TRANSACTION_ATTACHMENTS,
	attachmentFile,
	isTransactionImageType,
	nextAttachmentPosition,
	orderedTransactionAttachments,
	validateAttachmentSelection
} from './transaction-attachments.js'

function image(name = 'receipt.webp', type = 'image/webp', size = 1) {
	return new File([new Uint8Array(size)], name, { type })
}

it('orders source positions independently of IDs, with stable legacy and concurrent ties', () => {
	const values = [
		{ id: 'b', position: 9 },
		{ id: 'z', position: 0 },
		{ id: 'legacy-b', position: null },
		{ id: 'a', position: 9 },
		{ id: 'legacy-a' }
	]
	expect(orderedTransactionAttachments(values).map((value) => value.id)).toEqual([
		'legacy-a',
		'legacy-b',
		'z',
		'a',
		'b'
	])
	expect(nextAttachmentPosition(values)).toBe(10)
	expect(values[0]?.id).toBe('b')
	expect(nextAttachmentPosition([])).toBe(0)
	expect(nextAttachmentPosition([{ id: 'legacy', position: null }])).toBe(0)
})

describe('transaction attachment selection', () => {
	it('accepts PDF files alongside images without making PDFs editable images', () => {
		const files = [image('receipt.pdf', 'application/pdf'), image()]
		expect(validateAttachmentSelection(files, 0)).toEqual({ kind: 'accepted', files })
		expect(isTransactionImageType('application/pdf')).toBe(false)
		expect(isTransactionImageType('image/png')).toBe(true)
	})
	it('accepts supported images within the remaining count and byte limits', () => {
		const files = [
			image('one.jpg', 'image/jpeg', MAX_TRANSACTION_ATTACHMENT_BYTES),
			image('two.png', 'image/png')
		]
		expect(validateAttachmentSelection(files, MAX_TRANSACTION_ATTACHMENTS - 2)).toEqual({
			kind: 'accepted',
			files
		})
	})

	it('rejects unsupported types before upload', () => {
		expect(validateAttachmentSelection([image('receipt.svg', 'image/svg+xml')], 0)).toEqual({
			kind: 'unsupportedType'
		})
	})

	it('rejects zero-byte and oversized files', () => {
		expect(validateAttachmentSelection([image('empty.webp', 'image/webp', 0)], 0)).toEqual({
			kind: 'tooLarge'
		})
		expect(
			validateAttachmentSelection(
				[image('large.webp', 'image/webp', MAX_TRANSACTION_ATTACHMENT_BYTES + 1)],
				0
			)
		).toEqual({ kind: 'tooLarge' })
	})

	it('rejects selections that exceed the per-transaction limit', () => {
		expect(validateAttachmentSelection([image()], MAX_TRANSACTION_ATTACHMENTS)).toEqual({
			kind: 'limitReached'
		})
	})
})

it('opens saved PDF bytes unchanged with their filename and MIME type', async () => {
	const data = new TextEncoder().encode('%PDF-1.7\nreceipt\n%%EOF\n')
	const file = attachmentFile({
		fileName: 'receipt.pdf',
		mimeType: 'application/pdf',
		sizeBytes: data.length,
		data
	})
	if (!file) throw new Error('Missing PDF attachment')
	expect(file.name).toBe('receipt.pdf')
	expect(file.type).toBe('application/pdf')
	expect(new Uint8Array(await file.arrayBuffer())).toEqual(data)
})

it('opens complete native image bytes with the saved filename and type', async () => {
	const data = new Uint8Array([0, 1, 127, 255])
	const saved = attachmentFile({
		fileName: 'receipt.png',
		mimeType: 'image/png',
		sizeBytes: data.length,
		data
	})
	expect(saved).toMatchObject({ name: 'receipt.png', type: 'image/png', size: data.length })
	if (!saved) throw new Error('Missing complete attachment')
	expect(new Uint8Array(await saved.arrayBuffer())).toEqual(data)
})

it('does not open absent, truncated or unsupported native image bytes', () => {
	const metadata = { fileName: 'receipt.png', mimeType: 'image/png', sizeBytes: 4 }
	expect(attachmentFile({ ...metadata, data: null })).toBeUndefined()
	expect(attachmentFile({ ...metadata, data: new Uint8Array(3) })).toBeUndefined()
	expect(
		attachmentFile({ ...metadata, mimeType: 'text/html', data: new Uint8Array(4) })
	).toBeUndefined()
})
