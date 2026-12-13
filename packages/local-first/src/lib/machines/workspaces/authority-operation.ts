import { createAsyncLogic, matchesState, setup, types } from 'xstate'
import { createDomainTransaction } from './domain-transaction.js'
import type {
	DomainTransactionOptions,
	TransactionDomainChild,
	TransactionDomainSpawner
} from '../../contracts/domain-transaction.js'
import type {
	InvitationAuthorityAdmission,
	InvitationAuthorityTransactions
} from '../../contracts/workspace-invitation-authority.js'
import type {
	WorkspaceCreationResult,
	WorkspaceCreationSettlement,
	TransactionRollbackEvidence
} from '../../contracts/workspace-creation.js'

export type AuthorityOperationDraft<Request, Transaction, Write, Preparation = never> = {
	request: Request
	admission: Extract<InvitationAuthorityAdmission<Transaction, Write>, { outcome: 'admitted' }>
	preparation: Preparation | undefined
}
export function authoritySettlement(result: {
	settlement: WorkspaceCreationSettlement<unknown>
	rollback?: TransactionRollbackEvidence
}): 'confirmed' | 'notStarted' | 'rejected' | 'unknown' {
	if (result.settlement.kind === 'authorityAccepted') return 'confirmed'
	if (result.settlement.kind === 'rejected') return 'rejected'
	if (result.settlement.kind === 'notStarted' && result.rollback?.kind !== 'unconfirmed')
		return 'notStarted'
	return 'unknown'
}
type Refusal = 'invalidRequest' | 'unauthenticated' | 'unavailable' | 'cancelled' | 'closed'
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing authority operation resource')
	return value
}

/** One admission/preparation/transaction composition for authority operations.
 * Domain children choose read results, refusals or staged writes. The existing
 * transaction owner alone acquires, confirms, releases and retains native work. */
export function createAuthorityOperation<
	Credentials,
	Request,
	Identity extends object,
	Transaction,
	Write,
	Receipt,
	Output,
	Preparation = never,
	Child extends TransactionDomainChild<Receipt> = TransactionDomainChild<Receipt>
>(options: {
	identity: (request: Request) => Identity
	capture: (request: Request) => Request
	valid: (identity: Identity, request: Request) => boolean
	admit: (
		credentials: Credentials
	) =>
		| InvitationAuthorityAdmission<Transaction, Write>
		| PromiseLike<InvitationAuthorityAdmission<Transaction, Write>>
	preparation?: {
		required: (request: Request) => boolean
		generate: (request: Request, accountId: string) => Preparation | PromiseLike<Preparation>
	}
	spawnDomain: TransactionDomainSpawner<
		AuthorityOperationDraft<Request, Transaction, Write, Preparation>,
		Transaction,
		Receipt,
		Child,
		Identity
	>
	interruptDomain?: DomainTransactionOptions<Child>['interruptDomain']
	transaction: Pick<
		InvitationAuthorityTransactions<Transaction, Write>,
		'commit' | 'confirm' | 'rollback'
	> & {
		isRejected: (error: unknown) => boolean
	}
	complete: (
		result: WorkspaceCreationResult<
			AuthorityOperationDraft<Request, Transaction, Write, Preparation>,
			Receipt,
			Identity
		>
	) => Output
	refuse: (identity: Identity, outcome: Refusal) => Output
	unconfirmed: (identity: Identity, outcome: 'failed' | 'cancelled' | 'closed') => Output
}) {
	type Draft = AuthorityOperationDraft<Request, Transaction, Write, Preparation>
	type Admission = Draft['admission']
	type Context = {
		record: { identity: Identity; result: Output | undefined }
		resources: {
			credentials: Credentials | undefined
			request: Request | undefined
			admission: Admission | undefined
			preparation: Preparation | undefined
		}
	}
	const transaction = createDomainTransaction<
		Draft,
		Transaction,
		{ write: Write },
		Receipt,
		Child,
		Identity
	>(
		options.spawnDomain,
		{
			open: ({ draft }) => draft.admission.transactions.open(),
			retainDetached: (custody, { draft }) => draft.admission.transactions.retainDetached(custody),
			commit: options.transaction.commit,
			rollback: options.transaction.rollback,
			authority: {
				confirm: ({ write }) => options.transaction.confirm(write),
				isRejected: options.transaction.isRejected
			},
			cleanupAfterIssue: 'retain'
		},
		options.interruptDomain ? { interruptDomain: options.interruptDomain } : {}
	)
	const admit = createAsyncLogic({
		run: async ({ input }: { input: Credentials }) => options.admit(input)
	})
	const prepare = createAsyncLogic({
		run: async ({ input }: { input: { request: Request; accountId: string } }) =>
			required(options.preparation).generate(input.request, input.accountId)
	})
	const finish = (context: Context, result: Output) => ({ record: { ...context.record, result } })
	function interrupted(value: import('xstate').StateValue): 'closed' | 'cancelled' | undefined {
		if (matchesState({ active: { control: 'closing' } }, value)) return 'closed'
		if (matchesState({ active: { control: 'cancelling' } }, value)) return 'cancelled'
	}
	function refusal(context: Context, value: import('xstate').StateValue, fallback: Refusal) {
		return {
			target: '#authority-operation.done',
			context: finish(
				context,
				options.refuse(context.record.identity, interrupted(value) ?? fallback)
			)
		}
	}
	function failure(context: Context, value: import('xstate').StateValue, fallback: 'failed') {
		return {
			target: '#authority-operation.done',
			context: finish(
				context,
				options.unconfirmed(context.record.identity, interrupted(value) ?? fallback)
			)
		}
	}
	return setup({
		schemas: {
			input: types<{ credentials: Credentials; request: Request }>(),
			context: types<Context>(),
			output: types<Output>(),
			events: { CANCEL: types(), SHUTDOWN: types() }
		},
		actors: { admit, prepare, transaction },
		guards: {
			transacting: ({ value }: { value: import('xstate').StateValue }) =>
				matchesState({ active: { work: 'transacting' } }, value)
		}
	}).createMachine({
		id: 'authority-operation',
		context: ({ input }) => ({
			record: { identity: options.identity(input.request), result: undefined },
			resources: {
				credentials: input.credentials,
				request: options.capture(input.request),
				admission: undefined,
				preparation: undefined
			}
		}),
		initial: 'validating',
		output: ({ context }) => required(context.record.result),
		states: {
			validating: {
				type: 'choice',
				choice: ({ context }) => {
					if (options.valid(context.record.identity, required(context.resources.request)))
						return { target: 'active' }
					return {
						target: 'done',
						context: finish(context, options.refuse(context.record.identity, 'invalidRequest'))
					}
				}
			},
			active: {
				type: 'parallel',
				states: {
					control: {
						initial: 'waiting',
						on: {
							CANCEL: (args, enq) => {
								if (args.guards.transacting(args)) enq.sendTo('transaction', { type: 'CANCEL' })
								return { target: '.cancelling' }
							},
							SHUTDOWN: (args, enq) => {
								if (args.guards.transacting(args)) enq.sendTo('transaction', { type: 'SHUTDOWN' })
								return { target: '.closing' }
							}
						},
						states: {
							waiting: {},
							cancelling: { on: { CANCEL: {} } },
							closing: { on: { CANCEL: {}, SHUTDOWN: {} } }
						}
					},
					work: {
						initial: 'admitting',
						states: {
							admitting: {
								invoke: {
									src: 'admit',
									input: ({ context }) => required(context.resources.credentials),
									onDone: (args) => {
										const { context, event } = args
										const interruption = interrupted(args.value)
										if (interruption) return refusal(context, args.value, interruption)
										if (event.output.outcome !== 'admitted')
											return {
												target: '#authority-operation.done',
												context: finish(
													context,
													options.refuse(context.record.identity, event.output.outcome)
												)
											}
										return {
											target: 'choosingPreparation',
											context: {
												resources: {
													...context.resources,
													admission: event.output,
													credentials: undefined
												}
											}
										}
									},
									onError: ({ context, value }) => refusal(context, value, 'unavailable')
								}
							},
							choosingPreparation: {
								type: 'choice',
								choice: ({ context }) => {
									if (options.preparation?.required(required(context.resources.request)))
										return { target: 'preparing' }
									return { target: 'transacting' }
								}
							},
							preparing: {
								invoke: {
									src: 'prepare',
									input: ({ context }) => ({
										request: required(context.resources.request),
										accountId: required(context.resources.admission).accountId
									}),
									onDone: (args) => {
										const interruption = interrupted(args.value)
										if (interruption) return refusal(args.context, args.value, interruption)
										return {
											target: 'transacting',
											context: {
												resources: { ...args.context.resources, preparation: args.event.output }
											}
										}
									},
									onError: ({ context, value }) => refusal(context, value, 'unavailable')
								}
							},
							transacting: {
								invoke: {
									id: 'transaction',
									src: 'transaction',
									input: ({ context }) => ({
										attempt: {
											...context.record.identity,
											draft: {
												request: required(context.resources.request),
												admission: required(context.resources.admission),
												preparation: context.resources.preparation
											}
										}
									}),
									onDone: ({ context, event }) => ({
										target: '#authority-operation.done',
										context: finish(context, options.complete(event.output))
									}),
									onError: ({ context, value }) => failure(context, value, 'failed')
								}
							}
						}
					}
				}
			},
			done: {
				type: 'final',
				entry: () => ({
					context: {
						resources: {
							credentials: undefined,
							request: undefined,
							admission: undefined,
							preparation: undefined
						}
					}
				})
			}
		}
	})
}
