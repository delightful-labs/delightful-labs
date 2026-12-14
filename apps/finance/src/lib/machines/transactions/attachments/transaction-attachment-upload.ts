import type { Db as JazzDb } from 'jazz-tools'
import { app } from '#lib/queries.js'
import {
	MAX_TRANSACTION_ATTACHMENT_BYTES,
	isTransactionAttachmentType
} from '#lib/domain/transaction-attachments.js'
import { setup, types, createAsyncLogic } from 'xstate'

type Db = Pick<JazzDb, 'insert' | 'insertStreaming'>
export type TransactionAttachmentInput = {
	db: Db
	transaction: { id: string; accountId: string; organizationId: string }
	file: Pick<File, 'name' | 'type' | 'size'>
	bytes: Uint8Array
	position?: number
}
export type TransactionAttachmentUploadResult = { outcome: 'attached' | 'failed'; fileId?: string }
type Output = TransactionAttachmentUploadResult
type Context = TransactionAttachmentInput & {
	fileId: string | undefined
	output: Output | undefined
}
type Event = { type: 'SHUTDOWN' }

function required(value: string | undefined): string {
	if (value === undefined) throw new Error('Attachment file is not registered')
	return value
}
const ownedActors3 = {
	registerFile: createAsyncLogic({
		run: async ({ input }: { input: TransactionAttachmentInput }) => {
			const result = await input.db.insertStreaming(app.files, {
				transactionId: input.transaction.id,
				fileName: input.file.name,
				mimeType: input.file.type,
				sizeBytes: input.file.size,
				data: new Blob([new Uint8Array(input.bytes)]).stream()
			})
			await result.wait({ tier: 'local' })
			return result.value.id
		}
	}),
	linkAttachment: createAsyncLogic({
		run: async ({ input }: { input: TransactionAttachmentInput & { fileId: string } }) => {
			const result = input.db.insert(app.transactionAttachments, {
				transactionId: input.transaction.id,
				fileId: input.fileId,
				position: input.position ?? null
			})
			await result.wait({ tier: 'local' })
		}
	})
}
const events0 = {
	SHUTDOWN: types<{}>()
}

export const transactionAttachmentUploadMachine = setup({
	schemas: {
		context: types<Context>(),
		events: events0,
		input: types<TransactionAttachmentInput>(),
		output: types<Output>(),
		children: {
			registerFile: types<import('xstate').ActorRefFrom<(typeof ownedActors3)['registerFile']>>(),
			linkAttachment:
				types<import('xstate').ActorRefFrom<(typeof ownedActors3)['linkAttachment']>>()
		}
	},
	actors: ownedActors3
}).createMachine({
	id: 'transaction-attachment-upload',
	initial: 'validating',
	context: ({ input }) => ({
		...input,
		fileId: undefined,
		output: undefined
	}),
	output: ({ context }) => context.output ?? { outcome: 'failed' },
	states: {
		validating: {
			always: (args) => {
				const { file, bytes, position } = args.context
				if (
					isTransactionAttachmentType(file.type) &&
					file.size > 0 &&
					file.size <= MAX_TRANSACTION_ATTACHMENT_BYTES &&
					bytes.byteLength === file.size &&
					(position === undefined || (Number.isSafeInteger(position) && position >= 0))
				) {
					return { target: 'registeringFile' }
				}
				return { target: 'failed' }
			}
		},
		registeringFile: {
			invoke: {
				src: 'registerFile',
				input: ({ context }) => context,
				onDone: (args) => {
					return { target: 'linkingAttachment', context: { fileId: args.event.output } }
				},
				onError: () => {
					return { target: 'failed', context: { output: { outcome: 'failed' } } }
				}
			}
		},
		linkingAttachment: {
			invoke: {
				src: 'linkAttachment',
				input: ({ context }) => {
					return { ...context, fileId: required(context.fileId) }
				},
				onDone: (args) => {
					return {
						target: 'attached',
						context: { output: { outcome: 'attached', fileId: required(args.context.fileId) } }
					}
				},
				// A rejected local wait may have created the link. Keep the file intact
				// so a link that did commit cannot point at deleted file data.
				onError: () => {
					return { target: 'failed', context: { output: { outcome: 'failed' } } }
				}
			}
		},
		attached: {
			type: 'final'
		},
		failed: {
			type: 'final',
			entry: () => {
				return { context: { output: { outcome: 'failed' } } }
			}
		}
	}
})
