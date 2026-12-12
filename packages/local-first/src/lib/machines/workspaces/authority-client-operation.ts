import { matchesState, type StateValue, types, createAsyncLogic, setup } from 'xstate'

import type { EventPayload } from '../../contracts/machine-events.js'
import type { InvitationEvent, InvitationReadiness } from '../../contracts/workspace-invitation.js'

export type AuthorityClientSettlement<Reply> =
	| { kind: 'notStarted' }
	| { kind: 'confirmed'; decision: Reply }
	| { kind: 'unknown' }
export type AuthorityClientCompletion<Reply> =
	| { outcome: 'completed'; settlement: { kind: 'confirmed'; decision: Reply } }
	| { outcome: 'invalid'; settlement: { kind: 'notStarted' } }
	| {
			outcome: 'blocked'
			reason: 'sessionUnavailable' | 'authorityUnavailable'
			settlement: { kind: 'notStarted' }
	  }
	| { outcome: 'failed'; settlement: { kind: 'notStarted' | 'unknown' } }
	| {
			outcome: 'cancelled' | 'scopeChanged' | 'closed'
			settlement: AuthorityClientSettlement<Reply>
	  }
export type AuthorityClientResult<Identity, Reply> = {
	identity: Identity
	result: AuthorityClientCompletion<Reply>
}
type Readiness<Identity> = Readonly<{ assess: (identity: Identity) => InvitationReadiness }>
type AuthorityInput<Request, Capability> = { request: Request; capability: Capability }
type AuthorityContext<Identity, Request, Reply, Capability> = {
	record: { identity: Identity }
	resources: { request: Request | undefined; capability: Capability | undefined }
	operation: {
		settlement: AuthorityClientSettlement<Reply>
		result: AuthorityClientCompletion<Reply> | undefined
	}
}
export type AuthorityClientConfiguration<
	Identity,
	Request,
	Reply,
	Capability extends Readiness<Identity>
> = Readonly<{
	/** Capture caller-owned data before admission; preserve opaque resources as resources. */
	capture: (request: Request) => Request
	identity: (request: Request) => Identity
	valid: (request: Request) => boolean
	/** One selected authenticated I/O. No orchestration or retry belongs in this leaf. */
	execute: (capability: Capability, request: Request) => PromiseLike<Reply>
}>
function required<Value>(value: Value | undefined): Value {
	if (value === undefined) throw new Error('Missing invitation operation resource')
	return value
}
/** One explicit online administration operation; never a startup or ordinary local-read dependency. */
export function createAuthorityClientOperation<
	Identity extends { operationId: string },
	Request,
	Reply,
	Capability extends Readiness<Identity>
>(configuration: AuthorityClientConfiguration<Identity, Request, Reply, Capability>) {
	type Context = AuthorityContext<Identity, Request, Reply, Capability>
	type Input = AuthorityInput<Request, Capability>
	type Assessment =
		| InvitationReadiness
		| {
				kind: 'failed'
		  }
	const actors = {
		assess: createAsyncLogic<
			Assessment,
			{
				identity: Identity
				capability: Capability
			}
		>({
			run: async ({ input }) => {
				try {
					return input.capability.assess(input.identity)
				} catch {
					return { kind: 'failed' }
				}
			}
		}),
		redeem: createAsyncLogic<
			Exclude<
				AuthorityClientSettlement<Reply>,
				{
					kind: 'notStarted'
				}
			>,
			Input
		>({
			run: async ({ input }) => {
				try {
					return {
						kind: 'confirmed',
						decision: await configuration.execute(input.capability, input.request)
					}
				} catch {
					return { kind: 'unknown' }
				}
			}
		})
	}
	const model = setup({
		schemas: {
			context: types<Context>(),
			events: {
				CANCEL: types<EventPayload<InvitationEvent, 'CANCEL'>>(),
				SHUTDOWN: types<EventPayload<InvitationEvent, 'SHUTDOWN'>>(),
				INVALIDATE: types<EventPayload<InvitationEvent, 'INVALIDATE'>>()
			},
			input: types<Input>(),
			output: types<AuthorityClientResult<Identity, Reply>>()
		},
		actors,
		guards: {
			closing: ({ value }: { value: StateValue }) =>
				matchesState({ redeeming: { control: 'closing' } }, value),
			invalidated: ({ value }: { value: StateValue }) =>
				matchesState({ redeeming: { control: 'invalidated' } }, value),
			cancelling: ({ value }: { value: StateValue }) =>
				matchesState({ redeeming: { control: 'cancelling' } }, value)
		}
	})

	type CompletionEntry = Extract<
		NonNullable<Parameters<typeof model.createStateConfig>[0]['entry']>,
		(...args: never[]) => unknown
	>
	type CompletionArgs = Pick<Parameters<CompletionEntry>[0], 'context' | 'actions'>
	type CompletionQueue = Parameters<CompletionEntry>[1]
	const finalizers = {
		completed: (args) => {
			return {
				context: {
					resources: { request: undefined, capability: undefined },
					operation: {
						settlement: args.context.operation.settlement,
						result: (({ context }): AuthorityClientCompletion<Reply> => {
							if (context.operation.settlement.kind !== 'confirmed')
								throw new Error('Expected authority confirmation')
							return {
								outcome: 'completed',
								settlement: context.operation.settlement
							}
						})(args)
					}
				} satisfies Partial<Context>
			}
		},
		invalid: (args) => {
			return {
				context: {
					resources: { request: undefined, capability: undefined },
					operation: {
						settlement: args.context.operation.settlement,
						result: {
							outcome: 'invalid',
							settlement: { kind: 'notStarted' }
						}
					}
				} satisfies Partial<Context>
			}
		},
		failed: (args) => {
			const { context } = args
			return {
				context: {
					resources: { request: undefined, capability: undefined },
					operation: {
						settlement: args.context.operation.settlement,
						result: {
							outcome: 'failed',
							settlement: {
								kind: context.operation.settlement.kind === 'notStarted' ? 'notStarted' : 'unknown'
							}
						}
					}
				} satisfies Partial<Context>
			}
		},
		cancelled: (args) => {
			const { context } = args
			return {
				context: {
					resources: { request: undefined, capability: undefined },
					operation: {
						settlement: args.context.operation.settlement,
						result: {
							outcome: 'cancelled',
							settlement: context.operation.settlement
						}
					}
				} satisfies Partial<Context>
			}
		},
		scopeChanged: (args) => {
			const { context } = args
			return {
				context: {
					resources: { request: undefined, capability: undefined },
					operation: {
						settlement: args.context.operation.settlement,
						result: {
							outcome: 'scopeChanged',
							settlement: context.operation.settlement
						}
					}
				} satisfies Partial<Context>
			}
		},
		closed: (args) => {
			const { context } = args
			return {
				context: {
					resources: { request: undefined, capability: undefined },
					operation: {
						settlement: args.context.operation.settlement,
						result: {
							outcome: 'closed',
							settlement: context.operation.settlement
						}
					}
				} satisfies Partial<Context>
			}
		}
	} satisfies Record<
		string,
		(args: CompletionArgs, enq: CompletionQueue) => void | { context?: Partial<Context> }
	>

	return model.createMachine({
		id: 'authority-client-operation',
		initial: 'validating',
		context: ({ input }) => {
			const request = configuration.capture(input.request)
			return {
				record: { identity: configuration.identity(request) },
				resources: { request, capability: input.capability },
				operation: { settlement: { kind: 'notStarted' }, result: undefined }
			}
		},
		output: ({ context }) => ({
			identity: context.record.identity,
			result: required(context.operation.result)
		}),
		on: {
			CANCEL: (_args) => {
				return { target: '.cancelled' }
			},
			INVALIDATE: (_args) => {
				return { target: '.scopeChanged' }
			},
			SHUTDOWN: (_args) => {
				return { target: '.closed' }
			}
		},
		states: {
			validating: {
				always: (args) => {
					const { context } = args
					if (configuration.valid(required(context.resources.request))) {
						return { target: 'assessing' }
					}

					return { target: 'invalid' }
				}
			},
			assessing: {
				invoke: {
					src: actors.assess,
					input: ({ context }) => ({
						identity: context.record.identity,
						capability: required(context.resources.capability)
					}),
					onDone: (args) => {
						const { event, context } = args
						if (event.output.kind === 'ready') {
							return { target: 'redeeming' }
						}
						if (event.output.kind === 'blocked') {
							return {
								target: 'blocked',
								context: {
									resources: { request: undefined, capability: undefined },
									operation: {
										settlement: context.operation.settlement,
										result: (({ event }): AuthorityClientCompletion<Reply> => {
											if (event.output.kind !== 'blocked')
												throw new Error('Expected blocked invitation readiness')
											return {
												outcome: 'blocked',
												reason: event.output.reason,
												settlement: { kind: 'notStarted' }
											}
										})(args)
									}
								} satisfies Partial<Context>
							}
						}

						return { target: 'failed' }
					},
					onError: (_args) => {
						return { target: 'failed' }
					}
				}
			},
			redeeming: {
				type: 'parallel',
				states: {
					control: {
						initial: 'active',
						on: {
							CANCEL: { target: '.cancelling' },
							INVALIDATE: { target: '.invalidated' },
							SHUTDOWN: { target: '.closing' }
						},
						states: {
							active: {},
							cancelling: { on: { CANCEL: {} } },
							invalidated: { on: { CANCEL: {}, INVALIDATE: {} } },
							closing: { on: { CANCEL: {}, INVALIDATE: {}, SHUTDOWN: {} } }
						}
					},
					request: {
						initial: 'pending',
						states: {
							pending: {
								invoke: {
									src: 'redeem',
									input: ({ context }) => ({
										request: required(context.resources.request),
										capability: required(context.resources.capability)
									}),
									onDone: (args) => {
										return {
											target: 'resolving',
											context: {
												operation: { ...args.context.operation, settlement: args.event.output }
											} satisfies Partial<Context>
										}
									},
									onError: ({ context }) => {
										return {
											target: 'resolving',
											context: {
												operation: { ...context.operation, settlement: { kind: 'unknown' } }
											} satisfies Partial<Context>
										}
									}
								}
							},
							resolving: {
								always: (args) => {
									if (matchesState({ redeeming: { control: 'closing' } }, args.value)) {
										return {
											target: '#authority-client-operation.closed'
										}
									}
									if (matchesState({ redeeming: { control: 'invalidated' } }, args.value)) {
										return {
											target: '#authority-client-operation.scopeChanged'
										}
									}
									if (matchesState({ redeeming: { control: 'cancelling' } }, args.value)) {
										return {
											target: '#authority-client-operation.cancelled'
										}
									}
									if (args.context.operation.settlement.kind === 'confirmed') {
										return {
											target: '#authority-client-operation.completed'
										}
									}

									return {
										target: '#authority-client-operation.failed'
									}
								}
							}
						}
					}
				}
			},
			completed: {
				type: 'final',
				entry: finalizers.completed
			},
			invalid: {
				type: 'final',
				entry: finalizers.invalid
			},
			blocked: { type: 'final' },
			failed: {
				type: 'final',
				entry: finalizers.failed
			},
			cancelled: {
				type: 'final',
				entry: finalizers.cancelled
			},
			scopeChanged: {
				type: 'final',
				entry: finalizers.scopeChanged
			},
			closed: {
				type: 'final',
				entry: finalizers.closed
			}
		}
	})
}
