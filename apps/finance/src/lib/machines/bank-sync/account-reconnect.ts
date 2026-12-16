import { accountQuery } from '#lib/queries.js'
import { createAsyncLogic, setup, types } from 'xstate'
import type { RowOf } from 'jazz-tools'
import { app, type Account } from '#lib/queries.js'
import { stableUuid } from '#lib/data.js'
import { createAccountWriteMachine, type AccountWrite } from './account-write.js'
import { required } from './identity.js'
import { importedProviderIdentity } from './reconnect-provenance.js'
import { TRANSACTION_SOURCE } from '#lib/domain/transaction-source.js'
import type { Dependencies, OperationWork, ProviderSummary, Result } from './types.js'

type Input = { work: OperationWork; discovered: ProviderSummary[] }
type Candidate = { organizationId: string }
type Context = Input & {
	index: number
	accountId: string | undefined
	snapshot:
		| {
				accounts: Account[]
				links: RowOf<typeof app.simplefinAccountLinks>[]
				transactions: RowOf<typeof app.transactions>[]
		  }
		| undefined
	error: unknown
}

/** Reconnect by provider identity, then by a unique exact name within this workspace. */
export function createAccountReconnectMachine(dependencies: Dependencies) {
	const actors = {
		identity: createAsyncLogic({
			run: ({ input }: { input: { organizationId: string; providerId: string } }) =>
				stableUuid(input.organizationId, `simplefin-account:${input.providerId}`)
		}),
		snapshot: createAsyncLogic({
			run: async ({ input }: { input: Candidate }) => {
				const [accounts, links, transactions] = await Promise.all([
					dependencies.db.all(accountQuery.where({ organizationId: input.organizationId })),
					dependencies.db.all(
						app.simplefinAccountLinks.where({ organizationId: input.organizationId })
					),
					dependencies.db.all(
						app.transactions.where({
							organizationId: input.organizationId,
							source: TRANSACTION_SOURCE.SIMPLEFIN
						})
					)
				])
				return { accounts, links, transactions }
			}
		}),
		write: createAccountWriteMachine(dependencies)
	}
	return setup({
		schemas: {
			context: types<Context>(),
			input: types<Input>(),
			output: types<Result<undefined>>(),
			events: { CANCEL: types<{}>(), SHUTDOWN: types<{}>() },
			children: { write: types<import('xstate').ActorRefFrom<typeof actors.write>>() }
		},
		actors
	}).createMachine({
		id: 'bank-account-reconnect',
		context: ({ input }) => ({
			...input,
			index: 0,
			accountId: undefined,
			snapshot: undefined,
			error: undefined
		}),
		initial: 'next',
		on: {
			CANCEL: () => ({ target: '.failed', context: { error: new Error('disconnected') } }),
			SHUTDOWN: () => ({ target: '.failed', context: { error: new Error('disconnected') } })
		},
		output: ({ context }) =>
			context.error === undefined
				? { ok: true, value: undefined }
				: { ok: false, error: context.error },
		states: {
			next: {
				type: 'choice',
				choice: ({ context }) =>
					context.index >= context.discovered.length
						? { target: 'complete' }
						: { target: 'identifying' }
			},
			identifying: {
				invoke: {
					src: 'identity',
					input: ({ context }) => ({
						organizationId: context.work.scope.organizationId,
						providerId: required(context.discovered[context.index]).id
					}),
					onDone: ({ event }) => ({ target: 'reading', context: { accountId: event.output } }),
					onError: ({ event }) => ({ target: 'failed', context: { error: event.error } })
				}
			},
			reading: {
				invoke: {
					src: 'snapshot',
					input: ({ context }) => ({
						organizationId: context.work.scope.organizationId
					}),
					onDone: ({ event }) => ({ target: 'checking', context: { snapshot: event.output } }),
					onError: ({ event }) => ({ target: 'failed', context: { error: event.error } })
				}
			},
			checking: {
				type: 'choice',
				choice: ({ context }) => {
					const { accounts, links, transactions } = required(context.snapshot)
					const provider = required(context.discovered[context.index])
					const organizationId = context.work.scope.organizationId
					const providerLinks = links.filter(
						(link) =>
							link.organizationId === organizationId && link.simplefinAccountId === provider.id
					)
					const identityCandidateIds = new Set([
						...accounts
							.filter(
								(account) =>
									account.id === context.accountId && account.organizationId === organizationId
							)
							.map((account) => account.id),
						...providerLinks.map((link) => link.accountId),
						...transactions
							.filter(
								(transaction) =>
									transaction.organizationId === organizationId &&
									transaction.source === TRANSACTION_SOURCE.SIMPLEFIN &&
									importedProviderIdentity(transaction.externalId) === provider.id
							)
							.map((transaction) => transaction.accountId)
					])
					const uniqueProviderName =
						context.discovered.filter(
							(row) => row.name === provider.name && row.currency === provider.currency
						).length === 1
					const candidateIds =
						identityCandidateIds.size > 0
							? identityCandidateIds
							: new Set(
									accounts
										.filter(
											(account) =>
												uniqueProviderName &&
												account.organizationId === organizationId &&
												!account.archivedAt &&
												account.name === provider.name &&
												account.currency === provider.currency
										)
										.map((account) => account.id)
								)
					const account = accounts.find(
						(account) => account.organizationId === organizationId && candidateIds.has(account.id)
					)
					if (
						candidateIds.size !== 1 ||
						providerLinks.length > 1 ||
						providerLinks.some((link) => link.connectionId === context.work.current.id) ||
						!account ||
						Boolean(account.archivedAt) ||
						account.currency !== provider.currency ||
						links.some(
							(link) =>
								link.organizationId === organizationId &&
								link.accountId === account.id &&
								link.simplefinAccountId !== provider.id
						) ||
						context.discovered.filter((row) => row.id === provider.id).length !== 1
					)
						return { target: 'advance' }
					return { target: 'writing', context: { accountId: account.id } }
				}
			},
			writing: {
				initial: 'active',
				states: { active: {}, draining: {} },
				on: {
					CANCEL: (_, enq) => {
						enq.sendTo('write', { type: 'CANCEL' })
						return { target: '.draining', context: { error: new Error('disconnected') } }
					},
					SHUTDOWN: (_, enq) => {
						enq.sendTo('write', { type: 'SHUTDOWN' })
						return { target: '.draining', context: { error: new Error('disconnected') } }
					}
				},
				invoke: {
					id: 'write',
					src: 'write',
					input: ({ context }) =>
						({
							kind: 'map',
							work: context.work,
							provider: required(context.discovered[context.index]),
							accountId: required(context.accountId)
						}) satisfies AccountWrite,
					onDone: ({ context, event }) => {
						if (context.error !== undefined) return { target: 'failed' }
						if (!event.output.ok)
							return { target: 'failed', context: { error: event.output.error } }
						return { target: 'advance' }
					},
					onError: ({ event }) => ({ target: 'failed', context: { error: event.error } })
				}
			},
			advance: {
				always: ({ context }) => ({
					target: 'next',
					context: { index: context.index + 1, accountId: undefined, snapshot: undefined }
				})
			},
			complete: { type: 'final' },
			failed: { type: 'final' }
		}
	})
}
