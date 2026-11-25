import { createAsyncLogic, setup, types } from 'xstate'
import { ReadTier } from 'jazz-tools'
import type { Db } from 'jazz-tools'
import { z } from 'zod'
import { tagOperationSchema, type TagOperation } from '../../capture/legacy-tags.js'
import { tagSchema, tagMembershipSchema } from '../../capture/tags.js'
import { prepareLegacyTags } from './tag-import.js'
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
	tags: z.infer<typeof tagSchema>[]
	memberships: z.infer<typeof tagMembershipSchema>[]
	history: TagOperation[]
	tagPatches: Awaited<ReturnType<typeof prepareLegacyTags>>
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
			nativeTags: createAsyncLogic({
				run: async ({ input }: { input: TransactionResource }) => {
					const [tags, memberships] = await Promise.all([
						input.tx.all(app.tags.where({ libraryId }), {
							tier: ReadTier.LocalFirst,
							firstLoadRemoteWaitMs: 0
						}),
						input.tx.all(app.documentTags.where({ libraryId }), {
							tier: ReadTier.LocalFirst,
							firstLoadRemoteWaitMs: 0
						})
					])
					return {
						tags: z.array(tagSchema).parse(tags),
						memberships: z.array(tagMembershipSchema).parse(memberships)
					}
				}
			}),
			tagHistory: createAsyncLogic({
				run: async () =>
					z.array(tagOperationSchema).parse(
						await db.all(app.tagOperations.where({ libraryId }), {
							tier: ReadTier.LocalFirst,
							firstLoadRemoteWaitMs: 0
						})
					)
			}),
			tagIdentities: createAsyncLogic({
				run: ({ input }: { input: TagOperation[] }) => prepareLegacyTags(libraryId, input)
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
		context: ({ input }) => ({
			...input,
			documents: [],
			patches: [],
			tags: [],
			memberships: [],
			history: [],
			tagPatches: { tags: [], memberships: [] }
		}),
		initial: 'readingDocuments',
		output: ({ context }) => transactionReceipt(context.resource),
		states: {
			readingDocuments: {
				invoke: {
					src: 'documents',
					input: ({ context }) => context.resource,
					onDone: ({ context, event }) => {
						if (context.attempt.draft.libraryId !== libraryId) return { target: 'unavailable' }
						const documents = event.output
						const incomplete = documents.some((row) =>
							Object.values(row).some((value) => value === null)
						)
						return incomplete
							? { target: 'readingHistory', context: { documents } }
							: { target: 'readingNativeTags', context: { documents } }
					}
				}
			},
			readingHistory: {
				invoke: {
					src: 'history',
					onDone: ({ context, event }) => {
						const patches = missingLegacyOrganization(context.documents, event.output)
						return { target: 'readingNativeTags', context: { patches } }
					}
				}
			},
			readingNativeTags: {
				invoke: {
					src: 'nativeTags',
					input: ({ context }) => context.resource,
					onDone: ({ event }) => ({ target: 'readingTagHistory', context: event.output })
				}
			},
			readingTagHistory: {
				invoke: {
					src: 'tagHistory',
					onDone: ({ event }) => ({
						target: 'preparingTagIdentities',
						context: { history: event.output }
					})
				}
			},
			preparingTagIdentities: {
				invoke: {
					src: 'tagIdentities',
					input: ({ context }) => context.history,
					onDone: ({ context, event }) => {
						const tags = event.output.tags.filter(
							(row) => !context.tags.some((known) => known.id === row.id)
						)
						const memberships = event.output.memberships.filter(
							(row) =>
								context.documents.some((document) => document.id === row.documentId) &&
								!context.memberships.some((known) => known.id === row.id)
						)
						return tags.length || memberships.length || context.patches.length
							? { target: 'prepared', context: { tagPatches: { tags, memberships } } }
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
						for (const { id, ...tag } of context.tagPatches.tags)
							context.resource.tx.upsert(app.tags, id, tag)
						for (const { id, ...membership } of context.tagPatches.memberships)
							context.resource.tx.upsert(app.documentTags, id, membership)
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
