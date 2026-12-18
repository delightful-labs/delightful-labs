import { matchesState, type StateValue, types, createAsyncLogic, setup } from 'xstate'

import type { EventPayload } from '../../contracts/machine-events.js'
import {
	createTransactionCustody,
	clearTransactionCustody,
	transactionCall,
	transactionCustodian,
	type TransactionCustody
} from './transaction-custody.js'
import type {
	TransactionRollbackEvidence,
	WorkspaceTransactionAttempt,
	WorkspaceTransactionIdentity,
	TrackedWorkspaceTransactionCapability,
	WorkspaceTransactionEvent,
	WorkspaceTransactionOutcome,
	WorkspaceTransactionResult,
	WorkspaceTransactionCapability
} from '../../contracts/workspace-transaction.js'
function required<Value>(value: Value | undefined): Value {
	if (value === undefined) throw new Error('Missing workspace transaction resource')
	return value
}
/** One atomic transaction. Callers journal intent before invocation and reconcile unknown outcomes. */
export function createWorkspaceTransactionOperation<
	Draft,
	Transaction,
	Records,
	Workspace,
	Write,
	Durability extends string,
	Identity extends object = WorkspaceTransactionIdentity
>(
	capability: TrackedWorkspaceTransactionCapability<
		Draft,
		Transaction,
		Records,
		Workspace,
		Write,
		Durability,
		Identity
	>
) {
	type Attempt = WorkspaceTransactionAttempt<Draft, Identity>
	type Outcome = WorkspaceTransactionOutcome<Workspace, Durability>
	type Custody = TransactionCustody<Transaction, Write>
	type Context = {
		custody: Custody
		record: { attempt: Attempt }
		result: Outcome | undefined
		rollback: TransactionRollbackEvidence | undefined
		resources: {
			transaction: Transaction | undefined
			workspace: Workspace | undefined
			write: Write | undefined
			records: Records | undefined
		}
	}
	const actors = {
		custodian: transactionCustodian<Transaction, Write>(),
		prepare: createAsyncLogic({
			run: async ({ input }: { input: Attempt }) => {
				await capability.prepare?.(input)
			}
		}),
		open: createAsyncLogic({
			run: ({
				input
			}: {
				input: {
					custody: Custody
					attempt: Attempt
				}
			}) => {
				const call = transactionCall(input.custody, () => capability.open(input.attempt))
				input.custody.recordAcquisition(call)
				return call
			}
		}),
		read: createAsyncLogic({
			run: async ({
				input
			}: {
				input: {
					transaction: Transaction
					attempt: Attempt
					custody: Custody
				}
			}) =>
				capability.read(input.transaction, input.attempt, (operation) =>
					transactionCall(input.custody, operation)
				)
		}),
		assess: createAsyncLogic({
			run: async ({
				input
			}: {
				input: {
					records: Records
					attempt: Attempt
				}
			}) => capability.assess(input.records, input.attempt)
		}),
		stage: createAsyncLogic({
			run: async ({
				input
			}: {
				input: {
					transaction: Transaction
					attempt: Attempt
					custody: Custody
					records: Records
				}
			}) =>
				capability.stage(input.transaction, input.attempt, input.records, (operation) =>
					transactionCall(input.custody, operation)
				)
		}),
		commit: createAsyncLogic({
			run: ({
				input
			}: {
				input: {
					transaction: Transaction
					custody: Custody
				}
			}) => {
				const call = transactionCall(input.custody, () => capability.commit(input.transaction))
				input.custody.recordCommit(call)
				return call
			}
		}),
		persist: createAsyncLogic({
			run: async ({
				input
			}: {
				input: {
					write: Write
					custody: Custody
				}
			}) => transactionCall(input.custody, () => required(capability.persist)(input.write))
		}),
		confirmAuthority: createAsyncLogic({
			run: ({ input }: { input: { write: Write; custody: Custody } }) =>
				transactionCall(input.custody, () => required(capability.authority).confirm(input.write))
		}),
		rollback: createAsyncLogic({
			run: async ({
				input
			}: {
				input: {
					transaction: Transaction
					custody: Custody
				}
			}) => transactionCall(input.custody, () => capability.rollback(input.transaction))
		})
	}
	type FullContext = Context
	const model = setup({
		schemas: {
			context: types<FullContext>(),
			events: {
				CANCEL: types<EventPayload<WorkspaceTransactionEvent, 'CANCEL'>>(),
				SHUTDOWN: types<EventPayload<WorkspaceTransactionEvent, 'SHUTDOWN'>>()
			},
			input: types<{
				attempt: Attempt
			}>(),
			output: types<WorkspaceTransactionResult<Draft, Workspace, Durability, Identity>>()
		},
		actors,
		guards: {
			cancelling: ({ value }: { value: StateValue }) =>
				matchesState({ running: { control: 'cancelling' } }, value),
			closing: ({ value }: { value: StateValue }) =>
				matchesState({ running: { control: 'closing' } }, value)
		}
	})
	const fail = (error: unknown, unresolved = false): Outcome => ({
		outcome: 'failed',
		error,
		settlement: unresolved ? { kind: 'unresolved', error } : { kind: 'notStarted' }
	})
	const failedWrite = (error: unknown): Outcome =>
		capability.isRejected?.(error)
			? { outcome: 'failed', error, settlement: { kind: 'rejected', error } }
			: fail(error, true)
	const failedRollback = (result: Outcome | undefined, error: unknown): Outcome => {
		if (result?.settlement.kind === 'rejected' || result?.settlement.kind === 'unresolved')
			return result
		return {
			...fail(error, true),
			...(result?.outcome === 'blocked' ? { reason: result.reason } : {})
		}
	}
	const transactionInput = ({ context }: { context: FullContext }) => ({
		custody: context.custody,
		transaction: required(context.resources.transaction),
		attempt: context.record.attempt
	})
	type CompletionEntry = Extract<
		NonNullable<Parameters<typeof model.createStateConfig>[0]['entry']>,
		(...args: never[]) => unknown
	>
	type CompletionArgs = Pick<Parameters<CompletionEntry>[0], 'context' | 'actions'>
	type CompletionQueue = Parameters<CompletionEntry>[1]
	const finalizers = {
		cancelled: (args) => {
			return {
				context: {
					result: {
						outcome: 'cancelled',
						settlement: args.context.result?.settlement ?? { kind: 'notStarted' },
						...(args.context.result?.outcome === 'observed'
							? { observation: args.context.result.receipt }
							: {})
					}
				} satisfies Partial<FullContext>
			}
		},
		closed: (args) => {
			return {
				context: {
					result: {
						outcome: 'closed',
						settlement: args.context.result?.settlement ?? { kind: 'notStarted' },
						...(args.context.result?.outcome === 'observed'
							? { observation: args.context.result.receipt }
							: {})
					}
				} satisfies Partial<FullContext>
			}
		}
	} satisfies Record<
		string,
		(
			args: CompletionArgs,
			enq: CompletionQueue
		) => void | {
			context?: Partial<FullContext>
		}
	>

	return model.createMachine({
		id: 'workspace-transaction',
		context: ({ input }) => ({
			custody: createTransactionCustody((receipt) =>
				capability.retainDetached(receipt, input.attempt)
			),
			record: { attempt: input.attempt },
			result: undefined,
			rollback: undefined,
			resources: {
				transaction: undefined,
				records: undefined,
				workspace: undefined,
				write: undefined
			}
		}),
		initial: 'running',
		output: ({ context }) => ({
			...required(context.result),
			attempt: context.record.attempt,
			...(context.rollback ? { rollback: context.rollback } : {})
		}),
		states: {
			running: {
				type: 'parallel',
				invoke: {
					src: actors.custodian,
					input: ({ context, self }) => ({ custody: context.custody, owner: self }),
					onError: (args, enq) => {
						enq(() => {
							throw new Error('Transaction custody failed')
						})
					}
				},
				states: {
					control: {
						initial: 'active',
						states: {
							active: { on: { CANCEL: { target: 'cancelling' }, SHUTDOWN: { target: 'closing' } } },
							cancelling: { on: { CANCEL: {}, SHUTDOWN: { target: 'closing' } } },
							closing: { on: { CANCEL: {}, SHUTDOWN: {} } }
						}
					},
					work: {
						initial: 'preparation',
						states: {
							preparation: {
								type: 'choice',
								choice: () => ({ target: capability.prepare ? 'preparing' : 'opening' })
							},
							preparing: {
								invoke: {
									src: actors.prepare,
									input: ({ context }) => context.record.attempt,
									...(capability.readTimeoutMs === undefined
										? {}
										: {
												timeout: capability.readTimeoutMs,
												onTimeout: () => ({
													target: 'finishing',
													context: {
														result: fail(new Error('Workspace authority loading timed out'))
													} satisfies Partial<FullContext>
												})
											}),
									onDone: (args) => ({
										target:
											args.guards.closing(args) || args.guards.cancelling(args)
												? 'finishing'
												: 'opening'
									}),
									onError: ({ event }) => ({
										target: 'finishing',
										context: { result: fail(event.error) } satisfies Partial<FullContext>
									})
								}
							},
							opening: {
								invoke: {
									src: actors.open,
									input: ({ context }) => ({
										custody: context.custody,
										attempt: context.record.attempt
									}),
									onDone: (args) => {
										return {
											target: 'checkingAfterOpen',
											context: {
												resources: {
													...args.context.resources,
													transaction: args.event.output
												}
											} satisfies Partial<FullContext>
										}
									},
									onError: (args) => {
										return {
											target: 'finishing',
											context: { result: fail(args.event.error) } satisfies Partial<FullContext>
										}
									}
								}
							},
							checkingAfterOpen: {
								type: 'choice',
								choice: (args) => {
									if (args.guards.closing(args)) {
										return { target: 'rollingBack' }
									}
									if (args.guards.cancelling(args)) {
										return { target: 'rollingBack' }
									}
									return { target: 'readingLocal' }
								}
							},
							readingLocal: {
								invoke: {
									src: actors.read,
									...(capability.readTimeoutMs === undefined
										? {}
										: {
												timeout: capability.readTimeoutMs,
												onTimeout: () => ({
													target: 'rollingBack',
													context: {
														result: fail(new Error('Workspace transaction read timed out'))
													} satisfies Partial<FullContext>
												})
											}),
									input: transactionInput,
									onDone: (args) => {
										return {
											target: 'checkingAfterRead',
											context: {
												resources: {
													...args.context.resources,
													records: args.event.output
												}
											} satisfies Partial<FullContext>
										}
									},
									onError: (args) => {
										return {
											target: 'rollingBack',
											context: { result: fail(args.event.error) } satisfies Partial<FullContext>
										}
									}
								}
							},
							checkingAfterRead: {
								type: 'choice',
								choice: (args) => {
									if (args.guards.closing(args)) {
										return { target: 'rollingBack' }
									}
									if (args.guards.cancelling(args)) {
										return { target: 'rollingBack' }
									}
									return { target: 'assessing' }
								}
							},
							assessing: {
								invoke: {
									src: actors.assess,
									input: ({ context }) => ({
										records: required(context.resources.records),
										attempt: context.record.attempt
									}),
									onDone: (args) => {
										const { event } = args
										if (args.guards.closing(args)) {
											return { target: 'rollingBack' }
										}
										if (args.guards.cancelling(args)) {
											return { target: 'rollingBack' }
										}
										if (event.output.outcome === 'eligible') {
											return { target: 'staging' }
										}
										if (event.output.outcome === 'observed')
											return {
												target: 'rollingBack',
												context: {
													result: {
														outcome: 'observed',
														receipt: event.output.receipt,
														settlement: { kind: 'notStarted' }
													}
												}
											}
										return {
											target: 'rollingBack',
											context: {
												result: {
													outcome: 'blocked',
													reason: event.output.reason,
													settlement: { kind: 'notStarted' }
												}
											}
										}
									},
									onError: (args) => {
										return {
											target: 'rollingBack',
											context: { result: fail(args.event.error) } satisfies Partial<FullContext>
										}
									}
								}
							},
							staging: {
								invoke: {
									src: actors.stage,
									input: ({ context }) => ({
										...transactionInput({ context }),
										records: required(context.resources.records)
									}),
									onDone: (args) => {
										return {
											target: 'checkingBeforeCommit',
											context: {
												resources: {
													...args.context.resources,
													workspace: args.event.output
												}
											} satisfies Partial<FullContext>
										}
									},
									onError: (args) => {
										return {
											target: 'rollingBack',
											context: { result: fail(args.event.error) } satisfies Partial<FullContext>
										}
									}
								}
							},
							checkingBeforeCommit: {
								type: 'choice',
								choice: (args) => {
									if (args.guards.closing(args)) {
										return { target: 'rollingBack' }
									}
									if (args.guards.cancelling(args)) {
										return { target: 'rollingBack' }
									}
									return { target: 'committing' }
								}
							},
							committing: {
								invoke: {
									src: actors.commit,
									input: ({ context }) => ({
										transaction: required(context.resources.transaction),
										custody: context.custody
									}),
									onDone: (args) => {
										return {
											target: capability.authority ? 'confirmingAuthority' : 'persistingLocal',
											context: {
												resources: {
													...args.context.resources,
													write: args.event.output
												}
											} satisfies Partial<FullContext>
										}
									},
									onError: (args) => {
										return {
											target:
												capability.cleanupAfterIssue === 'retain' ? 'finishing' : 'rollingBack',
											context: {
												result: failedWrite(args.event.error)
											} satisfies Partial<FullContext>
										}
									}
								}
							},
							persistingLocal: {
								invoke: {
									src: actors.persist,
									input: ({ context }) => ({
										write: required(context.resources.write),
										custody: context.custody
									}),
									onDone: (args, enq) => {
										const { context } = args
										enq(({ context }) => clearTransactionCustody(context.custody), args)
										return {
											target: 'finishing',
											context: {
												result: {
													outcome: 'succeeded',
													settlement: {
														kind: capability.durability,
														workspace: required(context.resources.workspace)
													}
												}
											} satisfies Partial<FullContext>
										}
									},
									onError: (args) => {
										return {
											target:
												capability.cleanupAfterIssue === 'retain' ? 'finishing' : 'rollingBack',
											context: {
												result: failedWrite(args.event.error)
											} satisfies Partial<FullContext>
										}
									}
								}
							},
							confirmingAuthority: {
								invoke: {
									src: actors.confirmAuthority,
									input: ({ context }) => ({
										write: required(context.resources.write),
										custody: context.custody
									}),
									onDone: ({ context }, enq) => {
										enq(() => clearTransactionCustody(context.custody))
										return {
											target: 'finishing',
											context: {
												result: {
													outcome: 'succeeded',
													settlement: {
														kind: capability.durability,
														workspace: required(context.resources.workspace)
													}
												}
											}
										}
									},
									onError: ({ context, event }, enq) => {
										if (required(capability.authority).isRejected(event.error)) {
											enq(() => clearTransactionCustody(context.custody))
											return {
												target: 'finishing',
												context: {
													result: {
														outcome: 'failed',
														error: event.error,
														settlement: { kind: 'rejected', error: event.error }
													}
												}
											}
										}
										return {
											target:
												capability.cleanupAfterIssue === 'retain' ? 'finishing' : 'rollingBack',
											context: { result: fail(event.error, true) }
										}
									}
								}
							},
							rollingBack: {
								invoke: {
									src: actors.rollback,
									input: ({ context }) => ({
										transaction: required(context.resources.transaction),
										custody: context.custody
									}),
									onDone: ({ context, event }, enq) => {
										if (event.output) {
											if (context.result?.settlement.kind !== 'unresolved')
												enq(() => clearTransactionCustody(context.custody))
											return { target: 'finishing', context: { rollback: { kind: 'confirmed' } } }
										}
										const error = new Error('Workspace rollback not confirmed')
										return {
											target: 'finishing',
											context: {
												rollback: { kind: 'unconfirmed', error },
												result: failedRollback(context.result, error)
											}
										}
									},
									onError: ({ context, event }) => ({
										target: 'finishing',
										context: {
											rollback: { kind: 'unconfirmed', error: event.error },
											result: failedRollback(context.result, event.error)
										}
									})
								}
							},
							finishing: {
								type: 'choice',
								choice: (args) => {
									if (matchesState({ running: { control: 'closing' } }, args.value)) {
										return {
											target: '#workspace-transaction.closed'
										}
									}
									if (matchesState({ running: { control: 'cancelling' } }, args.value)) {
										return {
											target: '#workspace-transaction.cancelled'
										}
									}
									return { target: '#workspace-transaction.completed' }
								}
							}
						}
					}
				}
			},
			completed: {
				type: 'choice',
				choice: (args) => {
					const { context } = args
					if (context.result?.outcome === 'observed') return { target: 'observed' }
					if (context.result?.outcome === 'succeeded') {
						return { target: 'succeeded' }
					}
					if (context.result?.outcome === 'blocked') {
						return { target: 'blocked' }
					}
					return { target: 'failed' }
				}
			},
			observed: { type: 'final' },
			succeeded: { type: 'final' },
			blocked: { type: 'final' },
			failed: { type: 'final' },
			cancelled: {
				type: 'final',
				entry: finalizers.cancelled
			},
			closed: {
				type: 'final',
				entry: finalizers.closed
			}
		}
	})
}

/** Native callback callers use the same owner; domain charts can track each leaf directly. */
export function createWorkspaceTransaction<
	Draft,
	Transaction,
	Records,
	Workspace,
	Write,
	Durability extends string,
	Identity extends object = WorkspaceTransactionIdentity
>(
	capability: WorkspaceTransactionCapability<
		Draft,
		Transaction,
		Records,
		Workspace,
		Write,
		Durability,
		Identity
	>
) {
	return createWorkspaceTransactionOperation<
		Draft,
		Transaction,
		Records,
		Workspace,
		Write,
		Durability,
		Identity
	>({
		...capability,
		read: (transaction, attempt, call) => call(() => capability.read(transaction, attempt)),
		stage: (transaction, attempt, records, call) =>
			call(() => capability.stage(transaction, attempt, records))
	})
}
