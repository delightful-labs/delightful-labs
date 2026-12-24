import { isWorkspaceAdmin } from '../../domain/organization-permissions.js'
import {
	missingAccountAvailability,
	systemCategoriesForAccount,
	type AccountAvailabilityPlan
} from '../../domain/account-availability.js'
import { stageAccountAvailability } from '../../data/account-availability.js'
import { readAccountAccess } from '../../data/accounts.js'
import type { NativeTransactionCall } from 'delightful-local-first/transactions/contracts'
import { canWriteAccounts } from '#lib/domain/organization-permissions.js'
import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
import { TRANSACTION_SOURCE } from '#lib/domain/transaction-source.js'
import {
	app,
	type Account,
	type AccountMembership,
	type Category,
	type AccountCategory,
	type OrganizationMember
} from '#lib/queries.js'
import {
	independentTransactionSchema,
	amountMinorValue,
	dateOnlyText
} from '#lib/validation/transactions.js'
import type { Db as JazzDb } from 'jazz-tools'
import { z } from 'zod'
import { createDomainTransaction } from 'delightful-local-first/transactions/workflow'
import type {
	DomainTransactionResult,
	TransactionDomainInput
} from 'delightful-local-first/transactions/contracts'
import {
	createFinanceTransactionLifecycle,
	financeTransactionError
} from '../persistence/domain-transaction.js'
import { relatedRead, settledReads } from '../persistence/related-snapshot.js'
import { setup, types, createAsyncLogic, matchesState } from 'xstate'

import type { ActorFromLogic, ActorRefFrom } from 'xstate'

type JazzTransaction = ReturnType<JazzDb['beginTransaction']>
type LocalWrite = { wait(options: { tier: 'local' }): Promise<void> }
type Transaction = Pick<JazzTransaction, 'one' | 'all' | 'insert' | 'rollback'> & {
	commit(): LocalWrite
}
type Db = { beginTransaction(): Transaction }
type Grant = Pick<AccountMembership, 'accountId' | 'access' | 'membershipId'>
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
	description?: string | undefined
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
	accountCategories: AccountCategory[]
}
type Assessment =
	| {
			outcome: 'eligible'
			expenseCategoryId: string
			incomeCategoryId: string
			expenseCurrency: string
			incomeCurrency: string
			availability: readonly AccountAvailabilityPlan[]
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
export type InternalTransferCreateEvent =
	{ type: 'CANCEL' } | { type: 'INVALIDATE' } | { type: 'SHUTDOWN' }
export type InternalTransferCreateResult = Result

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
	bookedOn: dateOnlyText,
	description: independentTransactionSchema.options[0].shape.description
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
				bookedOn: input.bookedOn,
				description: input.description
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
	run: async ({
		input
	}: {
		input: { call: NativeTransactionCall; tx: Transaction; request: InternalTransferCreateInput }
	}) =>
		input.call(async () => {
			const { tx, request } = input
			const [expenseAccount, incomeAccount, { membership, grants }, categories, accountCategories] =
				await settledReads([
					relatedRead(() => tx.one(app.accounts.where({ id: request.expenseAccountId }))),
					relatedRead(() => tx.one(app.accounts.where({ id: request.incomeAccountId }))),
					readAccountAccess(tx, request),
					relatedRead(() =>
						tx.all(app.categories.where({ organizationId: request.organizationId }))
					),
					relatedRead(() =>
						tx.all(app.accountCategories.where({ organizationId: request.organizationId }))
					)
				])

			return {
				expenseAccount,
				incomeAccount,
				membership,
				grants: grants.map(({ accountId, access, membershipId }) => ({
					accountId,
					access,
					membershipId
				})),
				categories,
				accountCategories
			}
		})
})

function assess(records: Records, request: InternalTransferCreateInput): Assessment {
	const { expenseAccount, incomeAccount, membership, grants, categories, accountCategories } =
		records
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
		!canWriteAccounts(
			membership,
			request.organizationId,
			[expenseAccount.id, incomeAccount.id],
			grants
		)
	)
		return { outcome: 'denied' }
	function categoryForAccount(accountId: string, kind: 'expense' | 'income') {
		const linkedIds = accountCategories
			.filter((link) => link.accountId === accountId)
			.map((link) => link.categoryId)
		const choices = isWorkspaceAdmin(membership, request.organizationId)
			? categories
			: categories.filter((category) => linkedIds.includes(category.id))
		return systemCategoriesForAccount(choices, request.organizationId, linkedIds).find(
			(category) => category.kind === kind
		)
	}
	const expenseCategory = categoryForAccount(expenseAccount.id, EXPENSE)
	const incomeCategory = categoryForAccount(incomeAccount.id, INCOME)
	if (!expenseCategory || !incomeCategory) return { outcome: 'unavailable' }
	return {
		outcome: 'eligible',
		expenseCategoryId: expenseCategory.id,
		incomeCategoryId: incomeCategory.id,
		expenseCurrency: expenseAccount.currency,
		incomeCurrency: incomeAccount.currency,
		availability: [
			missingAccountAvailability(
				{ accountCategories, accountTags: [] },
				{
					organizationId: request.organizationId,
					accountId: expenseAccount.id,
					categoryIds: [expenseCategory.id],
					tagIds: []
				}
			),
			missingAccountAvailability(
				{ accountCategories, accountTags: [] },
				{
					organizationId: request.organizationId,
					accountId: incomeAccount.id,
					categoryIds: [incomeCategory.id],
					tagIds: []
				}
			)
		]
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
			call: NativeTransactionCall
			tx: Transaction
			request: InternalTransferCreateInput
			identifiers: Identifiers
			assessment: Assessment
		}
	}) =>
		input.call(() => {
			const { tx, request, identifiers } = input
			const assessment = eligibleAssessment(input.assessment)
			for (const availability of assessment.availability) stageAccountAvailability(tx, availability)
			const common = {
				organizationId: request.organizationId,
				bookedOn: request.bookedOn,
				description: request.description?.trim() || null,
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
		})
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
									call: context.call,
									request: context.attempt.draft.request
								}),
								onDone: ({ event }) => ({ target: 'assessing', context: { records: event.output } })
							}
						},
						assessing: {
							type: 'choice',
							choice: ({ context, value }) => {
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
									call: context.call,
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
			interruptDomain: (child, event) => child.send(event)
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
								type: 'choice',
								choice: ({ context, value }) => {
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
