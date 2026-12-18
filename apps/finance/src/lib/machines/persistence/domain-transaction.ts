import { retainDetachedTransaction } from 'delightful-local-first/transactions/detached'
import type { WorkspaceCreationTransactionCapability } from 'delightful-local-first/workspace/creation/contracts'
import { createWorkspaceCreationTransaction } from 'delightful-local-first/workspace/creation/workflow'
import { PersistedWriteRejectedError } from 'jazz-tools'
import type { Db } from 'jazz-tools'
import { setup, types, createAsyncLogic, matchesState } from 'xstate'
import type { Snapshot, ActorInstance } from 'xstate'
import { createDomainTransaction } from 'delightful-local-first/transactions/workflow'
import type {
	DomainTransactionResult,
	TransactionDomainSpawner,
	TransactionDomainInput,
	DomainTransactionLifecycle
} from 'delightful-local-first/transactions/contracts'
import type { DetachedTransaction } from 'delightful-local-first/workspace/creation/contracts'
import type {
	FormInterruption,
	FormSettlement,
	FormObservation
} from '../../contracts/form-contract.js'
export type FinanceTransactionDb = Pick<Db, 'beginTransaction'>
export type FinanceTransaction = ReturnType<FinanceTransactionDb['beginTransaction']>
type Write = ReturnType<FinanceTransaction['commit']>
export type FinanceDomainInput<Draft> = TransactionDomainInput<Draft, FinanceTransaction>
export type FinanceReceipt = { id: string }
export type FinancePersistenceCompletion = {
	outcome: 'succeeded' | 'failed' | FormInterruption
	settlement: FormSettlement
	reason?: string
}
type Domain = ActorInstance<Snapshot<FinanceReceipt>, { type: 'STAGE' | 'CANCEL' | 'SHUTDOWN' }>
/** The database argument preserves existing adapter callers; custody belongs to the realm. */
export function retainFinanceTransaction(
	_db: object,
	receipt: DetachedTransaction<unknown, unknown>
) {
	retainDetachedTransaction(receipt)
}
/** Retained native receipts share the worker/backend realm lifetime; never replay or infer rollback safety. */
export function createFinanceTransactionLifecycle<
	Resource extends { commit(): Receipt; rollback(): Promise<boolean> },
	Receipt
>(
	db: { beginTransaction(): Resource },
	persistLocal: (write: Receipt) => void | PromiseLike<void>
): DomainTransactionLifecycle<Resource, Receipt> {
	return {
		open: () => db.beginTransaction(),
		commit: (tx) => tx.commit(),
		persistLocal,
		rollback: (tx) => tx.rollback(),
		isRejected: (error) => error instanceof PersistedWriteRejectedError,
		retainDetached: (receipt) => retainFinanceTransaction(db, receipt)
	}
}
export function financeTransactionLifecycle(db: FinanceTransactionDb) {
	return createFinanceTransactionLifecycle(db, (write: Write) => write.wait({ tier: 'local' }))
}
export function financeTransactionError<Draft, Receipt>(
	result: DomainTransactionResult<Draft, Receipt>
): unknown {
	if (result.settlement.kind === 'unresolved' || result.settlement.kind === 'rejected')
		return result.settlement.error
	if (result.rollback?.kind === 'unconfirmed') return result.rollback.error
	return result.outcome === 'failed' ? result.error : undefined
}
export function financialCompletion<Draft>(
	result: DomainTransactionResult<Draft, FinanceReceipt>
): FinancePersistenceCompletion {
	const settlement: FormSettlement =
		result.settlement.kind === 'locallyPersisted'
			? 'locallyPersisted'
			: result.settlement.kind === 'authorityAccepted'
				? 'confirmed'
				: result.settlement.kind === 'rejected'
					? 'rejected'
					: result.settlement.kind === 'unresolved'
						? 'unknown'
						: result.rollback?.kind === 'confirmed'
							? 'rejected'
							: 'notStarted'
	return {
		outcome:
			result.outcome === 'succeeded'
				? 'succeeded'
				: result.outcome === 'cancelled' || result.outcome === 'closed'
					? result.outcome
					: 'failed',
		settlement,
		...('reason' in result && result.reason ? { reason: result.reason } : {})
	}
}
/** Finance owns validation, interruption identity and form mapping. DLF owns the sole transaction lifetime. */
export function createFinancePersistence<
	Draft,
	Result,
	Child extends Domain,
	Observation = never,
	Records = never
>(
	db: FinanceTransactionDb,
	options: {
		parse: (input: Draft) => Draft
		identity: (input: Draft) => { operationId: string; workspaceId: string }
		finish: (input: Draft, completion: FinancePersistenceCompletion) => Result
		isCurrentObservation?: (input: Draft, observation: FormObservation<Observation>) => boolean
	} & (
		| {
				spawnDomain: TransactionDomainSpawner<Draft, FinanceTransaction, FinanceReceipt, Child>
				transaction?: never
		  }
		| {
				spawnDomain?: never
				transaction: Pick<
					WorkspaceCreationTransactionCapability<
						Draft,
						FinanceTransaction,
						Records,
						FinanceReceipt,
						Write
					>,
					'readLocal' | 'assess' | 'stage'
				>
		  }
	)
) {
	type Context = {
		record: {
			request: Draft | undefined
			completion: FinancePersistenceCompletion
			result: Result | undefined
		}
	}
	const transaction = options.spawnDomain
		? createDomainTransaction<Draft, FinanceTransaction, Write, FinanceReceipt, Child>(
				options.spawnDomain,
				financeTransactionLifecycle(db),
				{
					interruptDomain: (child, event) => child.send(event)
				}
			)
		: createWorkspaceCreationTransaction({
				...financeTransactionLifecycle(db),
				...options.transaction
			})
	const validate = createAsyncLogic({
		run: ({ input }: { input: Draft }) => Promise.resolve(options.parse(input))
	})
	const actors = { validate, transaction }
	const model = setup({
		schemas: {
			context: types<Context>(),
			events: {
				CANCEL: types(),
				INVALIDATE: types(),
				SHUTDOWN: types(),
				OBSERVE: types<{ observation: FormObservation<Observation> }>()
			},
			input: types<Draft>(),
			output: types<Result>(),
			children: {
				validate: types<import('xstate').ActorRefFrom<typeof validate>>(),
				transaction: types<import('xstate').ActorRefFrom<typeof transaction>>()
			}
		},
		actors
	})
	function required<T>(value: T | undefined): T {
		if (value === undefined) throw new Error('Missing financial persistence input')
		return value
	}
	function finish(context: Context, outcome = context.record.completion.outcome) {
		return {
			context: {
				record: {
					request: undefined,
					completion: context.record.completion,
					result: options.finish(required(context.record.request), {
						...context.record.completion,
						outcome
					})
				}
			}
		}
	}
	return model.createMachine({
		id: 'finance-domain-persistence',
		context: ({ input }) => ({
			record: {
				request: input,
				completion: { outcome: 'failed', settlement: 'notStarted' },
				result: undefined
			}
		}),
		initial: 'running',
		output: ({ context }) => required(context.record.result),
		states: {
			running: {
				type: 'parallel',
				on: {
					OBSERVE: ({ context, event, self }, enq) => {
						const input = context.record.request
						if (
							input !== undefined &&
							options.isCurrentObservation &&
							!options.isCurrentObservation(input, event.observation)
						)
							enq.sendTo(self, { type: 'INVALIDATE' })
					}
				},
				states: {
					control: {
						initial: 'active',
						on: {
							CANCEL: { target: '.interrupted.cancelled' },
							INVALIDATE: { target: '.interrupted.scopeChanged' },
							SHUTDOWN: { target: '.interrupted.closed' }
						},
						states: {
							active: {},
							interrupted: {
								initial: 'cancelled',
								states: {
									cancelled: { on: { CANCEL: {} } },
									scopeChanged: { on: { CANCEL: {}, INVALIDATE: {} } },
									closed: { on: { CANCEL: {}, INVALIDATE: {}, SHUTDOWN: {} } }
								}
							}
						}
					},
					flow: {
						initial: 'validating',
						states: {
							validating: {
								invoke: {
									src: 'validate',
									input: ({ context }) => required(context.record.request),
									onDone: (args) =>
										matchesState({ running: { control: 'interrupted' } }, args.value)
											? { target: 'finishing' }
											: {
													target: 'operating',
													context: {
														record: { ...args.context.record, request: args.event.output }
													}
												},
									onError: { target: 'finishing' }
								}
							},
							operating: {
								invoke: {
									id: 'transaction',
									src: 'transaction',
									input: ({ context }) => {
										const request = required(context.record.request),
											identity = options.identity(request)
										return {
											attempt: { ...identity, membershipId: identity.operationId, draft: request }
										}
									},
									onDone: (args) => ({
										target: 'finishing',
										context: {
											record: {
												...args.context.record,
												completion: financialCompletion(args.event.output)
											}
										}
									}),
									onError: ({ context }) => ({
										target: 'finishing',
										context: {
											record: {
												...context.record,
												completion: { outcome: 'failed', settlement: 'unknown' }
											}
										}
									})
								},
								on: {
									CANCEL: (_, enq) => {
										enq.sendTo('transaction', { type: 'CANCEL' })
									},
									INVALIDATE: (_, enq) => {
										enq.sendTo('transaction', { type: 'CANCEL' })
									},
									SHUTDOWN: (_, enq) => {
										enq.sendTo('transaction', { type: 'SHUTDOWN' })
									}
								}
							},
							finishing: {
								type: 'choice',
								choice: (args) => {
									if (matchesState({ running: { control: { interrupted: 'closed' } } }, args.value))
										return { target: '#finance-domain-persistence.closed' }
									if (
										matchesState(
											{ running: { control: { interrupted: 'scopeChanged' } } },
											args.value
										)
									)
										return { target: '#finance-domain-persistence.scopeChanged' }
									if (
										matchesState({ running: { control: { interrupted: 'cancelled' } } }, args.value)
									)
										return { target: '#finance-domain-persistence.cancelled' }
									return { target: '#finance-domain-persistence.done' }
								}
							}
						}
					}
				}
			},
			done: { type: 'final', entry: ({ context }) => finish(context) },
			cancelled: { type: 'final', entry: ({ context }) => finish(context, 'cancelled') },
			scopeChanged: { type: 'final', entry: ({ context }) => finish(context, 'scopeChanged') },
			closed: { type: 'final', entry: ({ context }) => finish(context, 'closed') }
		}
	})
}
