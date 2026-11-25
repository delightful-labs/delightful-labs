import { z } from 'zod'
import { lowercaseUuidSchema } from '../../validation/values.js'
import {
	encodedResumePositionSchema,
	encodeResumePosition,
	READER_IMPORT_NOT_NEEDED
} from '../../reader/schema.js'
import { resumeObservationsSchema } from '../../reader/legacy-position.js'
import { createAsyncLogic, setup, types } from 'xstate'
import { ReadTier } from 'jazz-tools'
import type { Db } from 'jazz-tools'
import { app } from './jazz.generated.js'
import { createDomainTransaction } from '../../machines/storage/domain-transaction.js'
import type { TransactionDomainInput } from '../../machines/storage/domain-transaction.js'
import { transactionLifecycle, transactionReceipt } from './transaction.js'
import type { TransactionResource } from './transaction.js'
import type { SyncReceipt } from '../../contracts/storage.js'
import { nativePreferencesComplete, nativePreferencesSchema } from '../../reader/preferences.js'
import type { NativePreferences } from '../../reader/preferences.js'
import { missingLegacyPreferences, readerHistorySchema } from '../../reader/legacy-preferences.js'

type Draft = { libraryId: string }
type Input = TransactionDomainInput<Draft>
const documentLocationSchema = z.object({
	id: lowercaseUuidSchema,
	resumeLocation: encodedResumePositionSchema.nullable()
})
const legacyLocationSchema = documentLocationSchema
	.pick({ id: true })
	.extend({ resumePosition: resumeObservationsSchema })
type LocationPatch = { id: string; resumeLocation: z.infer<typeof encodedResumePositionSchema> }
type Context = Input & {
	library: NativePreferences | null
	patch: Partial<NativePreferences>
	missingDocumentIds: string[]
	locations: LocationPatch[]
}

/** A finite read-only legacy boundary; DLF owns the native transaction lifetime. */
export function createReaderInitialization(
	db: Pick<Db, 'beginTransaction'>,
	libraryId: string,
	isCurrent: () => boolean
) {
	const domain = setup({
		schemas: {
			context: types<Context>(),
			input: types<Input>(),
			output: types<SyncReceipt>(),
			events: { STAGE: types() },
			internalEvents: { STAGED: types() }
		},
		actors: {
			library: createAsyncLogic<NativePreferences | null, TransactionResource>({
				run: async ({ input }) => {
					const row = await input.tx.one(app.libraries.where({ id: libraryId }), {
						tier: ReadTier.LocalFirst,
						firstLoadRemoteWaitMs: 0
					})
					return row ? nativePreferencesSchema.parse(row) : null
				}
			}),
			documents: createAsyncLogic({
				run: async ({ input }: { input: TransactionResource }) =>
					z
						.array(documentLocationSchema)
						.parse(
							await input.tx.all(
								app.libraryDocuments.where({ libraryId }).select('id', 'resumeLocation'),
								{ tier: ReadTier.LocalFirst, firstLoadRemoteWaitMs: 0 }
							)
						)
			}),
			positions: createAsyncLogic({
				run: async ({ input }: { input: { resource: TransactionResource; ids: string[] } }) =>
					z
						.array(legacyLocationSchema)
						.parse(
							await input.resource.tx.all(
								app.libraryDocuments
									.where({ libraryId, id: { in: input.ids } })
									.select('id', 'resumePosition'),
								{ tier: ReadTier.LocalFirst, firstLoadRemoteWaitMs: 0 }
							)
						)
			}),
			history: createAsyncLogic({
				run: async ({ input }: { input: TransactionResource }) =>
					readerHistorySchema.parse(
						await input.tx.all(app.readerOperations.where({ libraryId }), {
							tier: ReadTier.LocalFirst,
							firstLoadRemoteWaitMs: 0
						})
					)
			})
		}
	}).createMachine({
		id: 'reader-initialization-domain',
		context: ({ input }) => ({
			...input,
			library: null,
			patch: {},
			missingDocumentIds: [],
			locations: []
		}),
		initial: 'readingLibrary',
		output: ({ context }) => transactionReceipt(context.resource),
		states: {
			readingLibrary: {
				invoke: {
					src: 'library',
					input: ({ context }) => context.resource,
					onDone: ({ context, event }) => {
						if (!event.output || context.attempt.draft.libraryId !== libraryId)
							return { target: 'unavailable' }
						if (nativePreferencesComplete(event.output))
							return { target: 'readingDocuments', context: { library: event.output } }
						return { target: 'readingHistory', context: { library: event.output } }
					}
				}
			},
			readingHistory: {
				invoke: {
					src: 'history',
					input: ({ context }) => context.resource,
					onDone: ({ context, event }) => {
						if (!context.library) return { target: 'unavailable' }
						const patch = missingLegacyPreferences(context.library, event.output)
						return { target: 'readingDocuments', context: { patch } }
					}
				}
			},
			readingDocuments: {
				invoke: {
					src: 'documents',
					input: ({ context }) => context.resource,
					onDone: ({ event }) => {
						const missingDocumentIds = event.output
							.filter((row) => row.resumeLocation === null)
							.map((row) => row.id)
						return missingDocumentIds.length
							? { target: 'readingPositions', context: { missingDocumentIds } }
							: { target: 'assessing' }
					}
				}
			},
			readingPositions: {
				invoke: {
					src: 'positions',
					input: ({ context }) => ({ resource: context.resource, ids: context.missingDocumentIds }),
					onDone: ({ event }) => ({
						target: 'assessing',
						context: {
							locations: event.output.flatMap((row) =>
								row.resumePosition
									? [{ id: row.id, resumeLocation: encodeResumePosition(row.resumePosition) }]
									: []
							)
						}
					})
				}
			},
			assessing: {
				type: 'choice',
				choice: ({ context }) => ({
					target:
						Object.keys(context.patch).length || context.locations.length ? 'prepared' : 'current'
				})
			},
			prepared: {
				entry: ({ context }, enq) =>
					enq(() => context.owner.send({ type: 'PREPARED', assessment: { outcome: 'eligible' } })),
				on: { STAGE: { target: 'staging' } }
			},
			staging: {
				entry: ({ context, self }, enq) => {
					enq(() => {
						if (Object.keys(context.patch).length)
							context.resource.tx.update(app.libraries, libraryId, context.patch)
						for (const { id, resumeLocation } of context.locations)
							context.resource.tx.update(app.libraryDocuments, id, { resumeLocation })
					})
					enq.sendTo(self, { type: 'STAGED' })
				},
				on: { STAGED: { target: 'done' } }
			},
			current: {
				entry: ({ context }, enq) =>
					enq(() =>
						context.owner.send({
							type: 'PREPARED',
							assessment: { outcome: 'blocked', reason: READER_IMPORT_NOT_NEEDED }
						})
					)
			},
			unavailable: {
				entry: ({ context }, enq) =>
					enq(() =>
						context.owner.send({
							type: 'PREPARED',
							assessment: { outcome: 'blocked', reason: 'Reading parent unavailable' }
						})
					)
			},
			done: { type: 'final' }
		}
	})
	return createDomainTransaction<Draft>(
		(spawn, input) => spawn(domain, { input }),
		transactionLifecycle(db, isCurrent)
	)
}
