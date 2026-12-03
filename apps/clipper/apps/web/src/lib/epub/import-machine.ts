import { createAsyncLogic, setup, types, matchesState } from 'xstate'
import { createBrowserWorkerJob } from 'delightful-local-first/worker/browser-job'
import type { BrowserJobWorker } from 'delightful-local-first/worker/browser-job'
import { createOwnedOperation } from 'delightful-local-first/lifecycle/operation/workflow'
import type { OwnedOperationSpawner } from 'delightful-local-first/lifecycle/operation/contracts'
import type {
	WorkspaceCreationAttempt,
	WorkspaceCreationResult
} from 'delightful-local-first/workspace/creation/contracts'
import { defaultLimits, type PreparedBook } from 'delightful-epub/contracts'
import type { Document } from '../capture/document-schema.js'
import type { OrganizationRequest } from '../capture/organization.js'
import type { SaveResult, SyncReceipt } from '../contracts/storage.js'
import {
	identifyEpubArchive,
	prepareEpubStorage,
	type EpubArchiveIdentity,
	type EpubStorageDraft
} from './storage.js'
import {
	epubImportRequestSchema,
	epubParserReplySchema,
	type EpubImportRequest,
	type EpubImportOutcome,
	type EpubImportResult,
	type EpubParserRequest,
	type EpubParserReply
} from './contracts.js'

type Shutdown = { type: 'SHUTDOWN' }
type StorageInput = { attempt: WorkspaceCreationAttempt<EpubStorageDraft> }
type StorageResult = WorkspaceCreationResult<EpubStorageDraft, SyncReceipt>
export type EpubImportInput = EpubImportRequest & { generation: number }
export type EpubImportCapability = {
	libraryId: string
	isCurrent: () => boolean
	lookup: (identity: EpubArchiveIdentity) => Promise<Document | null>
	openParser: () => BrowserJobWorker
	spawnStorage: OwnedOperationSpawner<StorageInput, StorageResult, Shutdown>
	spawnRestore: OwnedOperationSpawner<OrganizationRequest, SaveResult, Shutdown>
}
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing EPUB import resource')
	return value
}
type Context = {
	request: EpubImportInput | undefined
	operationId: string
	archive: Uint8Array<ArrayBuffer> | undefined
	identity: EpubArchiveIdentity | undefined
	book: PreparedBook | undefined
	draft: EpubStorageDraft | undefined
	result: EpubImportResult
	receipts: SyncReceipt[]
}
function failed(
	context: Context,
	code: Extract<EpubImportResult, { kind: 'failed' }>['code']
): EpubImportResult {
	return { kind: 'failed', operationId: context.operationId, code }
}

/** One library-owned import. Issued native children survive withdrawal until settlement. */
export function createEpubImportMachine(io: EpubImportCapability) {
	const read = createAsyncLogic({
		run: async ({ input }: { input: Blob }) => new Uint8Array(await input.arrayBuffer())
	})
	const hash = createAsyncLogic({
		run: ({ input }: { input: Uint8Array<ArrayBuffer> }) => identifyEpubArchive(io.libraryId, input)
	})
	const lookup = createAsyncLogic({
		run: ({ input }: { input: EpubArchiveIdentity }) => io.lookup(input)
	})
	const prepare = createAsyncLogic({
		run: ({ input }: { input: { archive: Uint8Array<ArrayBuffer>; book: PreparedBook } }) =>
			prepareEpubStorage(io.libraryId, input.archive, input.book)
	})
	const parser = createBrowserWorkerJob<EpubParserRequest, EpubParserReply>()
	const storage = createOwnedOperation<StorageInput, StorageResult, Shutdown>()
	const restore = createOwnedOperation<OrganizationRequest, SaveResult, Shutdown>()
	return setup({
		schemas: {
			input: types<EpubImportInput>(),
			context: types<Context>(),
			output: types<EpubImportOutcome>(),
			events: { SHUTDOWN: types() },
			children: {
				read: types<import('xstate').ActorRefFrom<typeof read>>(),
				hash: types<import('xstate').ActorRefFrom<typeof hash>>(),
				lookup: types<import('xstate').ActorRefFrom<typeof lookup>>(),
				prepare: types<import('xstate').ActorRefFrom<typeof prepare>>(),
				parser: types<import('xstate').ActorRefFrom<typeof parser>>(),
				storage: types<import('xstate').ActorRefFrom<typeof storage>>(),
				restore: types<import('xstate').ActorRefFrom<typeof restore>>()
			}
		},
		actors: { read, hash, lookup, prepare, parser, storage, restore },
		guards: {
			withdrawn: ({ value }: { value: import('xstate').StateValue }) =>
				!io.isCurrent() || matchesState({ working: { control: 'stopping' } }, value)
		}
	}).createMachine({
		id: 'epub-import',
		initial: 'admitting',
		context: ({ input }) => ({
			request: input,
			operationId: input.operationId,
			archive: undefined,
			identity: undefined,
			book: undefined,
			draft: undefined,
			result: { kind: 'cancelled', operationId: input.operationId },
			receipts: []
		}),
		output: ({ context }) => ({ result: context.result, receipts: context.receipts }),
		states: {
			admitting: {
				type: 'choice',
				choice: ({ context }) => {
					const request = epubImportRequestSchema.safeParse(context.request)
					if (!io.isCurrent()) return { target: 'cancelled' }
					if (
						!request.success ||
						!request.data.file.size ||
						request.data.file.size > defaultLimits.archiveBytes
					)
						return { target: 'finished', context: { result: failed(context, 'limitExceeded') } }
					return { target: 'working' }
				}
			},
			working: {
				type: 'parallel',
				states: {
					control: {
						initial: 'active',
						states: { active: { on: { SHUTDOWN: { target: 'stopping' } } }, stopping: {} }
					},
					work: {
						initial: 'reading',
						states: {
							reading: {
								invoke: {
									id: 'read',
									src: 'read',
									input: ({ context }) => required(context.request).file,
									onDone: (args) =>
										args.guards.withdrawn(args)
											? { target: '#epub-import.cancelled' }
											: { target: 'hashing', context: { archive: args.event.output } },
									onError: (args) => ({
										target: '#epub-import.finished',
										context: {
											result: args.guards.withdrawn(args)
												? { kind: 'cancelled', operationId: args.context.operationId }
												: failed(args.context, 'readFailed')
										}
									})
								}
							},
							hashing: {
								invoke: {
									id: 'hash',
									src: 'hash',
									input: ({ context }) => required(context.archive),
									onDone: (args) =>
										args.guards.withdrawn(args)
											? { target: '#epub-import.cancelled' }
											: { target: 'matching', context: { identity: args.event.output } },
									onError: (args) => ({
										target: '#epub-import.finished',
										context: {
											result: args.guards.withdrawn(args)
												? { kind: 'cancelled', operationId: args.context.operationId }
												: failed(args.context, 'readFailed')
										}
									})
								}
							},
							matching: {
								invoke: {
									id: 'lookup',
									src: 'lookup',
									input: ({ context }) => required(context.identity),
									onDone: (args) => {
										if (args.guards.withdrawn(args)) return { target: '#epub-import.cancelled' }
										if (!args.event.output) return { target: 'parsing' }
										if (args.event.output.trashed) return { target: 'restoring' }
										return {
											target: '#epub-import.finished',
											context: {
												result: {
													kind: 'available',
													operationId: args.context.operationId,
													documentId: required(args.context.identity).documentId,
													source: 'existing'
												}
											}
										}
									},
									onError: (args) => ({
										target: '#epub-import.finished',
										context: {
											result: args.guards.withdrawn(args)
												? { kind: 'cancelled', operationId: args.context.operationId }
												: failed(args.context, 'readFailed')
										}
									})
								}
							},
							parsing: {
								initial: 'active',
								invoke: {
									id: 'parser',
									src: 'parser',
									input: ({ context }) => {
										const request = required(context.request)
										return {
											open: io.openParser,
											message: { type: 'PREPARE', ...request },
											decode: (value: unknown) => {
												const reply = epubParserReplySchema.parse(value)
												if (
													reply.operationId !== request.operationId ||
													reply.generation !== request.generation
												)
													throw new Error('Unrelated EPUB parser reply')
												return reply
											}
										}
									},
									onDone: (args) => {
										if (args.guards.withdrawn(args)) return { target: '#epub-import.cancelled' }
										if (matchesState({ working: { work: { parsing: 'draining' } } }, args.value))
											return { target: '#epub-import.finished' }
										const job = args.event.output
										if (job.kind !== 'replied')
											return {
												target: '#epub-import.finished',
												context: { result: failed(args.context, 'parserFailed') }
											}
										if (job.reply.outcome.kind === 'failed')
											return {
												target: '#epub-import.finished',
												context: { result: failed(args.context, job.reply.outcome.code) }
											}
										return { target: 'preparing', context: { book: job.reply.outcome.book } }
									},
									onError: (args) => ({
										target: '#epub-import.finished',
										context: { result: failed(args.context, 'parserFailed') }
									})
								},
								states: {
									active: {
										after: {
											45000: (args, enq) => {
												enq.sendTo('parser', { type: 'CANCEL' })
												return {
													target: 'draining',
													context: { result: failed(args.context, 'timedOut') }
												}
											}
										},
										on: {
											SHUTDOWN: (_, enq) => {
												enq.sendTo('parser', { type: 'CANCEL' })
												return { target: 'draining' }
											}
										}
									},
									draining: {}
								}
							},
							preparing: {
								invoke: {
									id: 'prepare',
									src: 'prepare',
									input: ({ context }) => ({
										archive: required(context.archive),
										book: required(context.book)
									}),
									onDone: (args) =>
										args.guards.withdrawn(args)
											? { target: '#epub-import.cancelled' }
											: {
													target: 'storing',
													context: { draft: args.event.output, book: undefined }
												},
									onError: (args) => ({
										target: '#epub-import.finished',
										context: {
											result: args.guards.withdrawn(args)
												? { kind: 'cancelled', operationId: args.context.operationId }
												: failed(args.context, 'invalidBook')
										}
									})
								}
							},
							storing: {
								invoke: {
									id: 'storage',
									src: 'storage',
									input: ({ context }) => ({
										operationId: context.operationId,
										spawn: io.spawnStorage,
										input: {
											attempt: {
												operationId: required(context.draft).operationId,
												workspaceId: io.libraryId,
												membershipId: required(context.identity).documentId,
												draft: required(context.draft)
											}
										}
									}),
									onDone: (args) => {
										const result = args.event.output
										if (result.kind === 'failed' || result.output.settlement.kind === 'unresolved')
											return { target: '#epub-import.unknown' }
										const settlement = result.output.settlement
										const receipts =
											settlement.kind === 'locallyPersisted' ||
											settlement.kind === 'authorityAccepted'
												? [settlement.workspace]
												: []
										if (args.guards.withdrawn(args))
											return { target: '#epub-import.cancelled', context: { receipts } }
										return {
											target: '#epub-import.finished',
											context: {
												receipts,
												result: receipts.length
													? {
															kind: 'available',
															operationId: args.context.operationId,
															documentId: required(args.context.identity).documentId,
															source: 'imported'
														}
													: failed(args.context, 'storageFailed')
											}
										}
									},
									onError: { target: '#epub-import.unknown' }
								},
								on: {
									SHUTDOWN: (_, enq) => {
										enq.sendTo('storage', { type: 'INTERRUPT', command: { type: 'SHUTDOWN' } })
									}
								}
							},
							restoring: {
								invoke: {
									id: 'restore',
									src: 'restore',
									input: ({ context }) => ({
										operationId: context.operationId,
										spawn: io.spawnRestore,
										input: {
											id: required(context.identity).documentId,
											field: 'trashed',
											value: false
										}
									}),
									onDone: (args) => {
										const result = args.event.output
										if (result.kind === 'failed' || result.output.kind === 'unknown')
											return { target: '#epub-import.unknown' }
										const restored = result.output
										const receipts = restored.kind === 'saved' ? restored.receipts : []
										if (args.guards.withdrawn(args))
											return { target: '#epub-import.cancelled', context: { receipts } }
										return {
											target: '#epub-import.finished',
											context: {
												receipts,
												result:
													restored.kind === 'saved'
														? {
																kind: 'available',
																operationId: args.context.operationId,
																documentId: required(args.context.identity).documentId,
																source: 'restored'
															}
														: failed(args.context, 'restoreFailed')
											}
										}
									},
									onError: { target: '#epub-import.unknown' }
								},
								on: {
									SHUTDOWN: (_, enq) => {
										enq.sendTo('restore', { type: 'INTERRUPT', command: { type: 'SHUTDOWN' } })
									}
								}
							}
						}
					}
				}
			},
			cancelled: {
				entry: ({ context }) => ({
					context: { result: { kind: 'cancelled', operationId: context.operationId } }
				}),
				always: { target: 'finished' }
			},
			unknown: {
				entry: ({ context }) => ({
					context: { result: { kind: 'unknown', operationId: context.operationId } }
				}),
				always: { target: 'finished' }
			},
			finished: {
				type: 'final',
				entry: () => ({
					context: {
						request: undefined,
						archive: undefined,
						identity: undefined,
						book: undefined,
						draft: undefined
					}
				})
			}
		}
	})
}
