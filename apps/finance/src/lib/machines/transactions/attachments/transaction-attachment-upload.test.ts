import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createJazz, memory } from 'jazz-tools/backend'
import { app } from '#lib/queries.js'
import permissions from '#lib/jazz.permissions.json' with { type: 'json' }
import { transactionAttachmentUploadMachine } from './transaction-attachment-upload.js'
import { createActor, createAsyncLogic, toPromise } from 'xstate'

let authority: ReturnType<typeof createJazz>
beforeEach(async () => {
	authority = createJazz({ app, permissions, store: memory() })
	await authority.ready()
})
afterEach(async () => authority.close())
const transaction = {
	id: '44444444-4444-4444-8444-444444444444',
	accountId: '11111111-1111-4111-8111-111111111111',
	organizationId: '22222222-2222-4222-8222-222222222222'
}
const file = { name: 'receipt.webp', type: 'image/webp', size: 600 * 1024 }
const bytes = Uint8Array.from({ length: file.size }, (_, index) => index % 251)

describe('transaction attachment upload actor', () => {
	it('stores a PDF with exact native bytes and its original filename and MIME', async () => {
		const bytes = new TextEncoder().encode('%PDF-1.7\nunchanged receipt\n%%EOF\n')
		const file = { name: 'original.pdf', type: 'application/pdf', size: bytes.length }
		const actor = createActor(transactionAttachmentUploadMachine, {
			input: { db: authority.db, transaction, file, bytes, position: 1 }
		}).start()
		try {
			expect(await toPromise(actor)).toMatchObject({ outcome: 'attached' })
			const [saved] = await authority.db.all(app.files)
			expect(saved).toMatchObject({
				fileName: file.name,
				mimeType: file.type,
				sizeBytes: bytes.length,
				data: bytes
			})
			expect(await authority.db.all(app.transactionAttachments)).toMatchObject([
				{ transactionId: transaction.id, fileId: saved?.id, position: 1 }
			])
		} finally {
			actor.stop()
		}
	})

	it.each([-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN])(
		'rejects invalid attachment position %s before issuing a file write',
		async (position) => {
			const actor = createActor(transactionAttachmentUploadMachine, {
				input: { db: authority.db, transaction, file, bytes, position }
			}).start()
			try {
				expect(await toPromise(actor)).toEqual({ outcome: 'failed' })
				expect(await authority.db.all(app.files)).toEqual([])
			} finally {
				actor.stop()
			}
		}
	)

	it('rejects mismatched PDF size before a native write', async () => {
		const actor = createActor(transactionAttachmentUploadMachine, {
			input: {
				db: authority.db,
				transaction,
				file: { name: 'receipt.pdf', type: 'application/pdf', size: 5 },
				bytes: new Uint8Array(2)
			}
		}).start()
		try {
			expect(await toPromise(actor)).toEqual({ outcome: 'failed' })
			expect(await authority.db.all(app.files)).toEqual([])
		} finally {
			actor.stop()
		}
	})
	it('stores complete native bytes and links the durable file', async () => {
		const actor = createActor(transactionAttachmentUploadMachine, {
			input: { db: authority.db, transaction, file, bytes }
		}).start()
		try {
			const result = await toPromise(actor)
			expect(result.outcome).toBe('attached')
			const [saved] = await authority.db.all(app.files)
			expect(saved).toMatchObject({ id: result.fileId, fileName: file.name, sizeBytes: file.size })
			expect(saved?.data).toEqual(bytes)
			expect(await authority.db.all(app.transactionAttachments)).toMatchObject([
				{ transactionId: transaction.id, fileId: result.fileId }
			])
		} finally {
			actor.stop()
		}
	})

	it('retains file bytes when relation settlement is uncertain', async () => {
		const actor = createActor(
			transactionAttachmentUploadMachine.provide({
				actors: {
					linkAttachment: createAsyncLogic({
						run: async () => {
							throw new Error('unknown settlement')
						}
					})
				}
			}),
			{ input: { db: authority.db, transaction, file, bytes } }
		).start()
		try {
			expect(await toPromise(actor)).toEqual({ outcome: 'failed' })
			const files = await authority.db.all(app.files)
			expect(files).toHaveLength(1)
			expect(files[0]?.data).toEqual(bytes)
		} finally {
			actor.stop()
		}
	})

	it('does not link a file when its write fails', async () => {
		const actor = createActor(
			transactionAttachmentUploadMachine.provide({
				actors: {
					registerFile: createAsyncLogic<string>({
						run: async () => {
							throw new Error('write failed')
						}
					})
				}
			}),
			{ input: { db: authority.db, transaction, file, bytes } }
		).start()
		try {
			expect(await toPromise(actor)).toEqual({ outcome: 'failed' })
			expect(await authority.db.all(app.transactionAttachments)).toEqual([])
		} finally {
			actor.stop()
		}
	})
})
