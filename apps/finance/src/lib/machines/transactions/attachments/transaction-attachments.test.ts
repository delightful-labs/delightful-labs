import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Db as JazzDb } from 'jazz-tools'
import * as image from '#lib/domain/image-processing.js'
import { app } from '#lib/queries.js'
import { createTransactionAttachmentsMachine } from './transaction-attachments.js'
import { createActor, toPromise, waitFor } from 'xstate'

type AttachmentDb = Pick<JazzDb, 'all' | 'insert' | 'insertStreaming' | 'delete'>
const transaction = {
	id: '44444444-4444-4444-8444-444444444444',
	accountId: '11111111-1111-4111-8111-111111111111',
	organizationId: '22222222-2222-4222-8222-222222222222'
}
const files = [
	new File(['one'], 'one.webp', { type: 'image/webp' }),
	new File(['two'], 'two.png', { type: 'image/png' })
]
const cleanups: (() => void)[] = []
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

function setup(existingCount: number, positions: (number | null)[] = []) {
	vi.stubGlobal(
		'OffscreenCanvas',
		class {
			constructor(
				public width: number,
				public height: number
			) {}
		}
	)
	const bitmap = { width: 1, height: 1, close: vi.fn() } as ImageBitmap
	const canvas = new OffscreenCanvas(1, 1)
	vi.spyOn(image, 'decodeImage').mockResolvedValue(bitmap)
	vi.spyOn(image, 'initializeImageResizer').mockResolvedValue(undefined)
	vi.spyOn(image, 'createImageCanvas').mockReturnValue(canvas)
	vi.spyOn(image, 'resizeImage').mockResolvedValue(canvas)
	vi.spyOn(image, 'encodeImage').mockImplementation((_canvas, options) =>
		Promise.resolve(new Blob(['processed'], { type: options.mimeType }))
	)
	vi.spyOn(image, 'releaseImageBitmap').mockImplementation((resource) => resource.close())
	vi.spyOn(image, 'releaseImageCanvas').mockImplementation((resource) => {
		resource.width = 0
		resource.height = 0
	})
	const existing = Array.from({ length: existingCount }, (_, index) => ({
		id: `link-${index}`,
		transactionId: transaction.id,
		fileId: `file-${index}`,
		position: positions[index] ?? null
	}))
	let fileIndex = 0
	let linkIndex = 0
	const insert = vi.fn((_table: unknown, row: { fileName?: string }) => ({
		wait: async () => (row.fileName ? { id: `file-${fileIndex++}` } : { id: `link-${linkIndex++}` })
	}))
	const insertStreaming = vi.fn(
		async (_table: unknown, _row: { data: ReadableStream<Uint8Array> }) => ({
			value: { id: `file-${fileIndex++}` },
			wait: async () => ({})
		})
	)
	const db = {
		all: vi.fn(async () => existing),
		insert,
		insertStreaming,
		delete: vi.fn(() => ({ wait: async () => ({}) }))
	} as unknown as AttachmentDb
	const actor = (selectedFiles = files) => {
		const ref = createActor(createTransactionAttachmentsMachine(), {
			input: { db, transaction, files: selectedFiles }
		}).start()
		cleanups.push(() => ref.stop())
		return ref
	}
	return { actor, bitmap, canvas, insert, insertStreaming }
}

describe('transaction attachment batch actor', () => {
	it('appends a selected batch after the existing maximum without filling removal gaps', async () => {
		const f = setup(2, [0, 4])
		expect(await toPromise(f.actor())).toMatchObject({ outcome: 'complete', attached: 2 })
		expect(f.insert).toHaveBeenNthCalledWith(
			1,
			app.transactionAttachments,
			expect.objectContaining({ position: 5 })
		)
		expect(f.insert).toHaveBeenNthCalledWith(
			2,
			app.transactionAttachments,
			expect.objectContaining({ position: 6 })
		)
	})
	it('stores PDF bytes unchanged and processes only the image in a mixed batch', async () => {
		const f = setup(0)
		const selectedImage = files[0]
		if (!selectedImage) throw new Error('Missing selected image fixture')
		const pdf = new File(['%PDF-1.7\nexact receipt\n%%EOF\n'], 'receipt.pdf', {
			type: 'application/pdf'
		})
		expect(await toPromise(f.actor([pdf, selectedImage]))).toMatchObject({
			outcome: 'complete',
			attached: 2,
			failed: 0
		})
		expect(image.decodeImage).toHaveBeenCalledExactlyOnceWith(selectedImage)
		const first = f.insertStreaming.mock.calls[0]?.[1]
		if (!first) throw new Error('PDF bytes were not stored')
		expect(new Uint8Array(await new Response(first.data).arrayBuffer())).toEqual(
			new Uint8Array(await pdf.arrayBuffer())
		)
		expect(first).toMatchObject({
			fileName: 'receipt.pdf',
			mimeType: 'application/pdf',
			sizeBytes: pdf.size
		})
	})

	it.each(['CANCEL', 'SHUTDOWN', 'INVALIDATE'] satisfies ('CANCEL' | 'SHUTDOWN' | 'INVALIDATE')[])(
		'drains a pending PDF read after %s without storing its late bytes',
		async (type) => {
			const f = setup(0)
			const pdf = new File(['%PDF-1.7\nexact receipt\n%%EOF\n'], 'receipt.pdf', {
				type: 'application/pdf'
			})
			const pending = Promise.withResolvers<ArrayBuffer>()
			vi.spyOn(pdf, 'arrayBuffer').mockReturnValue(pending.promise)
			const actor = f.actor([pdf])
			await waitFor(actor, (snapshot) => snapshot.matches('readingPdf'))
			actor.send({ type })
			pending.resolve(new ArrayBuffer(pdf.size))
			expect(await toPromise(actor)).toMatchObject({
				attached: 0,
				skipped: 1,
				outcome: type === 'CANCEL' ? 'cancelled' : type === 'INVALIDATE' ? 'scopeChanged' : 'closed'
			})
			expect(f.insertStreaming).not.toHaveBeenCalled()
			expect(image.decodeImage).not.toHaveBeenCalled()
		}
	)

	it('does not store a PDF whose byte read is truncated', async () => {
		const f = setup(0)
		const pdf = new File(['%PDF-1.7\nexact receipt\n%%EOF\n'], 'receipt.pdf', {
			type: 'application/pdf'
		})
		vi.spyOn(pdf, 'arrayBuffer').mockResolvedValue(new ArrayBuffer(1))
		expect(await toPromise(f.actor([pdf]))).toMatchObject({ attached: 0, failed: 1 })
		expect(f.insertStreaming).not.toHaveBeenCalled()
	})
	it('checks the current count before processing selected images', async () => {
		const f = setup(5)
		const result = await toPromise(f.actor([files[0]!]))
		expect(result).toMatchObject({ outcome: 'limitReached', attached: 0, skipped: 1 })
		expect(image.decodeImage).not.toHaveBeenCalled()
		expect(f.insert).not.toHaveBeenCalled()
	})

	it('resizes and stores files sequentially up to the five-image limit', async () => {
		const f = setup(3)
		const result = await toPromise(f.actor())
		expect(result).toMatchObject({ outcome: 'complete', attached: 2, failed: 0, skipped: 0 })
		expect(image.createImageCanvas).toHaveBeenNthCalledWith(1, f.bitmap, {
			maxWidth: 2048,
			maxHeight: 2048,
			mimeType: 'image/webp',
			quality: 0.85
		})
		expect(image.createImageCanvas).toHaveBeenNthCalledWith(2, f.bitmap, {
			maxWidth: 2048,
			maxHeight: 2048,
			mimeType: 'image/png',
			quality: 0.85
		})
		expect(f.insert).toHaveBeenCalledTimes(2)
		expect(f.insertStreaming).toHaveBeenCalledTimes(2)
		expect(image.releaseImageBitmap).toHaveBeenCalledTimes(2)
		expect(image.releaseImageCanvas).toHaveBeenCalledTimes(2)
	})

	it('rejects unsupported files before invoking image processing', async () => {
		const f = setup(0)
		const result = await toPromise(
			f.actor([new File(['image'], 'vector.svg', { type: 'image/svg+xml' })])
		)
		expect(result).toMatchObject({ outcome: 'invalidSelection', attached: 0 })
		expect(image.decodeImage).not.toHaveBeenCalled()
	})
})
