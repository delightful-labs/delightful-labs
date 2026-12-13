import type { NativeTransactionCall } from '../../contracts/transaction-custody.js'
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
	WorkspaceCreationAttempt,
	WorkspaceCreationIdentity,
	WorkspaceCreationEvent,
	WorkspaceCreationOutcome,
	WorkspaceCreationResult,
	WorkspaceCreationTransactionCapability
} from '../../contracts/workspace-creation.js'
function required<Value>(value: Value | undefined): Value {
	if (value === undefined) throw new Error('Missing workspace creation resource')
	return value
}
type TrackedCapability<Draft, Transaction, Records, Receipt, Write, Identity extends object> = Omit<
	WorkspaceCreationTransactionCapability<Draft, Transaction, Records, Receipt, Write, Identity>,
	'readLocal' | 'stage' | 'authority' | 'persistLocal'
> & {
	readLocal: (
		transaction: Transaction,
		attempt: WorkspaceCreationAttempt<Draft, Identity>,
		call: NativeTransactionCall
	) => Records | PromiseLike<Records>
	stage: (
		transaction: Transaction,
		attempt: WorkspaceCreationAttempt<Draft, Identity>,
		records: Records,
		call: NativeTransactionCall
	) => Receipt | PromiseLike<Receipt>
} & (
		| { persistLocal: (write: Write) => void | PromiseLike<void>; authority?: never }
		| {
				persistLocal?: never
				authority: {
					confirm: (write: Write) => void | PromiseLike<void>
					isRejected: (error: unknown) => boolean
				}
		  }
	)

/** One atomic transaction. Callers journal intent before invocation and reconcile unknown outcomes. */
export function createTransactionOperation<
	Draft,
	Transaction,
	Records,
	Workspace,
	Write,
	Identity extends object = WorkspaceCreationIdentity
>(capability: TrackedCapability<Draft, Transaction, Records, Workspace, Write, Identity>) {
	type Attempt = WorkspaceCreationAttempt<Draft, Identity>
	type Outcome = WorkspaceCreationOutcome<Workspace>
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
				capability.readLocal(input.transaction, input.attempt, (operation) =>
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
			}) => transactionCall(input.custody, () => required(capability.persistLocal)(input.write))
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
				CANCEL: types<EventPayload<WorkspaceCreationEvent, 'CANCEL'>>(),
				SHUTDOWN: types<EventPayload<WorkspaceCreationEvent, 'SHUTDOWN'>>()
			},
			input: types<{
				attempt: Attempt
			}>(),
			output: types<WorkspaceCreationResult<Draft, Workspace, Identity>>()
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
		id: 'workspace-creation-transaction',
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
						initial: 'opening',
						states: {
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
														kind: 'locallyPersisted',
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
														kind: 'authorityAccepted',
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
											target: '#workspace-creation-transaction.closed'
										}
									}
									if (matchesState({ running: { control: 'cancelling' } }, args.value)) {
										return {
											target: '#workspace-creation-transaction.cancelled'
										}
									}
									return { target: '#workspace-creation-transaction.completed' }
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

/** Preserve the established native callback API through the same transaction
 * owner. Domain charts use its tracked I/O protocol directly. */
export function createWorkspaceCreationTransaction<Draft, Transaction, Records, Receipt, Write>(
	capability: WorkspaceCreationTransactionCapability<Draft, Transaction, Records, Receipt, Write>
) {
	return createTransactionOperation<Draft, Transaction, Records, Receipt, Write>({
		...capability,
		readLocal: (resource, attempt, call) => call(() => capability.readLocal(resource, attempt)),
		stage: (resource, attempt, records, call) =>
			call(() => capability.stage(resource, attempt, records))
	})
}
