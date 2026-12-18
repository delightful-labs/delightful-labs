import { required } from '../../required.js'
import type { EventPayload } from '../../contracts/machine-events.js'
import { types, setup, matchesState } from 'xstate'

import { createTransactionOperation } from './creation-transaction.js'
import type {
	WorkspaceCreationAssessment,
	WorkspaceCreationAttempt,
	WorkspaceCreationResult
} from '../../contracts/workspace-creation.js'
import type {
	TransactionIdentity,
	DomainTransactionLifecycle,
	NativeTransactionCall,
	TransactionDomainChild,
	DomainTransactionOptions,
	TransactionDomainSpawner
} from '../../contracts/domain-transaction.js'
import type {
	TransactionPreparedPort,
	TransactionAssessment
} from '../../contracts/domain-transaction.js'

/** One typed report protocol for all domain preparation outcomes. */
export function reportTransactionPreparation<Receipt>(
	owner: TransactionPreparedPort<Receipt>,
	assessment: TransactionAssessment<Receipt>
) {
	owner.send({ type: 'PREPARED', assessment })
}

export function transactionStageInput<Resource, Plan>(
	input: { resource: Resource; call: NativeTransactionCall },
	plan: Plan | undefined
) {
	return { resource: input.resource, call: input.call, plan: required(plan) }
}

type Reply<T> = { resolve: (value: T) => void; reject: (error: unknown) => void }
type ReadRequest<Resource, Receipt> = {
	type: 'READ'
	resource: Resource
	call: NativeTransactionCall
	reply: Reply<WorkspaceCreationAssessment<Receipt>>
}
type StageRequest<Receipt> = { type: 'STAGE'; reply: Reply<Receipt> }
type Prepared<Receipt> = { type: 'PREPARED'; assessment: WorkspaceCreationAssessment<Receipt> }
type Event<Resource, Receipt> =
	| ReadRequest<Resource, Receipt>
	| StageRequest<Receipt>
	| Prepared<Receipt>
	| { type: 'CANCEL' | 'SHUTDOWN' }
type TransactionPort<Resource, Receipt> = {
	send: (event: ReadRequest<Resource, Receipt> | StageRequest<Receipt>) => void
}
function requestRead<Resource, Receipt>(
	owner: TransactionPort<Resource, Receipt>,
	resource: Resource,
	call: NativeTransactionCall
) {
	return new Promise<WorkspaceCreationAssessment<Receipt>>((resolve, reject) =>
		owner.send({
			type: 'READ',
			resource,
			call,
			reply: { resolve, reject }
		} satisfies ReadRequest<Resource, Receipt>)
	)
}
function requestStage<Receipt>(owner: { send: (event: StageRequest<Receipt>) => void }) {
	return new Promise<Receipt>((resolve, reject) =>
		owner.send({ type: 'STAGE', reply: { resolve, reject } } satisfies StageRequest<Receipt>)
	)
}

/** DLF alone acquires, commits, drains and rolls back the transaction. The invoked
 * domain chart owns facts, guards and mutations; messages cross the callback API
 * without storing domain state on an imperative transaction handle. */
function createDomainTransactionController<
	Draft,
	Resource,
	Write,
	Receipt,
	Child extends TransactionDomainChild<Receipt>,
	Identity extends object = TransactionIdentity
>(
	spawnDomain: TransactionDomainSpawner<Draft, Resource, Receipt, Child, Identity>,
	lifecycle: DomainTransactionLifecycle<Resource, Write, Draft, Identity>,
	options: DomainTransactionOptions<Child>
) {
	type Attempt = WorkspaceCreationAttempt<Draft, Identity>
	type Context = {
		domain: TransactionDomainChild<Receipt> | undefined
		record: {
			interrupt: ((event: { type: 'CANCEL' | 'SHUTDOWN' }) => void) | undefined
			attempt: Attempt
			resource: Resource | undefined
			call: NativeTransactionCall | undefined
			readReply: Reply<WorkspaceCreationAssessment<Receipt>> | undefined
			stageReply: Reply<Receipt> | undefined
			result: WorkspaceCreationResult<Draft, Receipt, Identity> | undefined
		}
	}
	const transaction = createTransactionOperation<
		{ request: Draft; domain: TransactionPort<Resource, Receipt> },
		Resource,
		WorkspaceCreationAssessment<Receipt>,
		Receipt,
		Write,
		Identity
	>({
		...lifecycle,
		open: (attempt) => lifecycle.open({ ...attempt, draft: attempt.draft.request }),
		retainDetached: (custody, attempt) =>
			lifecycle.retainDetached(custody, { ...attempt, draft: attempt.draft.request }),
		readLocal: (resource, attempt, call) => requestRead(attempt.draft.domain, resource, call),
		assess: (assessment) => assessment,
		stage: (_resource, attempt) => requestStage(attempt.draft.domain)
	})
	const actors = { transaction }
	return setup({
		schemas: {
			context: types<Context>(),
			events: {
				STAGE: types<EventPayload<Event<Resource, Receipt>, 'STAGE'>>(),
				PREPARED: types<EventPayload<Event<Resource, Receipt>, 'PREPARED'>>(),
				SHUTDOWN: types<EventPayload<Event<Resource, Receipt>, 'SHUTDOWN'>>(),
				CANCEL: types<EventPayload<Event<Resource, Receipt>, 'CANCEL'>>(),
				READ: types<EventPayload<Event<Resource, Receipt>, 'READ'>>(),
				DOMAIN_DONE: types<{ receipt: Receipt }>()
			},
			input: types<{ attempt: Attempt }>(),
			output: types<WorkspaceCreationResult<Draft, Receipt, Identity>>(),
			tags: types<string>(),
			children: {
				transaction: types<import('xstate').ActorRefFrom<typeof transaction>>()
			}
		},
		actors,
		guards: {
			reading: ({ value }: { value: import('xstate').StateValue }) =>
				matchesState({ running: { domain: { processing: 'reading' } } }, value)
		},
		actions: {
			acceptRead: (args: { context: Context }, params: ReadRequest<Resource, Receipt>) => ({
				context: {
					record: {
						...args.context.record,
						resource: params.resource,
						call: params.call,
						readReply: params.reply
					}
				}
			}),
			acceptStage: (args: { context: Context }, params: StageRequest<Receipt>) => ({
				context: {
					record: {
						...args.context.record,
						stageReply: params.reply
					}
				}
			}),
			reportPrepared: ({ context }: { context: Context }, event: Prepared<Receipt>) =>
				required(context.record.readReply).resolve(event.assessment),
			reportStaged: ({ context }: { context: Context }, event: { receipt: Receipt }) =>
				required(context.record.stageReply).resolve(event.receipt),
			rejectRead: ({ context }: { context: Context }, event: { error: unknown }) =>
				required(context.record.readReply).reject(event.error),
			rejectStage: ({ context }: { context: Context }, event: { error: unknown }) =>
				required(context.record.stageReply).reject(event.error),
			finish: (
				args: { context: Context },
				params: {
					result: WorkspaceCreationResult<
						{ request: Draft; domain: TransactionPort<Resource, Receipt> },
						Receipt,
						Identity
					>
				}
			) => ({
				context: {
					record: {
						...args.context.record,
						result: { ...params.result, attempt: args.context.record.attempt }
					}
				}
			})
		}
	}).createMachine({
		id: 'domain-transaction',
		context: ({ input }) => ({
			domain: undefined,
			record: {
				interrupt: undefined,
				attempt: input.attempt,
				resource: undefined,
				call: undefined,
				readReply: undefined,
				stageReply: undefined,
				result: undefined
			}
		}),
		initial: 'running',
		output: ({ context }) => required(context.record.result),
		states: {
			running: {
				type: 'parallel',
				on: {
					CANCEL: (args, enq) => {
						enq.sendTo('transaction', { type: 'CANCEL' })
						const interrupt = args.context.record.interrupt
						if (interrupt) enq(() => interrupt({ type: 'CANCEL' }))
					},
					SHUTDOWN: (args, enq) => {
						enq.sendTo('transaction', { type: 'SHUTDOWN' })
						const interrupt = args.context.record.interrupt
						if (interrupt) enq(() => interrupt({ type: 'SHUTDOWN' }))
					}
				},
				states: {
					transaction: {
						invoke: {
							id: 'transaction',
							src: 'transaction',
							input: ({ context, self }) => ({
								attempt: {
									...context.record.attempt,
									draft: { request: context.record.attempt.draft, domain: self }
								}
							}),
							onDone: (args) => {
								return {
									target: '#domain-transaction.completed',
									context: args.actions.finish(args, { result: args.event.output }).context
								}
							},
							onError: ({ context, event }) => ({
								target: '#domain-transaction.completed',
								context: {
									record: {
										...context.record,
										result: {
											outcome: 'failed',
											error: event.error,
											settlement: { kind: 'unresolved', error: event.error },
											attempt: context.record.attempt
										}
									}
								}
							})
						}
					},
					domain: {
						initial: 'waiting',
						states: {
							waiting: {
								on: {
									READ: (args) => {
										const { event } = args
										return {
											target: 'processing',
											context: args.actions.acceptRead(args, event).context
										}
									}
								}
							},
							processing: {
								entry: (args, enq) => {
									const domain = spawnDomain(enq.spawn, {
										resource: required(args.context.record.resource),
										call: required(args.context.record.call),
										attempt: args.context.record.attempt,
										owner: args.self
									})
									enq.subscribeTo(domain, {
										done: (receipt) => ({ type: 'DOMAIN_DONE', receipt: required(receipt) })
									})
									const interrupt = options.interruptDomain
									return {
										context: {
											domain,
											record: {
												...args.context.record,
												interrupt: interrupt
													? (event: { type: 'CANCEL' | 'SHUTDOWN' }) => interrupt(domain, event)
													: undefined
											}
										}
									}
								},
								exit: ({ context }, enq) => {
									enq.stop(context.domain)
									return {
										context: {
											domain: undefined,
											record: { ...context.record, interrupt: undefined }
										}
									}
								},
								onError: (args, enq) => {
									const domain = args.context.domain,
										event = args.event
									if (
										!domain ||
										!('actorId' in event) ||
										!('sessionId' in event) ||
										event.actorId !== domain.id ||
										event.sessionId !== domain.sessionId
									)
										return
									if (args.guards.reading(args)) enq(args.actions.rejectRead, args, args.event)
									else enq(args.actions.rejectStage, args, args.event)
									return { target: 'failed' }
								},
								on: {
									DOMAIN_DONE: (args, enq) => {
										enq(args.actions.reportStaged, args, args.event)
										return { target: 'staged' }
									}
								},
								initial: 'reading',
								states: {
									reading: {
										on: {
											PREPARED: (args, enq) => {
												const { event } = args
												enq(args.actions.reportPrepared, args, event)
												return { target: 'awaitingStage' }
											}
										}
									},
									awaitingStage: {
										on: {
											STAGE: (args, enq) => {
												const { event } = args
												enq.sendTo(args.context.domain, { type: 'STAGE' })
												return {
													target: 'staging',
													context: args.actions.acceptStage(args, event).context
												}
											}
										}
									},
									staging: {}
								}
							},
							staged: {},
							failed: {}
						}
					}
				}
			},
			completed: { type: 'final' }
		}
	})
}

/** Expose only lifecycle commands to application actors. Read/stage protocol
 * events remain private to the invoked controller and its domain child. */
export function createDomainTransaction<
	Draft,
	Resource,
	Write,
	Receipt,
	Child extends TransactionDomainChild<Receipt> = TransactionDomainChild<Receipt>,
	Identity extends object = TransactionIdentity
>(
	spawnDomain: TransactionDomainSpawner<Draft, Resource, Receipt, Child, Identity>,
	lifecycle: DomainTransactionLifecycle<Resource, Write, Draft, Identity>,
	options: DomainTransactionOptions<Child> = {}
) {
	type Input = { attempt: WorkspaceCreationAttempt<Draft, Identity> }
	type Result = WorkspaceCreationResult<Draft, Receipt, Identity>
	type Context = { record: Input & { result: Result | undefined } }
	const actors = {
		workflow: createDomainTransactionController<Draft, Resource, Write, Receipt, Child, Identity>(
			spawnDomain,
			lifecycle,
			options
		)
	}
	return setup({
		schemas: {
			context: types<Context>(),
			events: {
				SHUTDOWN: types<EventPayload<{ type: 'CANCEL' | 'SHUTDOWN' }, 'SHUTDOWN'>>(),
				CANCEL: types<EventPayload<{ type: 'CANCEL' | 'SHUTDOWN' }, 'CANCEL'>>()
			},
			input: types<Input>(),
			output: types<Result>(),
			tags: types<string>(),
			children: { workflow: types<import('xstate').ActorRefFrom<typeof actors.workflow>>() }
		},
		actors,
		actions: {
			finish: (args: { context: Context }, params: { result: Result }) => ({
				context: {
					record: {
						...args.context.record,
						result: params.result
					}
				}
			})
		}
	}).createMachine({
		context: ({ input }) => ({ record: { ...input, result: undefined } }),
		initial: 'running',
		output: ({ context }) => required(context.record.result),
		states: {
			running: {
				invoke: {
					id: 'workflow',
					src: 'workflow',
					input: ({ context }: { context: Context }) => ({ attempt: context.record.attempt }),
					onDone: (args) => {
						return {
							target: 'done',
							context: args.actions.finish(args, { result: args.event.output }).context
						}
					}
				},
				on: {
					CANCEL: (args, enq) => {
						enq.sendTo('workflow', { type: 'CANCEL' })
					},
					SHUTDOWN: (args, enq) => {
						enq.sendTo('workflow', { type: 'SHUTDOWN' })
					}
				}
			},
			done: { type: 'final' }
		}
	})
}

export { createTransaction } from './creation-transaction.js'
