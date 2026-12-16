import { z } from 'zod'
import { lowercaseUuidSchema } from '../../validation/values.js'
import { ReadTier } from 'jazz-tools'
import type { Db } from 'jazz-tools'
import { createDomainTransaction } from '../../machines/storage/domain-transaction.js'
import { createReaderDomain } from '../../machines/storage/reader-domain.js'
import {
	readerChangeSchema,
	readerDocumentStateSchema,
	encodeResumePosition,
	storedResumePositionSchema,
	storedBookResumePositionSchema
} from '../../reader/schema.js'
import type { ReaderChange } from '../../reader/schema.js'
import { transactionLifecycle, transactionReceipt } from './transaction.js'
import { app } from './jazz.generated.js'
import { nativePreferencesSchema, preferencesFromNative } from '../../reader/preferences.js'
import type { ReaderCapability, ReaderStageSpawner } from '../../contracts/reader.js'
const nativeReaderDocumentStateSchema = readerDocumentStateSchema
	.extend({
		resumePosition: storedResumePositionSchema,
		epubResumePosition: storedBookResumePositionSchema,
		epubId: lowercaseUuidSchema.nullable().default(null)
	})
	.transform(({ epubId, epubResumePosition, ...document }) => ({
		...document,
		resumePosition: epubId === null ? document.resumePosition : epubResumePosition
	}))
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
						const [library, document, chapter] = await Promise.allSettled([
							resource.tx.one(app.libraries.where({ id: libraryId }), {
								tier: ReadTier.LocalFirst
							}),
							resource.tx.one(
								app.libraryDocuments
									.where({ id: draft.documentId ?? libraryId, libraryId })
									.select('id', 'epubId'),
								{ tier: ReadTier.LocalFirst }
							),
							draft.field === 'position' && draft.value.version === 2
								? resource.tx.one(
										app.epubChapters
											.where({ id: draft.value.chapterId, libraryId })
											.select('id', 'epubId', 'path', 'preparationVersion', 'textHash', 'linear'),
										{ tier: ReadTier.LocalFirst }
									)
								: Promise.resolve(null)
						])
						if (library.status === 'rejected') throw library.reason
						if (document.status === 'rejected') throw document.reason
						if (chapter.status === 'rejected') throw chapter.reason
						return {
							draft,
							library: library.value,
							document: document.value,
							chapter: chapter.value
						}
					},
					updatePosition: (resource, { draft }) => {
						if (draft.field !== 'position') throw new Error('Invalid position mutation')
						const { progress, ...resumePosition } = draft.value
						const patch =
							resumePosition.version === 2
								? {
										readingProgress: progress,
										epubResumePosition: encodeResumePosition(resumePosition)
									}
								: {
										readingProgress: progress,
										resumePosition: encodeResumePosition(resumePosition)
									}
						resource.tx.update(app.libraryDocuments, draft.documentId, patch)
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

	return {
		stage,
		capability: {
			isCurrent,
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
						.select('id', 'epubId', 'readingProgress', 'resumePosition', 'epubResumePosition'),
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
