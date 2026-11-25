import { z } from 'zod'
import { ReadTier } from 'jazz-tools'
import type { Db } from 'jazz-tools'
import { createDomainTransaction } from '../../machines/storage/domain-transaction.js'
import { createReaderDomain } from '../../machines/storage/reader-domain.js'
import {
	readerChangeSchema,
	readerDocumentStateSchema,
	encodeResumePosition,
	storedResumePositionSchema
} from '../../reader/schema.js'
import type { ReaderChange } from '../../reader/schema.js'
import { transactionLifecycle, transactionReceipt } from './transaction.js'
import { app } from './jazz.generated.js'
import { createReaderInitialization } from './reader-initialization.js'
import { nativePreferencesSchema, preferencesFromNative } from '../../reader/preferences.js'
import type { ReaderCapability, ReaderStageSpawner } from '../../contracts/reader.js'
const nativeReaderDocumentStateSchema = readerDocumentStateSchema
	.omit({ resumePosition: true })
	.extend({
		resumeLocation: storedResumePositionSchema
	})
	.transform(({ resumeLocation, ...row }) => ({ ...row, resumePosition: resumeLocation }))
export function createReaderRecords(
	db: Pick<Db, 'one' | 'all' | 'beginTransaction' | 'subscribe'>,
	libraryId: string,
	isCurrent: () => boolean
) {
	const stage = createDomainTransaction<ReaderChange>(
		(spawn, input) =>
			spawn(
				createReaderDomain({
					read: async (resource, input) => {
						const draft = readerChangeSchema.parse(input)
						const [library, document] = await Promise.allSettled([
							resource.tx.one(app.libraries.where({ id: libraryId }), {
								tier: ReadTier.LocalFirst
							}),
							resource.tx.one(
								app.libraryDocuments
									.where({ id: draft.documentId ?? libraryId, libraryId })
									.select('id'),
								{ tier: ReadTier.LocalFirst }
							)
						])
						if (library.status === 'rejected') throw library.reason
						if (document.status === 'rejected') throw document.reason
						return {
							draft,
							library: library.value,
							document: document.value
						}
					},
					updatePosition: (resource, { draft }) => {
						if (draft.field !== 'position') throw new Error('Invalid position mutation')
						const { progress, ...resumePosition } = draft.value
						resource.tx.update(app.libraryDocuments, draft.documentId, {
							readingProgress: progress,
							resumeLocation: encodeResumePosition(resumePosition)
						})
					},
					updatePreference: (resource, { draft }) => {
						if (draft.field === 'position') throw new Error('Invalid preference mutation')
						const patch =
							draft.field === 'theme'
								? { readerTheme: draft.value }
								: draft.field === 'font'
									? { readerFont: draft.value }
									: draft.field === 'size'
										? { readerSize: draft.value }
										: draft.field === 'spacing'
											? { readerSpacing: draft.value }
											: { readerWidth: draft.value }
						resource.tx.update(app.libraries, libraryId, patch)
					},
					receipt: transactionReceipt
				}),
				{ input }
			),
		transactionLifecycle(db, isCurrent)
	)

	const initialize = createReaderInitialization(db, libraryId, isCurrent)
	return {
		stage,
		initialize,
		capability: {
			isCurrent,
			spawnInitialize: (spawn, operationId) =>
				spawn(initialize, {
					input: {
						attempt: {
							operationId,
							workspaceId: operationId,
							membershipId: operationId,
							draft: { libraryId }
						}
					}
				}),
			spawnWrite: (spawn: ReaderStageSpawner, change: ReaderChange, operationId: string) => {
				return spawn(stage, {
					input: {
						attempt: {
							operationId,
							workspaceId: operationId,
							membershipId: operationId,
							draft: change
						}
					}
				})
			},
			subscribeDocuments: (next, error) =>
				db.subscribe(
					app.libraryDocuments
						.where({ libraryId })
						.select('id', 'readingProgress', 'resumeLocation'),
					{
						onUpdate: (rows) => {
							const parsed = z.array(nativeReaderDocumentStateSchema).safeParse(rows)
							if (!parsed.success) {
								error()
								return
							}
							next(parsed.data)
						},
						onError: error
					},
					{ tier: ReadTier.LocalFirst }
				),
			subscribe: (next, error) =>
				db.subscribe(
					app.libraries
						.where({ id: libraryId })
						.select('readerTheme', 'readerFont', 'readerSize', 'readerSpacing', 'readerWidth'),
					{
						onUpdate: (rows) => {
							const parsed = nativePreferencesSchema.safeParse(rows[0])
							if (!parsed.success) {
								error()
								return
							}
							next(preferencesFromNative(parsed.data))
						},
						onError: error
					},
					{ tier: ReadTier.LocalFirst }
				)
		} satisfies ReaderCapability
	}
}
