import { canWriteAccount } from '#lib/domain/organization-permissions.js'
import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
import { TRANSACTION_SOURCE } from '#lib/domain/transaction-source.js'
import {
	app,
	type Account,
	type AccountMembership,
	type Category,
	type OrganizationMember
} from '#lib/queries.js'
import {
	amountMinorValue,
	dateOnlyText,
	defaultTransactionCategory
} from '#lib/validation/transactions.js'
import type { Db as JazzDb } from 'jazz-tools'
import { z } from 'zod'
import { issuedWriteSettlement } from '../persistence/issued-write-settlement.js'
import { createDomainTransaction } from 'delightful-local-first/transactions/workflow'
import type {
	DomainTransactionResult,
	TransactionDomainInput
} from 'delightful-local-first/transactions/contracts'
import {
	createFinanceTransactionLifecycle,
	financeTransactionError
} from '../persistence/domain-transaction.js'
import { relatedRead, snapshotValue } from '../persistence/related-snapshot.js'
import { setup, types, createAsyncLogic, matchesState } from 'xstate'
import type { ActorFromLogic, ActorRefFrom } from 'xstate'

type JazzTransaction = ReturnType<JazzDb['beginTransaction']>
type LocalWrite = { txId: Promise<string>; wait(options: { tier: 'local' }): Promise<void> }
type Transaction = Pick<JazzTransaction, 'one' | 'all' | 'insert' | 'rollback'> & {
	commit(): LocalWrite
}
type Db = { beginTransaction(): Transaction }
type Grant = Pick<AccountMembership, 'accountId' | 'access'>
export type InternalTransferCreateInput = {
	db: Db
	identityId: string
	organizationId: string
	expenseAccountId: string
	incomeAccountId: string
	expenseAmountMinor: number
	incomeAmountMinor: number
	expenseCurrency: string
	incomeCurrency: string
	bookedOn: string
	trackWrite?:
		| ((write: { transactionId: string; operation: 'create'; transferId: string }) => void)
		| undefined
}
type Identifiers = {
	expenseTransactionId: string
	incomeTransactionId: string
	transferId: string
}
type Records = {
	expenseAccount: Account | null
	incomeAccount: Account | null
	membership: OrganizationMember | null
	grants: Grant[]
	categories: Category[]
}
type Assessment =
	| {
			outcome: 'eligible'
			expenseCategoryId: string
			incomeCategoryId: string
			expenseCurrency: string
			incomeCurrency: string
	  }
	| { outcome: 'denied' | 'incompatible' | 'unavailable' }
type Result =
	| {
			outcome: 'succeeded'
			settlement: 'locallyPersisted'
			transferId: string
			expenseTransactionId: string
			incomeTransactionId: string
	  }
	| {
			outcome: 'invalid'
			settlement: 'notStarted'
			issues: readonly z.ZodIssue[]
	  }
	| {
			outcome: 'cancelled' | 'scopeChanged' | 'closed' | 'denied' | 'incompatible' | 'unavailable'
			settlement: 'notStarted' | 'unresolved'
			error?: unknown
	  }
type TrackingFailure = { outcome: 'unavailable'; settlement: 'locallyPersisted'; error: unknown }
export type InternalTransferCreateEvent =
	{ type: 'CANCEL' } | { type: 'INVALIDATE' } | { type: 'SHUTDOWN' }
export type InternalTransferCreateResult = Result | TrackingFailure

function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing paired transfer resource')
	return value
}

const requestSchema = z.strictObject({
	identityId: z.uuid(),
	organizationId: z.uuid(),
	expenseAccountId: z.uuid(),
	incomeAccountId: z.uuid(),
	expenseAmountMinor: amountMinorValue,
	incomeAmountMinor: amountMinorValue,
	expenseCurrency: z.string().regex(/^[A-Z]{3}$/),
	incomeCurrency: z.string().regex(/^[A-Z]{3}$/),
	bookedOn: dateOnlyText
})
const validate = createAsyncLogic({
	run: ({ input }: { input: InternalTransferCreateInput }) =>
		Promise.resolve(
			requestSchema.safeParse({
				identityId: input.identityId,
				organizationId: input.organizationId,
				expenseAccountId: input.expenseAccountId,
				incomeAccountId: input.incomeAccountId,
				expenseAmountMinor: input.expenseAmountMinor,
				incomeAmountMinor: input.incomeAmountMinor,
				expenseCurrency: input.expenseCurrency,
				incomeCurrency: input.incomeCurrency,
				bookedOn: input.bookedOn
			})
		)
})
const allocate = createAsyncLogic({
	run: (): Promise<Identifiers> =>
		Promise.resolve({
			expenseTransactionId: crypto.randomUUID(),
			incomeTransactionId: crypto.randomUUID(),
			transferId: crypto.randomUUID()
		})
})

const read = createAsyncLogic({
	run: async ({ input }: { input: { tx: Transaction; request: InternalTransferCreateInput } }) => {
		const { tx, request } = input
		const results = await Promise.allSettled([
			relatedRead(() => tx.one(app.accounts.where({ id: request.expenseAccountId }))),
			relatedRead(() => tx.one(app.accounts.where({ id: request.incomeAccountId }))),
			relatedRead(() =>
				tx.one(
					app.organizationMembers.where({
						organizationId: request.organizationId,
						userId: request.identityId
					})
				)
			),
			relatedRead(() =>
				tx.all(
					app.accountMemberships.where({
						organizationId: request.organizationId,
						userId: request.identityId
					})
				)
			),
			relatedRead(() => tx.all(app.categories.where({ organizationId: request.organizationId })))
		])
		const expenseAccount = snapshotValue(results[0]),
			incomeAccount = snapshotValue(results[1]),
			membership = snapshotValue(results[2]),
			grants = snapshotValue(results[3]),
			categories = snapshotValue(results[4])

		return {
			expenseAccount,
			incomeAccount,
			membership,
			grants: grants.map(({ accountId, access }) => ({ accountId, access })),
			categories
		}
	}
})

function assess(records: Records, request: InternalTransferCreateInput): Assessment {
	const { expenseAccount, incomeAccount, membership, grants, categories } = records
	if (
		!expenseAccount ||
		!incomeAccount ||
		!membership ||
		membership.userId !== request.identityId ||
		membership.organizationId !== request.organizationId
	)
		return { outcome: 'unavailable' }
	if (
		expenseAccount.organizationId !== request.organizationId ||
		incomeAccount.organizationId !== request.organizationId ||
		expenseAccount.archivedAt !== null ||
		incomeAccount.archivedAt !== null ||
		expenseAccount.id === incomeAccount.id
	)
		return { outcome: 'incompatible' }
	if (
		expenseAccount.currency !== request.expenseCurrency ||
		incomeAccount.currency !== request.incomeCurrency
	)
		return { outcome: 'incompatible' }
	if (
		expenseAccount.currency === incomeAccount.currency &&
		request.expenseAmountMinor !== request.incomeAmountMinor
	)
		return { outcome: 'incompatible' }
	if (
		!canWriteAccount(membership, request.organizationId, expenseAccount.id, grants) ||
		!canWriteAccount(membership, request.organizationId, incomeAccount.id, grants)
	)
		return { outcome: 'denied' }
	const expenseCategory = defaultTransactionCategory({
		organizationId: request.organizationId,
		kind: EXPENSE,
		categories
	})
	const incomeCategory = defaultTransactionCategory({
		organizationId: request.organizationId,
		kind: INCOME,
		categories
	})
	if (!expenseCategory || !incomeCategory) return { outcome: 'unavailable' }
	return {
		outcome: 'eligible',
		expenseCategoryId: expenseCategory.id,
		incomeCategoryId: incomeCategory.id,
		expenseCurrency: expenseAccount.currency,
		incomeCurrency: incomeAccount.currency
	}
}

function eligibleAssessment(value: Assessment | undefined) {
	if (value?.outcome !== 'eligible') throw new Error('Paired transfer was not eligible')
	return value
}

const stage = createAsyncLogic({
	run: ({
		input
	}: {
		input: {
			tx: Transaction
			request: InternalTransferCreateInput
			identifiers: Identifiers
			assessment: Assessment
		}
	}) => {
		const { tx, request, identifiers } = input
		const assessment = eligibleAssessment(input.assessment)
		const common = {
			organizationId: request.organizationId,
			bookedOn: request.bookedOn,
			description: null,
			memo: null,
			source: TRANSACTION_SOURCE.MANUAL,
			paymentMethod: null,
			checkId: null,
			internalTransferId: identifiers.transferId
		}
		tx.insert(
			app.transactions,
			{
				...common,
				amountMinor: request.expenseAmountMinor,
				currency: assessment.expenseCurrency,
				accountId: request.expenseAccountId,
				categoryId: assessment.expenseCategoryId,
				kind: EXPENSE
			},
			{ id: identifiers.expenseTransactionId }
		)
		tx.insert(
			app.transactions,
			{
				...common,
				amountMinor: request.incomeAmountMinor,
				currency: assessment.incomeCurrency,
				accountId: request.incomeAccountId,
				categoryId: assessment.incomeCategoryId,
				kind: INCOME
			},
			{ id: identifiers.incomeTransactionId }
		)
		tx.insert(
			app.internalTransfers,
			{
				organizationId: request.organizationId,
				expenseTransactionId: identifiers.expenseTransactionId,
				incomeTransactionId: identifiers.incomeTransactionId,
				expenseAccountId: request.expenseAccountId,
				incomeAccountId: request.incomeAccountId,
				expenseAmountMinor: request.expenseAmountMinor,
				expenseCurrency: assessment.expenseCurrency,
				incomeAmountMinor: request.incomeAmountMinor,
				incomeCurrency: assessment.incomeCurrency
			},
			{ id: identifiers.transferId }
		)
		return Promise.resolve()
	}
})

type Prepared = { request: InternalTransferCreateInput; identifiers: Identifiers }
type Receipt = { id: string; expenseTransactionId: string; incomeTransactionId: string }
type DomainInput = TransactionDomainInput<Prepared, Transaction>
type DomainContext = DomainInput & {
	records: Records | undefined
	assessment: Assessment | undefined
}
const domain = setup({
	schemas: {
		input: types<DomainInput>(),
		context: types<DomainContext>(),
		output: types<Receipt>(),
		events: { STAGE: types(), CANCEL: types(), SHUTDOWN: types() },
		children: {
			read: types<ActorRefFrom<typeof read>>(),
			stage: types<ActorRefFrom<typeof stage>>()
		}
	},
	actors: { read, stage }
}).createMachine({
	id: 'transfer-create-domain',
	context: ({ input }) => ({ ...input, records: undefined, assessment: undefined }),
	initial: 'running',
	output: ({ context }) => ({
		id: context.attempt.draft.identifiers.transferId,
		expenseTransactionId: context.attempt.draft.identifiers.expenseTransactionId,
		incomeTransactionId: context.attempt.draft.identifiers.incomeTransactionId
	}),
	states: {
		running: {
			type: 'parallel',
			states: {
				control: {
					initial: 'active',
					states: {
						active: {
							on: { CANCEL: { target: 'interrupted' }, SHUTDOWN: { target: 'interrupted' } }
						},
						interrupted: { on: { CANCEL: {}, SHUTDOWN: {} } }
					}
				},
				work: {
					initial: 'reading',
					states: {
						reading: {
							invoke: {
								src: 'read',
								input: ({ context }) => ({
									tx: context.resource,
									request: context.attempt.draft.request
								}),
								onDone: ({ event }) => ({ target: 'assessing', context: { records: event.output } })
							}
						},
						assessing: {
							always: ({ context, value }) => {
								if (matchesState({ running: { control: 'interrupted' } }, value))
									return { target: 'blocked', context: { assessment: { outcome: 'unavailable' } } }
								const assessment = assess(required(context.records), context.attempt.draft.request)
								return {
									target: assessment.outcome === 'eligible' ? 'ready' : 'blocked',
									context: { assessment }
								}
							}
						},
						blocked: {
							entry: ({ context }, enq) => {
								const assessment = required(context.assessment)
								enq.sendTo(context.owner, {
									type: 'PREPARED',
									assessment: {
										outcome: 'blocked',
										reason: assessment.outcome === 'eligible' ? 'unavailable' : assessment.outcome
									}
								})
							}
						},
						ready: {
							entry: ({ context }, enq) => {
								enq.sendTo(context.owner, { type: 'PREPARED', assessment: { outcome: 'eligible' } })
							},
							on: { STAGE: { target: 'staging' } }
						},
						staging: {
							invoke: {
								src: 'stage',
								input: ({ context }) => ({
									tx: context.resource,
									request: context.attempt.draft.request,
									identifiers: context.attempt.draft.identifiers,
									assessment: eligibleAssessment(context.assessment)
								}),
								onDone: { target: '#transfer-create-domain.done' }
							}
						}
					}
				}
			}
		},
		done: { type: 'final' }
	}
})
function transaction(request: InternalTransferCreateInput) {
	return createDomainTransaction<
		Prepared,
		Transaction,
		LocalWrite,
		Receipt,
		ActorFromLogic<typeof domain>
	>(
		(spawn, input) => spawn(domain, { input }),
		{
			...createFinanceTransactionLifecycle(request.db, (write: LocalWrite) =>
				write.wait({ tier: 'local' })
			),
			cleanupAfterIssue: 'retain'
		},
		{
			interruptDomain: (child, event) => child.send(event),
			observeWrite: (spawn, input) =>
				spawn(issuedWriteSettlement, {
					input: {
						owner: request.db,
						write: input.write,
						report: (transactionId: string) =>
							request.trackWrite?.({
								transactionId,
								operation: 'create',
								transferId: input.receipt.id
							})
					}
				})
		}
	)
}
function completion(
	result: DomainTransactionResult<Prepared, Receipt>
): InternalTransferCreateResult {
	if (
		result.settlement.kind === 'locallyPersisted' ||
		result.settlement.kind === 'authorityAccepted'
	) {
		if (result.observation)
			return {
				outcome: 'unavailable',
				settlement: 'locallyPersisted',
				error: result.observation.error
			}
		const receipt = result.settlement.workspace
		return {
			outcome: 'succeeded',
			settlement: 'locallyPersisted',
			transferId: receipt.id,
			expenseTransactionId: receipt.expenseTransactionId,
			incomeTransactionId: receipt.incomeTransactionId
		}
	}
	if (
		result.settlement.kind === 'unresolved' ||
		result.settlement.kind === 'rejected' ||
		result.rollback?.kind === 'unconfirmed'
	)
		return {
			outcome: 'unavailable',
			settlement: 'unresolved',
			error: financeTransactionError(result)
		}
	if (result.outcome === 'cancelled' || result.outcome === 'closed')
		return { outcome: result.outcome, settlement: 'notStarted' }
	if (
		result.outcome === 'blocked' &&
		(result.reason === 'denied' ||
			result.reason === 'incompatible' ||
			result.reason === 'unavailable')
	)
		return { outcome: result.reason, settlement: 'notStarted' }
	return {
		outcome: 'unavailable',
		settlement: 'notStarted',
		...('error' in result ? { error: result.error } : {})
	}
}
export function createInternalTransferCreateMachine() {
	type ControllerContext = {
		transaction: ActorRefFrom<ReturnType<typeof transaction>> | undefined
		request: InternalTransferCreateInput
		identifiers: Identifiers | undefined
		result: InternalTransferCreateResult | undefined
	}
	const actors = { validate, allocate }
	return setup({
		schemas: {
			input: types<InternalTransferCreateInput>(),
			context: types<ControllerContext>(),
			output: types<InternalTransferCreateResult>(),
			events: { CANCEL: types(), INVALIDATE: types(), SHUTDOWN: types() },
			children: {
				validate: types<ActorRefFrom<typeof validate>>(),
				allocate: types<ActorRefFrom<typeof allocate>>(),
				transaction: types<ActorRefFrom<ReturnType<typeof transaction>>>()
			}
		},
		actors
	}).createMachine({
		id: 'internal-transfer-create',
		context: ({ input }) => ({
			request: input,
			identifiers: undefined,
			result: undefined,
			transaction: undefined
		}),
		initial: 'running',
		output: ({ context }) => required(context.result),
		states: {
			running: {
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
					work: {
						initial: 'validating',
						states: {
							validating: {
								invoke: {
									src: 'validate',
									input: ({ context }) => context.request,
									onDone: ({ event, value }) => {
										if (!matchesState({ running: { control: 'active' } }, value))
											return { target: 'finishing' }
										return event.output.success
											? { target: 'allocating' }
											: {
													target: 'finishing',
													context: {
														result: {
															outcome: 'invalid',
															settlement: 'notStarted',
															issues: event.output.error.issues
														}
													}
												}
									},
									onError: { target: 'finishing' }
								}
							},
							allocating: {
								invoke: {
									src: 'allocate',
									onDone: ({ event, value }) =>
										matchesState({ running: { control: 'active' } }, value)
											? { target: 'operating', context: { identifiers: event.output } }
											: { target: 'finishing' },
									onError: { target: 'finishing' }
								}
							},
							operating: {
								entry: ({ context }, enq) => ({
									context: {
										transaction: enq.spawn(transaction(context.request), {
											id: 'transaction',
											input: {
												attempt: {
													operationId: required(context.identifiers).transferId,
													workspaceId: context.request.organizationId,
													membershipId: required(context.identifiers).transferId,
													draft: {
														request: context.request,
														identifiers: required(context.identifiers)
													}
												}
											}
										})
									}
								}),
								exit: ({ context }, enq) => {
									enq.stop(context.transaction)
									return { context: { transaction: undefined } }
								},
								on: {
									'xstate.done.actor': ({ event, value }) => {
										if (event.actorId !== 'transaction') return
										const result = completion(event.output)
										return {
											target: 'finishing',
											context: {
												result:
													result.outcome === 'cancelled' &&
													matchesState({ running: { control: 'invalidated' } }, value)
														? { ...result, outcome: 'scopeChanged' }
														: result
											}
										}
									},
									'xstate.error.actor': ({ event }) =>
										event.actorId === 'transaction'
											? {
													target: 'finishing',
													context: {
														result: {
															outcome: 'unavailable',
															settlement: 'unresolved',
															error: event.error
														}
													}
												}
											: undefined,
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
								always: ({ context, value }) => {
									if (context.result) return { target: '#internal-transfer-create.terminal' }
									const outcome = matchesState({ running: { control: 'closing' } }, value)
										? 'closed'
										: matchesState({ running: { control: 'invalidated' } }, value)
											? 'scopeChanged'
											: matchesState({ running: { control: 'cancelling' } }, value)
												? 'cancelled'
												: 'unavailable'
									return {
										target: '#internal-transfer-create.terminal',
										context: { result: { outcome, settlement: 'notStarted' } }
									}
								}
							}
						}
					}
				}
			},
			terminal: { type: 'final' }
		}
	})
}
