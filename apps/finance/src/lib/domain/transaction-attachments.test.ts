import { describe, expect, it } from 'vitest'
import {
	MAX_TRANSACTION_ATTACHMENT_BYTES,
	MAX_TRANSACTION_ATTACHMENTS,
	attachmentFile,
	isTransactionImageType,
	validateAttachmentSelection
} from './transaction-attachments.js'

function image(name = 'receipt.webp', type = 'image/webp', size = 1) {
	return new File([new Uint8Array(size)], name, { type })
}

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
