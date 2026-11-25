import { createAsyncLogic, setup, types } from 'xstate'
import { ReadTier } from 'jazz-tools'
import type { Db } from 'jazz-tools'
import { z } from 'zod'
import { app } from './jazz.generated.js'
import { createDomainTransaction } from '../../machines/storage/domain-transaction.js'
import type { TransactionDomainInput } from '../../machines/storage/domain-transaction.js'
import { transactionLifecycle, transactionReceipt } from './transaction.js'
import type { TransactionResource } from './transaction.js'
import type { SyncReceipt } from '../../contracts/storage.js'
import { lowercaseUuidSchema } from '../../validation/values.js'
import {
	nativeOrganizationSchema,
	ORGANIZATION_IMPORT_NOT_NEEDED
} from '../../capture/native-organization.js'
import {
	missingLegacyOrganization,
	organizationHistorySchema
} from '../../capture/legacy-organization.js'

type Draft = { libraryId: string }
const documentsSchema = z.array(nativeOrganizationSchema.extend({ id: lowercaseUuidSchema }))
type Context = TransactionDomainInput<Draft> & {
	documents: z.infer<typeof documentsSchema>
	patches: ReturnType<typeof missingLegacyOrganization>
}

/** Finite import only. DLF retains transaction custody through actual local settlement. */
export function createOrganizationInitialization(
	db: Pick<Db, 'beginTransaction' | 'all'>,
	libraryId: string,
	isCurrent: () => boolean
) {
	const domain = setup({
		schemas: {
			context: types<Context>(),
			input: types<TransactionDomainInput<Draft>>(),
			output: types<SyncReceipt>(),
			events: { STAGE: types() },
			internalEvents: { STAGED: types() }
		},
		actors: {
			documents: createAsyncLogic({
				run: async ({ input }: { input: TransactionResource }) =>
					documentsSchema.parse(
						await input.tx.all(
							app.libraryDocuments
								.where({ libraryId })
								.select('id', 'readingStatus', 'isFavorite', 'trashed'),
							{
								tier: ReadTier.LocalFirst,
								firstLoadRemoteWaitMs: 0
							}
						)
					)
			}),
			history: createAsyncLogic({
				run: async () =>
					organizationHistorySchema.parse(
						await db.all(app.organizationOperations.where({ libraryId }), {
							tier: ReadTier.LocalFirst,
							firstLoadRemoteWaitMs: 0
						})
					)
			})
		}
	}).createMachine({
		id: 'organization-initialization-domain',
		context: ({ input }) => ({ ...input, documents: [], patches: [] }),
		initial: 'readingDocuments',
		output: ({ context }) => transactionReceipt(context.resource),
		states: {
			readingDocuments: {
				invoke: {
					src: 'documents',
					input: ({ context }) => context.resource,
					onDone: ({ context, event }) => {
						if (context.attempt.draft.libraryId !== libraryId) return { target: 'unavailable' }
						const documents = event.output.filter((row) =>
							Object.values(row).some((value) => value === null)
						)
						return documents.length
							? { target: 'readingHistory', context: { documents } }
							: { target: 'current' }
					}
				}
			},
			readingHistory: {
				invoke: {
					src: 'history',
					onDone: ({ context, event }) => {
						const patches = missingLegacyOrganization(context.documents, event.output)
						return patches.length
							? { target: 'prepared', context: { patches } }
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
					enq(() => {
						for (const { id, patch } of context.patches)
							context.resource.tx.update(app.libraryDocuments, id, patch)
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
							assessment: { outcome: 'blocked', reason: ORGANIZATION_IMPORT_NOT_NEEDED }
						})
					)
			},
			unavailable: {
				entry: ({ context }, enq) =>
					enq(() =>
						context.owner.send({
							type: 'PREPARED',
							assessment: { outcome: 'blocked', reason: 'Library unavailable' }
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
