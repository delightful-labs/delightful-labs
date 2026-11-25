import { createAsyncLogic, setup, types } from 'xstate'
import { ReadTier } from 'jazz-tools'
import type { Db } from 'jazz-tools'
import { app } from './jazz.generated.js'
import { createDomainTransaction } from '../../machines/storage/domain-transaction.js'
import type { TransactionDomainInput } from '../../machines/storage/domain-transaction.js'
import { transactionLifecycle, transactionReceipt } from './transaction.js'
import type { TransactionResource } from './transaction.js'
import type { SyncReceipt } from '../../contracts/storage.js'
import {
	nativePreferencesComplete,
	nativePreferencesSchema,
	PREFERENCE_IMPORT_NOT_NEEDED
} from '../../reader/preferences.js'
import type { NativePreferences } from '../../reader/preferences.js'
import { missingLegacyPreferences, readerHistorySchema } from '../../reader/legacy-preferences.js'

type Draft = { libraryId: string }
type Input = TransactionDomainInput<Draft>
type Context = Input & { library: NativePreferences | null; patch: Partial<NativePreferences> }

/** A finite read-only legacy boundary; DLF owns the native transaction lifetime. */
export function createPreferenceInitialization(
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
		id: 'reader-preferences-initialization-domain',
		context: ({ input }) => ({ ...input, library: null, patch: {} }),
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
						if (nativePreferencesComplete(event.output)) return { target: 'current' }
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
						return Object.keys(patch).length
							? { target: 'prepared', context: { patch } }
							: { target: 'current' }
					}
				}
			},
			prepared: {
				entry: ({ context }, enq) =>
					enq(() => context.owner.send({ type: 'PREPARED', assessment: { outcome: 'eligible' } })),
				on: { STAGE: { target: 'staging' } }
			},
			staging: {
				entry: ({ context, self }, enq) => {
					enq(() => context.resource.tx.update(app.libraries, libraryId, context.patch))
					enq.sendTo(self, { type: 'STAGED' })
				},
				on: { STAGED: { target: 'done' } }
			},
			current: {
				entry: ({ context }, enq) =>
					enq(() =>
						context.owner.send({
							type: 'PREPARED',
							assessment: { outcome: 'blocked', reason: PREFERENCE_IMPORT_NOT_NEEDED }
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
