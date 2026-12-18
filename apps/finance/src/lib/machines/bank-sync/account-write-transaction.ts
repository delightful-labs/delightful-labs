import { accountQuery, categoryQuery } from '#lib/queries.js'
import { stageAccountAvailability } from '../../data/account-availability.js'
import {
	systemCategoriesForAccount,
	requiredAccountCategoryIds
} from '../../domain/account-availability.js'
import { relatedRead, settledReads } from '../persistence/related-snapshot.js'
import type { NativeTransactionCall } from 'delightful-local-first/transactions/contracts'
import { app } from '#lib/queries.js'
import type { AccountWrite } from './account-write.js'
import { required } from './identity.js'
import { setup, types, createAsyncLogic, matchesState } from 'xstate'
import type { ActorFromLogic, ActorRefFrom, OutputFrom } from 'xstate'
import { createDomainTransaction } from 'delightful-local-first/transactions/workflow'
import type { DomainTransactionResult } from 'delightful-local-first/transactions/contracts'
import {
	financeTransactionLifecycle,
	type FinanceTransactionDb,
	type FinanceTransaction,
	type FinanceDomainInput,
	type FinanceReceipt
} from '../persistence/domain-transaction.js'

export type MappingInterruption = { type: 'CANCEL' } | { type: 'SHUTDOWN' }
type Settlement = 'notStarted' | 'rolledBack' | 'locallyPersisted' | 'unresolved'
export type MappingTransactionResult =
	| { outcome: 'succeeded' | 'unchanged' | 'cancelled' | 'closed'; settlement: Settlement }
	| { outcome: 'failed'; settlement: Settlement; error: unknown }
type Transaction = FinanceTransaction
type Input = { request: AccountWrite; linkId: string }
type Resource = { call: NativeTransactionCall; tx: Transaction; request: AccountWrite }
const providerLinks = createAsyncLogic({
	run: ({ input }: { input: Resource }) =>
		input.call(() =>
			input.tx.all(
				app.simplefinAccountLinks.where({
					organizationId: input.request.work.scope.organizationId,
					simplefinAccountId: input.request.provider.id
				})
			)
		)
})
const destination = createAsyncLogic({
	run: async ({ input }: { input: Resource }) =>
		input.call(async () => {
			const [links, accounts, categories] = await settledReads([
				relatedRead(() =>
					input.tx.all(
						app.simplefinAccountLinks.where({
							organizationId: input.request.work.scope.organizationId,
							accountId: input.request.accountId
						})
					)
				),
				relatedRead(() => input.tx.all(accountQuery.where({ id: input.request.accountId }))),
				relatedRead(() =>
					input.tx.all(
						categoryQuery.where({
							organizationId: input.request.work.scope.organizationId,
							isSystem: true
						})
					)
				)
			])
			return { links, account: accounts[0], categories }
		})
})
type Creation = {
	call: NativeTransactionCall
	tx: Transaction
	request: Extract<AccountWrite, { kind: 'create' }>
	categoryIds: readonly string[]
}
const createAccount = createAsyncLogic({
	run: async ({ input }: { input: Creation }) =>
		input.call(async () => {
			input.tx.insert(app.accounts, input.request.values, { id: input.request.accountId })
			stageAccountAvailability(input.tx, {
				organizationId: input.request.values.organizationId,
				accountId: input.request.accountId,
				categoryIds: input.categoryIds,
				tagIds: []
			})
		})
})
type LinkValues = {
	organizationId: string
	connectionId: string
	simplefinAccountId: string
	accountId: string
	availableBalance?: string
	balanceDate?: Date
}
type LinkWrite = { call: NativeTransactionCall; tx: Transaction; id: string; values: LinkValues }
const insertLink = createAsyncLogic({
	run: async ({ input }: { input: LinkWrite }) =>
		input.call(async () => {
			input.tx.insert(app.simplefinAccountLinks, input.values, { id: input.id })
		})
})
const updateLink = createAsyncLogic({
	run: async ({ input }: { input: LinkWrite }) =>
		input.call(async () => {
			input.tx.update(app.simplefinAccountLinks, input.id, input.values)
		})
})

type DomainInput = FinanceDomainInput<Input>
type Context = {
	call: NativeTransactionCall
	input: Input
	tx: Transaction
	owner: DomainInput['owner']
	links: OutputFrom<typeof providerLinks>
	destination: OutputFrom<typeof destination> | undefined
}
function resource(context: Context): Resource {
	return { tx: context.tx, call: context.call, request: context.input.request }
}
function linkWrite(context: Context, id: string): LinkWrite {
	const { work, provider, accountId } = context.input.request
	return {
		tx: context.tx,
		call: context.call,
		id,
		values: {
			organizationId: work.scope.organizationId,
			connectionId: work.current.id,
			simplefinAccountId: provider.id,
			accountId,
			...(provider.availableBalance !== undefined && provider.balanceDate !== undefined
				? { availableBalance: provider.availableBalance, balanceDate: provider.balanceDate }
				: {})
		}
	}
}
function invalidAccount(context: Context) {
	const account = required(context.destination).account,
		request = context.input.request
	return (
		(account !== undefined &&
			(account.organizationId !== request.work.scope.organizationId ||
				Boolean(account.archivedAt) ||
				(request.kind === 'create' && account.currency !== request.provider.currency))) ||
		(request.kind === 'map' && account === undefined) ||
		(request.kind === 'create' &&
			account === undefined &&
			systemCategoriesForAccount(
				required(context.destination).categories,
				request.work.scope.organizationId
			).length !== 2)
	)
}
const actors = { providerLinks, destination, createAccount, insertLink, updateLink }
const domain = setup({
	schemas: {
		context: types<Context>(),
		input: types<DomainInput>(),
		output: types<FinanceReceipt>(),
		events: { STAGE: types(), CANCEL: types(), SHUTDOWN: types() },
		children: {
			providerLinks: types<ActorRefFrom<typeof providerLinks>>(),
			destination: types<ActorRefFrom<typeof destination>>(),
			createAccount: types<ActorRefFrom<typeof createAccount>>(),
			insertLink: types<ActorRefFrom<typeof insertLink>>(),
			updateLink: types<ActorRefFrom<typeof updateLink>>()
		}
	},
	actors,
	guards: {
		interrupted: ({ value }) => matchesState({ running: { control: 'interrupted' } }, value)
	},
	actions: {
		reportBlocked: ({ context }: { context: Context }, reason: string) => {
			context.owner.send({ type: 'PREPARED', assessment: { outcome: 'blocked', reason } })
		}
	}
}).createMachine({
	id: 'bank-account-write-domain',
	context: ({ input }) => ({
		input: input.attempt.draft,
		tx: input.resource,
		call: input.call,
		owner: input.owner,
		links: [],
		destination: undefined
	}),
	initial: 'running',
	output: ({ context }) => ({ id: context.input.linkId }),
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
					initial: 'loadingProviderLinks',
					states: {
						loadingProviderLinks: {
							invoke: {
								src: 'providerLinks',
								input: ({ context }) => resource(context),
								onDone: ({ event }) => ({
									target: 'checkingProviderLinks',
									context: { links: event.output }
								})
							}
						},
						checkingProviderLinks: {
							type: 'choice',
							choice: (args) => {
								if (args.guards.interrupted(args)) return { target: 'interrupted' }
								if (args.context.links.length > 1) return { target: 'invalidMapping' }
								if (args.context.input.request.kind === 'create' && args.context.links.length === 1)
									return { target: 'unchanged' }
								return { target: 'loadingDestination' }
							}
						},
						loadingDestination: {
							invoke: {
								src: 'destination',
								input: ({ context }) => resource(context),
								onDone: ({ event }) => ({
									target: 'checkingDestination',
									context: { destination: event.output }
								})
							}
						},
						checkingDestination: {
							type: 'choice',
							choice: (args) => {
								if (args.guards.interrupted(args)) return { target: 'interrupted' }
								if (
									required(args.context.destination).links.some(
										(link) => link.simplefinAccountId !== args.context.input.request.provider.id
									)
								)
									return { target: 'accountConflict' }
								if (invalidAccount(args.context)) return { target: 'invalidMapping' }
								return { target: 'ready' }
							}
						},
						ready: {
							entry: ({ context }, enq) => {
								enq.sendTo(context.owner, { type: 'PREPARED', assessment: { outcome: 'eligible' } })
							},
							on: { STAGE: { target: 'choosingAccountWrite' } }
						},
						choosingAccountWrite: {
							type: 'choice',
							choice: (args) => {
								if (args.guards.interrupted(args))
									return { target: '#bank-account-write-domain.done' }
								if (
									args.context.input.request.kind === 'create' &&
									!required(args.context.destination).account
								)
									return { target: 'creatingAccount' }
								return { target: 'choosingLinkWrite' }
							}
						},
						creatingAccount: {
							invoke: {
								src: 'createAccount',
								input: ({ context }) => {
									const request = context.input.request
									if (request.kind !== 'create') throw new Error('invalid-machine-context')
									return {
										tx: context.tx,
										call: context.call,
										request,
										categoryIds: requiredAccountCategoryIds(
											required(context.destination).categories,
											request.values.organizationId
										)
									}
								},
								onDone: { target: 'choosingLinkWrite' }
							}
						},
						choosingLinkWrite: {
							type: 'choice',
							choice: (args) => {
								if (args.guards.interrupted(args))
									return { target: '#bank-account-write-domain.done' }
								return args.context.links.length === 1
									? { target: 'updatingLink' }
									: { target: 'insertingLink' }
							}
						},
						updatingLink: {
							invoke: {
								src: 'updateLink',
								input: ({ context }) => linkWrite(context, required(context.links[0]).id),
								onDone: { target: '#bank-account-write-domain.done' }
							}
						},
						insertingLink: {
							invoke: {
								src: 'insertLink',
								input: ({ context }) => linkWrite(context, context.input.linkId),
								onDone: { target: '#bank-account-write-domain.done' }
							}
						},
						invalidMapping: {
							entry: (args, enq) => {
								enq(args.actions.reportBlocked, args, 'mapping')
							}
						},
						accountConflict: {
							entry: (args, enq) => {
								enq(args.actions.reportBlocked, args, 'account_already_linked')
							}
						},
						unchanged: {
							entry: (args, enq) => {
								enq(args.actions.reportBlocked, args, 'unchanged')
							}
						},
						interrupted: {
							entry: (args, enq) => {
								enq(args.actions.reportBlocked, args, 'interrupted')
							}
						}
					}
				}
			}
		},
		done: { type: 'final' }
	}
})
function mappingResult(
	result: DomainTransactionResult<Input, FinanceReceipt>
): MappingTransactionResult {
	const settlement: Settlement =
		result.settlement.kind === 'locallyPersisted'
			? 'locallyPersisted'
			: result.settlement.kind === 'unresolved' || result.rollback?.kind === 'unconfirmed'
				? 'unresolved'
				: result.rollback?.kind === 'confirmed'
					? 'rolledBack'
					: 'notStarted'
	if (
		result.outcome === 'cancelled' ||
		result.outcome === 'closed' ||
		result.outcome === 'succeeded'
	)
		return { outcome: result.outcome, settlement }
	if (result.outcome === 'blocked' && result.reason === 'unchanged' && settlement === 'rolledBack')
		return { outcome: 'unchanged', settlement }
	return {
		outcome: 'failed',
		settlement,
		error:
			'reason' in result && result.reason && result.reason !== 'unchanged'
				? new Error(result.reason)
				: result.outcome === 'failed'
					? result.error
					: new Error('save_failure')
	}
}
/** Bank result adaptation only. DLF owns the sole native transaction lifecycle. */
export function createAccountWriteTransaction(db: FinanceTransactionDb) {
	const transaction = createDomainTransaction<
		Input,
		Transaction,
		ReturnType<Transaction['commit']>,
		FinanceReceipt,
		ActorFromLogic<typeof domain>
	>((spawn, input) => spawn(domain, { input }), financeTransactionLifecycle(db), {
		interruptDomain: (child, event) => child.send(event)
	})
	type AdapterContext = { input: Input; result: MappingTransactionResult | undefined }
	return setup({
		schemas: {
			context: types<AdapterContext>(),
			input: types<Input>(),
			output: types<MappingTransactionResult>(),
			events: { CANCEL: types(), SHUTDOWN: types() },
			children: { transaction: types<ActorRefFrom<typeof transaction>>() }
		},
		actors: { transaction }
	}).createMachine({
		context: ({ input }) => ({ input, result: undefined }),
		initial: 'running',
		output: ({ context }) => required(context.result),
		states: {
			running: {
				invoke: {
					id: 'transaction',
					src: 'transaction',
					input: ({ context }) => ({
						attempt: {
							operationId: context.input.linkId,
							membershipId: context.input.linkId,
							workspaceId: context.input.request.work.scope.organizationId,
							draft: context.input
						}
					}),
					onDone: ({ event }) => ({
						target: 'done',
						context: { result: mappingResult(event.output) }
					}),
					onError: ({ event }) => ({
						target: 'done',
						context: { result: { outcome: 'failed', settlement: 'unresolved', error: event.error } }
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
			done: { type: 'final' }
		}
	})
}
