import { createOwnedOperation } from 'delightful-local-first/lifecycle/operation/workflow'
import { ZodError } from 'zod'
import { identityLogic } from '../identity.js'
import type { EventPayload } from '../events.js'
import {
	types,
	setup,
	createAsyncLogic,
	matchesState,
	type Snapshot,
	type StateValue
} from 'xstate'

import type { WorkspaceCreationResult } from 'delightful-local-first/workspace/creation/contracts'
import { tagIdentity, tagNameSchema } from '../../capture/tags.js'
import { isTagManagementRequest } from '../../capture/organization.js'
import type { OrganizationRequest } from '../../capture/organization.js'
import type { SaveResult, SyncReceipt } from '../../contracts/storage.js'
export type OrganizationDraft =
	| Exclude<OrganizationRequest, { field: 'tag' }>
	| (Extract<OrganizationRequest, { field: 'tag' }> & Awaited<ReturnType<typeof tagIdentity>>)
export async function prepareOrganizationDraft(
	libraryId: string,
	request: OrganizationRequest
): Promise<OrganizationDraft> {
	if (request.field === 'tagCreate') {
		const value = tagNameSchema.parse(request.value)
		const identity = await tagIdentity(libraryId, request.id, value)
		return { ...request, id: identity.tagId, value }
	}
	if (request.field === 'tagName') return { ...request, value: tagNameSchema.parse(request.value) }
	if (request.field !== 'tag') return request
	return { ...request, ...(await tagIdentity(libraryId, request.id, request.value)) }
}
export type OrganizationStageResult = WorkspaceCreationResult<OrganizationDraft, SyncReceipt>
export type OrganizationStage = (
	spawn: import('../children.js').ChildSpawner,
	input: {
		attempt: {
			operationId: string
			workspaceId: string
			membershipId: string
			draft: OrganizationDraft
		}
	}
) => import('xstate').ActorInstance<
	Snapshot<OrganizationStageResult>,
	{ type: 'SHUTDOWN' | 'CANCEL' }
>
function required<T>(v: T | undefined): T {
	if (v === undefined) throw new Error('Missing organization resource')
	return v
}
export function createOrganizationMachine(
	stage: OrganizationStage,
	isCurrent: () => boolean,
	prepare: (request: OrganizationRequest) => Promise<OrganizationDraft>
) {
	const preparation = createAsyncLogic({
		run: ({ input }: { input: OrganizationRequest }) => prepare(input)
	})
	const operation = createOwnedOperation<
		Parameters<OrganizationStage>[1],
		OrganizationStageResult,
		{ type: 'SHUTDOWN' }
	>()
	type Context = {
		request: OrganizationRequest | undefined
		draft: OrganizationDraft | undefined
		operationId: string
		result: SaveResult | undefined
	}
	const model = setup({
		schemas: {
			context: types<Context>(),
			events: {
				SHUTDOWN: types<EventPayload<{ type: 'SHUTDOWN' }, 'SHUTDOWN'>>()
			},
			input: types<OrganizationRequest>(),
			output: types<SaveResult>(),
			tags: types<string>(),
			children: {
				identity: types<import('xstate').ActorRefFrom<typeof identityLogic>>(),
				preparation: types<import('xstate').ActorRefFrom<typeof preparation>>(),
				stage: types<import('xstate').ActorRefFrom<typeof operation>>()
			}
		},
		actors: { preparation, identity: identityLogic, operation },
		guards: {
			stale: () => !isCurrent(),
			stopping: ({ value }: { value: import('xstate').StateValue }) =>
				matchesState({ working: { control: 'stopping' } }, value)
		}
	})

	type PreparationArgs = {
		value: StateValue
		guards: { stopping: (args: { value: StateValue }) => boolean; stale: () => boolean }
	}
	const preparationTransitions = {
		input: ({ context }: { context: Context }) => required(context.request),
		onDone: (
			args: PreparationArgs & { event: { output: OrganizationDraft } }
		):
			| { target: '#organization-save.interrupted' }
			| { target: 'writing'; context: { draft: OrganizationDraft } } => {
			if (args.guards.stopping(args) || args.guards.stale())
				return { target: '#organization-save.interrupted' }
			return { target: 'writing', context: { draft: args.event.output } }
		},
		onError: (
			args: PreparationArgs & { context: Context; event: { error: unknown } }
		): {
			target: '#organization-save.interrupted' | '#organization-save.failed'
			context?: { result: SaveResult }
		} => {
			if (args.guards.stopping(args) || args.guards.stale())
				return { target: '#organization-save.interrupted' }
			if (
				args.event.error instanceof ZodError &&
				args.context.request &&
				isTagManagementRequest(args.context.request)
			)
				return {
					target: '#organization-save.failed',
					context: {
						result: {
							kind: 'blocked',
							operationId: args.context.operationId,
							reason: 'invalidName'
						}
					}
				}
			return { target: '#organization-save.failed' }
		}
	}

	return model.createMachine({
		id: 'organization-save',
		initial: 'identifying',
		context: ({ input }) => ({
			request: { ...input },
			draft: undefined,
			operationId: '',
			result: undefined
		}),
		output: ({ context }) => required(context.result),
		states: {
			identifying: {
				initial: 'active',
				states: { active: {}, stopping: {} },
				invoke: {
					id: 'identity',
					src: 'identity',
					onDone: ({ event, value }) => ({
						target: matchesState({ identifying: 'stopping' }, value) ? 'interrupted' : 'admitting',
						context: { operationId: event.output }
					}),
					onError: { target: 'failed' }
				},
				on: { SHUTDOWN: { target: '.stopping' } }
			},
			admitting: {
				type: 'choice',
				choice: (args) => {
					if (args.guards.stale()) {
						return { target: 'interrupted' }
					}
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
						initial: 'preparing',
						states: {
							preparing: { invoke: { src: 'preparation', ...preparationTransitions } },
							writing: {
								invoke: {
									id: 'stage',
									src: 'operation',
									input: ({ context }) => ({
										operationId: context.operationId,
										spawn: stage,
										input: {
											attempt: {
												operationId: context.operationId,
												workspaceId: context.operationId,
												membershipId: context.operationId,
												draft: required(context.draft)
											}
										}
									}),
									onDone: (args) => {
										const operation = args.event.output
										if (operation.kind === 'failed') return { target: '#organization-save.unknown' }
										const output = operation.output

										if (!output || output.settlement.kind === 'unresolved') {
											return { target: '#organization-save.unknown' }
										}
										if (matchesState({ working: { control: 'stopping' } }, args.value)) {
											return { target: '#organization-save.interrupted' }
										}
										if (args.guards.stale()) {
											return { target: '#organization-save.interrupted' }
										}
										if (
											output.outcome === 'blocked' &&
											args.context.request !== undefined &&
											isTagManagementRequest(args.context.request)
										)
											return {
												target: '#organization-save.failed',
												context: {
													result: {
														kind: 'blocked',
														operationId: args.context.operationId,
														reason:
															output.reason === 'duplicateName'
																? 'duplicateName'
																: 'unavailableReference'
													}
												}
											}
										if (output?.settlement.kind === 'locallyPersisted') {
											return {
												target: '#organization-save.saved',
												context: {
													result: {
														kind: 'saved',
														operationId: args.context.operationId,
														receipts:
															output?.settlement.kind === 'locallyPersisted'
																? [output.settlement.workspace]
																: []
													}
												}
											}
										}
										return { target: '#organization-save.failed' }
									},
									onError: { target: '#organization-save.unknown' }
								},
								on: {
									SHUTDOWN: (_, enq) => {
										enq.sendTo('stage', { type: 'INTERRUPT', command: { type: 'SHUTDOWN' } })
									}
								}
							}
						}
					}
				}
			},
			saved: {
				type: 'final',
				entry: () => {
					return { context: { request: undefined, draft: undefined } }
				}
			},
			unknown: {
				type: 'final',
				entry: (args) => {
					return {
						context: {
							result: { kind: 'unknown', operationId: args.context.operationId },
							request: undefined,
							draft: undefined
						}
					}
				}
			},
			interrupted: {
				type: 'final',
				entry: (args) => {
					return {
						context: {
							result: { kind: 'interrupted', operationId: args.context.operationId },
							request: undefined,
							draft: undefined
						}
					}
				}
			},
			failed: {
				type: 'final',
				entry: (args) => {
					return {
						context: {
							result: args.context.result ?? {
								kind: 'failed',
								operationId: args.context.operationId
							},
							request: undefined,
							draft: undefined
						}
					}
				}
			}
		}
	})
}
