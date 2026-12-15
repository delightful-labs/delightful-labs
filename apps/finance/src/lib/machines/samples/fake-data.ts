import { requiredAccountCategoryIds } from '../../domain/account-availability.js'
import { stageAccountAvailability } from '../../data/account-availability.js'
import { ReadTier, type Db } from 'jazz-tools'
import { app } from '../../queries.js'
import type { FakeDataPlan } from '../../domain/fake-data.js'
import { createWorkspaceCreationTransaction } from 'delightful-local-first/workspace/creation/workflow'
import type { WorkspaceCreationResult } from 'delightful-local-first/workspace/creation/contracts'
import {
	retainFinanceTransaction,
	financeTransactionError
} from '../persistence/domain-transaction.js'
import { relatedRead, snapshotValue } from '../persistence/related-snapshot.js'
import { setup, types, createAsyncLogic, matchesState } from 'xstate'
import type { ActorRefFrom, OutputFrom } from 'xstate'
import type { EventPayload } from '../../contracts/event-payload.js'

export type FakeDataDb = Pick<Db, 'all' | 'beginSerializableTransaction'>
type Transaction = ReturnType<FakeDataDb['beginSerializableTransaction']>
type Input = { db: FakeDataDb; organizationId: string; userId: string }
type Event = { type: 'CANCEL' } | { type: 'SHUTDOWN' }
type Settlement = 'notStarted' | 'confirmed' | 'unresolved'
export type FakeDataResult =
	| { outcome: 'seeded'; settlement: 'confirmed'; accountCount: number; transactionCount: number }
	| { outcome: 'skipped'; settlement: 'notStarted' }
	| { outcome: 'failed'; settlement: 'notStarted' | 'unresolved'; error: unknown }
	| { outcome: 'cancelled' | 'closed'; settlement: Settlement }

function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing fake-data resource')
	return value
}
const readLocal = createAsyncLogic({
	run: async ({ input }: { input: Input }) => {
		const [accounts, transactions] = await Promise.all([
			input.db.all(app.accounts.limit(1), { tier: ReadTier.LocalFirst }),
			input.db.all(app.transactions.limit(1), { tier: ReadTier.LocalFirst })
		])
		return accounts.length > 0 || transactions.length > 0
	}
})
async function readSnapshot(reader: Pick<Db, 'all'>, scope: Input, tier: ReadTier) {
	const results = await Promise.allSettled([
		relatedRead(() => reader.all(app.accounts.limit(1), { tier })),
		relatedRead(() => reader.all(app.transactions.limit(1), { tier })),
		relatedRead(() => reader.all(app.organizations.where({ id: scope.organizationId }), { tier })),
		relatedRead(() =>
			reader.all(
				app.categories.where({
					organizationId: scope.organizationId,
					archivedAt: { isNull: true }
				}),
				{ tier }
			)
		)
	])
	const accounts = snapshotValue(results[0]),
		transactions = snapshotValue(results[1])
	return {
		hasData: accounts.length > 0 || transactions.length > 0,
		organization: snapshotValue(results[2])[0],
		categories: snapshotValue(results[3])
	}
}
const readAuthority = createAsyncLogic({
	run: ({ input }: { input: Input }) => readSnapshot(input.db, input, ReadTier.Remote)
})
const prepare = createAsyncLogic({
	run: async ({
		input
	}: {
		input: { scope: Input; records: OutputFrom<typeof readAuthority> }
	}) => {
		const { prepareFakeData } = await import('../../domain/fake-data.js')
		return prepareFakeData(input.scope.organizationId, input.records.categories)
	}
})
type Draft = { scope: Input; plan: FakeDataPlan }
type Receipt = { accountCount: number; transactionCount: number }
type Write = ReturnType<Transaction['commit']>
const transaction = createWorkspaceCreationTransaction<
	Draft,
	Transaction,
	Awaited<ReturnType<typeof readSnapshot>>,
	Receipt,
	Write
>({
	open: ({ draft }) => draft.scope.db.beginSerializableTransaction(),
	retainDetached: (receipt, { draft }) => retainFinanceTransaction(draft.scope.db, receipt),
	commit: (tx) => tx.commit(),
	rollback: (tx) => tx.rollback(),
	readLocal: (tx, attempt) => readSnapshot(tx, attempt.draft.scope, ReadTier.LocalFirst),
	assess: (records, attempt) => {
		if (records.hasData || records.organization?.ownerId !== attempt.draft.scope.userId)
			return { outcome: 'blocked', reason: 'skipped' }
		if (
			!attempt.draft.plan.transactions.every((transaction) =>
				records.categories.some(
					(category) =>
						category.id === transaction.values.categoryId &&
						category.kind === transaction.values.kind
				)
			)
		)
			return { outcome: 'blocked', reason: 'categoriesChanged' }
		return { outcome: 'eligible' }
	},
	stage: async (tx, attempt, records) => {
		const { plan } = attempt.draft
		for (const account of plan.accounts) tx.insert(app.accounts, account.values, { id: account.id })
		for (const account of plan.accounts) {
			const categoryIds = new Set([
				...requiredAccountCategoryIds(records.categories, account.values.organizationId),
				...plan.transactions
					.filter((transaction) => transaction.values.accountId === account.id)
					.map((transaction) => transaction.values.categoryId)
			])
			stageAccountAvailability(tx, {
				organizationId: account.values.organizationId,
				accountId: account.id,
				categoryIds: [...categoryIds],
				tagIds: []
			})
		}
		for (const transaction of plan.transactions)
			tx.insert(app.transactions, transaction.values, { id: transaction.id })
		return { accountCount: plan.accounts.length, transactionCount: plan.transactions.length }
	},
	// Preserve this operation's conservative unknown-failure/cleanup contract.
	authority: { confirm: (write) => write.wait(), isRejected: () => false }
})
function completion(result: WorkspaceCreationResult<Draft, Receipt>): FakeDataResult {
	const settlement: Settlement =
		result.settlement.kind === 'authorityAccepted'
			? 'confirmed'
			: result.settlement.kind !== 'notStarted' || result.rollback?.kind === 'unconfirmed'
				? 'unresolved'
				: 'notStarted'
	if (result.outcome === 'cancelled' || result.outcome === 'closed')
		return { outcome: result.outcome, settlement }
	if (result.settlement.kind === 'authorityAccepted')
		return { outcome: 'seeded', settlement: 'confirmed', ...result.settlement.workspace }
	if (result.outcome === 'blocked' && result.reason === 'skipped' && settlement === 'notStarted')
		return { outcome: 'skipped', settlement }
	return {
		outcome: 'failed',
		settlement: settlement === 'confirmed' ? 'unresolved' : settlement,
		error:
			result.outcome === 'blocked' && result.reason === 'categoriesChanged'
				? new Error('Fake-data categories changed')
				: financeTransactionError(result)
	}
}
const actors = { readLocal, readAuthority, prepare, transaction }
type Context = Input & {
	records: OutputFrom<typeof readAuthority> | undefined
	plan: FakeDataPlan | undefined
	operationId: string
	result: FakeDataResult | undefined
}
const events0 = {
	CANCEL: types<EventPayload<Event, 'CANCEL'>>(),
	SHUTDOWN: types<EventPayload<Event, 'SHUTDOWN'>>()
}

/** Seed only authoritative emptiness; own the serializable transaction until confirmed or rolled back. */
export const fakeDataSetup = setup({
	schemas: {
		context: types<Context>(),
		events: events0,
		input: types<Input>(),
		output: types<FakeDataResult>(),
		children: {
			readLocal: types<import('xstate').ActorRefFrom<(typeof actors)['readLocal']>>(),
			readAuthority: types<import('xstate').ActorRefFrom<(typeof actors)['readAuthority']>>(),
			prepare: types<import('xstate').ActorRefFrom<(typeof actors)['prepare']>>(),
			transaction: types<ActorRefFrom<typeof transaction>>()
		}
	},
	actors,
	guards: {
		closing: (args: { value: import('xstate').StateValue }) =>
			matchesState({ running: { control: 'closing' } }, args.value),
		cancelling: (args: { value: import('xstate').StateValue }) =>
			matchesState({ running: { control: 'cancelling' } }, args.value),
		hasData: ({ context }: { context: Context }) => context.records?.hasData === true,
		owned: ({ context }: { context: Context }) =>
			context.records?.organization?.ownerId === context.userId,
		categoriesReady: ({ context }: { context: Context }) =>
			['income', 'expense'].every((kind) =>
				context.records?.categories.some((category) => category.kind === kind)
			)
	}
}).createMachine({
	id: 'fake-data-setup',
	context: ({ input, self }) => ({
		...input,
		operationId: required(self.sessionId),
		records: undefined,
		plan: undefined,
		result: undefined
	}),
	initial: 'running',
	output: ({ context }) => required(context.result),
	states: {
		running: {
			type: 'parallel',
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
					initial: 'readingLocal',
					states: {
						readingLocal: {
							on: { CANCEL: { target: 'finishing' }, SHUTDOWN: { target: 'finishing' } },
							invoke: {
								src: 'readLocal',
								input: ({ context }) => context,
								onDone: (args) => {
									if (
										matchesState({ running: { control: 'closing' } }, args.value) ||
										matchesState({ running: { control: 'cancelling' } }, args.value)
									) {
										return { target: 'finishing' }
									}
									if (args.event.output) {
										return { target: 'skipping' }
									}
									return { target: 'readingAuthority' }
								},
								onError: (args) => {
									return {
										target: 'finishing',
										context: {
											result: {
												outcome: 'failed',
												settlement: 'notStarted',
												error: args.event.error
											}
										}
									}
								}
							}
						},
						readingAuthority: {
							on: { CANCEL: { target: 'finishing' }, SHUTDOWN: { target: 'finishing' } },
							invoke: {
								src: 'readAuthority',
								input: ({ context }) => context,
								onDone: (args) => {
									return { target: 'assessing', context: { records: args.event.output } }
								},
								onError: (args) => {
									return {
										target: 'finishing',
										context: {
											result: {
												outcome: 'failed',
												settlement: 'notStarted',
												error: args.event.error
											}
										}
									}
								}
							}
						},
						assessing: {
							type: 'choice',
							choice: (args) => {
								if (
									matchesState({ running: { control: 'closing' } }, args.value) ||
									matchesState({ running: { control: 'cancelling' } }, args.value)
								) {
									return { target: 'finishing' }
								}
								if (args.guards.hasData(args)) {
									return { target: 'skipping' }
								}
								if (!args.guards.owned(args)) {
									return { target: 'skipping' }
								}
								if (args.guards.categoriesReady(args)) {
									return { target: 'preparing' }
								}
								return {
									target: 'finishing',
									context: {
										result: {
											outcome: 'failed',
											settlement: 'notStarted',
											error: new Error('Fake data requires income and expense categories')
										}
									}
								}
							}
						},
						preparing: {
							on: { CANCEL: { target: 'finishing' }, SHUTDOWN: { target: 'finishing' } },
							invoke: {
								src: 'prepare',
								input: ({ context }) => ({ scope: context, records: required(context.records) }),
								onDone: (args) => {
									if (
										matchesState({ running: { control: 'closing' } }, args.value) ||
										matchesState({ running: { control: 'cancelling' } }, args.value)
									) {
										return { target: 'finishing' }
									}
									return { target: 'operating', context: { plan: args.event.output } }
								},
								onError: (args) => {
									return {
										target: 'finishing',
										context: {
											result: {
												outcome: 'failed',
												settlement: 'notStarted',
												error: args.event.error
											}
										}
									}
								}
							}
						},
						operating: {
							invoke: {
								id: 'transaction',
								src: 'transaction',
								input: ({ context }) => ({
									attempt: {
										operationId: context.operationId,
										membershipId: context.operationId,
										workspaceId: context.organizationId,
										draft: {
											scope: {
												db: context.db,
												organizationId: context.organizationId,
												userId: context.userId
											},
											plan: required(context.plan)
										}
									}
								}),
								onDone: ({ event }) => ({
									target: 'finishing',
									context: { result: completion(event.output) }
								}),
								onError: ({ event }) => ({
									target: 'finishing',
									context: {
										result: { outcome: 'failed', settlement: 'unresolved', error: event.error }
									}
								})
							},
							on: {
								CANCEL: (_, enq) => {
									enq.sendTo('transaction', { type: 'CANCEL' })
								},
								SHUTDOWN: (_, enq) => {
									enq.sendTo('transaction', { type: 'SHUTDOWN' })
								}
							}
						},
						skipping: {
							entry: () => {
								return { context: { result: { outcome: 'skipped', settlement: 'notStarted' } } }
							},
							always: { target: 'finishing' }
						},
						finishing: {
							type: 'choice',
							choice: (args) => {
								const { context } = args
								if (matchesState({ running: { control: 'closing' } }, args.value)) {
									return { target: '#fake-data-setup.closed' }
								}
								if (matchesState({ running: { control: 'cancelling' } }, args.value)) {
									return { target: '#fake-data-setup.cancelled' }
								}
								if (context.result?.outcome === 'seeded') {
									return { target: '#fake-data-setup.succeeded' }
								}
								if (context.result?.outcome === 'skipped') {
									return { target: '#fake-data-setup.skipped' }
								}
								return { target: '#fake-data-setup.failed' }
							}
						}
					}
				}
			}
		},
		succeeded: {
			type: 'final',
			entry: () => {
				return { context: { plan: undefined, records: undefined } }
			}
		},
		skipped: {
			type: 'final',
			entry: () => {
				return { context: { plan: undefined, records: undefined } }
			}
		},
		failed: {
			type: 'final',
			entry: () => {
				return { context: { plan: undefined, records: undefined } }
			}
		},
		cancelled: {
			type: 'final',
			entry: (args) => {
				return {
					context: {
						plan: undefined,
						records: undefined,
						result: {
							outcome: 'cancelled',
							settlement: args.context.result?.settlement ?? 'notStarted'
						}
					}
				}
			}
		},
		closed: {
			type: 'final',
			entry: (args) => {
				return {
					context: {
						plan: undefined,
						records: undefined,
						result: {
							outcome: 'closed',
							settlement: args.context.result?.settlement ?? 'notStarted'
						}
					}
				}
			}
		}
	}
})
