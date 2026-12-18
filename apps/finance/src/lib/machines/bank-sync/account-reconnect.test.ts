import type { Account } from '#lib/queries.js'
import { describe, expect, it, vi } from 'vitest'
import { createActor, createAsyncLogic, toPromise, waitFor } from 'xstate'
import { app } from '#lib/queries.js'
import type { RowOf } from 'jazz-tools'
import type { TransactionRow } from '#lib/queries.js'
import { stableUuid } from '#lib/data.js'
import { createAccountReconnectMachine } from './account-reconnect.js'
import { mappingFixture, provider, work, link } from './mapping.fixture.js'
import { account, id } from './test-fixtures.js'
import { createAccountWriteMachine, type AccountWrite } from './account-write.js'
import type { ProviderSummary, Result } from './types.js'

type Snapshot = {
	accounts: Account[]
	links: (typeof link)[]
	transactions: TransactionRow[]
}
function fixture() {
	const f = mappingFixture()
	const snapshot = vi.fn<() => Promise<Snapshot>>(async () => ({
		accounts: [{ ...account, name: provider.name }],
		links: [],
		transactions: []
	}))
	const write = vi.fn(async (_input: AccountWrite): Promise<Result<undefined>> => ({
		ok: true,
		value: undefined
	}))
	const machine = createAccountReconnectMachine(f.deps).provide({
		actors: {
			snapshot: createAsyncLogic({ run: snapshot }),
			write: createAccountWriteMachine(f.deps).provide({
				actors: {
					providerLinks: createAsyncLogic({
						run: async ({ input }: { input: AccountWrite }) => {
							const result = await write(input)
							if (!result.ok) throw result.error
							f.records([], [], { ...account, id: input.accountId })
							return [link].slice(0, 0)
						}
					}),
					account: createAsyncLogic({
						run: async ({ input }: { input: AccountWrite }) => [{ ...account, id: input.accountId }]
					}),
					destinationLinks: createAsyncLogic({ run: async () => [link].slice(0, 0) }),
					linkId: createAsyncLogic({ run: async () => link.id }),
					authorize: f.authorize,
					transaction: f.transactionMachine
				}
			})
		}
	})
	function start(discovered: ProviderSummary[] = [provider]) {
		return createActor(machine, {
			input: { work: { ...work, command: { type: 'RECONNECT' } }, discovered }
		}).start()
	}
	return { ...f, snapshot, writeRequest: write, machine, start }
}

function transaction(changes: Partial<TransactionRow> = {}): TransactionRow {
	return {
		id: id(40),
		organizationId: work.scope.organizationId,
		accountId: account.id,
		categoryId: id(41),
		amountMinor: 100,
		kind: 'expense',
		currency: 'USD',
		bookedOn: '2026-12-01',
		description: null,
		memo: null,
		paymentMethod: null,
		checkDetailsId: null,
		checkId: null,
		internalTransferId: null,
		source: 'simplefin',
		externalId: JSON.stringify([provider.id, 'transaction-1']),
		batchId: null,
		...changes
	}
}

describe('reconnect accounts created by a previous SimpleFIN connection', () => {
	it('uses generated provider identities despite renames and processes all accounts', async () => {
		const f = fixture()
		const providers = [provider, { ...provider, id: 'savings', name: 'Savings' }]
		const accounts = await Promise.all(
			providers.map(async (row) => ({
				...account,
				id: await stableUuid(work.scope.organizationId, `simplefin-account:${row.id}`),
				name: 'Renamed by user'
			}))
		)
		f.snapshot.mockResolvedValue({ accounts, links: [], transactions: [] })
		expect(await toPromise(f.start(providers))).toEqual({ ok: true, value: undefined })
		for (const [index, row] of providers.entries()) {
			expect(f.writeRequest).toHaveBeenCalledWith(
				expect.objectContaining({ kind: 'map', provider: row, accountId: accounts[index]?.id })
			)
		}
		expect(f.writeRequest).toHaveBeenCalledTimes(2)
	})

	it('reconnects by a unique exact name without creating an account', async () => {
		const f = fixture()
		expect(await toPromise(f.start())).toEqual({ ok: true, value: undefined })
		expect(f.writeRequest).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ kind: 'map', accountId: account.id })
		)
	})

	it.each(['archived', 'other-workspace', 'other-currency'])(
		'ignores an ineligible same-name account: %s',
		async (reason) => {
			const f = fixture()
			const matching = { ...account, name: provider.name }
			f.snapshot.mockResolvedValue({
				accounts: [
					matching,
					{
						...matching,
						id: id(35),
						archivedAt: reason === 'archived' ? new Date() : null,
						organizationId: reason === 'other-workspace' ? id(99) : account.organizationId,
						currency: reason === 'other-currency' ? 'CAD' : 'USD'
					}
				],
				links: [],
				transactions: []
			})
			expect(await toPromise(f.start())).toEqual({ ok: true, value: undefined })
			expect(f.writeRequest).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({ accountId: account.id })
			)
		}
	)

	it('reports a snapshot failure without attempting a write', async () => {
		const f = fixture()
		const error = new Error('snapshot failed')
		f.snapshot.mockRejectedValue(error)
		expect(await toPromise(f.start())).toEqual({ ok: false, error })
		expect(f.writeRequest).not.toHaveBeenCalled()
	})

	it('uses imported transaction identity after restore and rename', async () => {
		const f = fixture()
		f.snapshot.mockResolvedValue({
			accounts: [{ ...account, name: 'Renamed restored account' }],
			links: [],
			transactions: [
				transaction(),
				transaction({ id: id(42), externalId: JSON.stringify([provider.id, 'transaction-2']) })
			]
		})
		expect(await toPromise(f.start())).toEqual({ ok: true, value: undefined })
		expect(f.writeRequest).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ accountId: account.id })
		)
	})

	it('rebinds an existing provider link from an old connection', async () => {
		const f = fixture()
		f.snapshot.mockResolvedValue({
			accounts: [account],
			links: [{ ...link, connectionId: id(30) }],
			transactions: []
		})
		expect(await toPromise(f.start())).toEqual({ ok: true, value: undefined })
		expect(f.writeRequest).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ accountId: account.id })
		)
	})

	it('prefers provider identity over a different account with a matching name', async () => {
		const f = fixture()
		f.snapshot.mockResolvedValue({
			accounts: [account, { ...account, id: id(31), name: provider.name }],
			links: [],
			transactions: [transaction()]
		})
		expect(await toPromise(f.start())).toEqual({ ok: true, value: undefined })
		expect(f.writeRequest).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ accountId: account.id })
		)
	})

	it.each([
		'absent',
		'archived',
		'currency',
		'workspace',
		'name-case',
		'duplicate-local',
		'duplicate-provider',
		'already-linked',
		'destination-conflict',
		'ambiguous-provider',
		'ambiguous-identity',
		'missing-identity',
		'duplicate-links',
		'malformed-provenance',
		'manual-provenance',
		'foreign-provenance'
	])('skips %s without writing', async (reason) => {
		const f = fixture()
		const candidate = {
			...account,
			name: provider.name,
			archivedAt: reason === 'archived' ? new Date() : null,
			currency: reason === 'currency' ? 'CAD' : 'USD',
			organizationId: reason === 'workspace' ? id(99) : account.organizationId
		}
		const accounts =
			reason === 'absent'
				? []
				: reason === 'duplicate-local'
					? [candidate, { ...candidate, id: id(32) }]
					: [
							{
								...candidate,
								name:
									reason === 'name-case'
										? provider.name.toUpperCase()
										: ['malformed-provenance', 'manual-provenance', 'foreign-provenance'].includes(
													reason
											  )
											? 'Renamed'
											: candidate.name
							}
						]
		const links =
			reason === 'already-linked'
				? [link]
				: reason === 'destination-conflict'
					? [{ ...link, simplefinAccountId: 'other-provider' }]
					: reason === 'duplicate-links'
						? [
								{ ...link, connectionId: id(30) },
								{ ...link, id: id(33), connectionId: id(30) }
							]
						: []
		const transactions =
			reason === 'ambiguous-identity'
				? [transaction(), transaction({ id: id(43), accountId: id(34) })]
				: reason === 'missing-identity'
					? [transaction({ accountId: id(34) })]
					: reason === 'malformed-provenance'
						? [transaction({ externalId: 'broken-json' })]
						: reason === 'manual-provenance'
							? [transaction({ source: 'manual' })]
							: reason === 'foreign-provenance'
								? [transaction({ organizationId: id(99) })]
								: []
		f.snapshot.mockResolvedValue({ accounts, links, transactions })
		const discovered =
			reason === 'duplicate-provider'
				? [provider, { ...provider, id: 'another-provider' }]
				: reason === 'ambiguous-provider'
					? [provider, provider]
					: [provider]
		expect(await toPromise(f.start(discovered))).toEqual({ ok: true, value: undefined })
		expect(f.writeRequest).not.toHaveBeenCalled()
	})

	it('does no work for an empty discovery', async () => {
		const f = fixture()
		expect(await toPromise(f.start([]))).toEqual({ ok: true, value: undefined })
		expect(f.snapshot).not.toHaveBeenCalled()
		expect(f.writeRequest).not.toHaveBeenCalled()
	})

	it('stops after a write failure rather than reporting successful recovery', async () => {
		const f = fixture()
		const error = new Error('unauthorized')
		f.writeRequest.mockResolvedValue({ ok: false, error })
		expect(
			await toPromise(f.start([provider, { ...provider, id: 'savings', name: 'Savings' }]))
		).toEqual({
			ok: false,
			error
		})
		expect(f.writeRequest).toHaveBeenCalledOnce()
	})

	it('cancels while reading without beginning a write', async () => {
		const f = fixture()
		const pending = Promise.withResolvers<Snapshot>()
		f.snapshot.mockReturnValue(pending.promise)
		const actor = f.start()
		await waitFor(actor, (state) => state.matches('reading'))
		actor.send({ type: 'CANCEL' })
		expect(await toPromise(actor)).toEqual({ ok: false, error: new Error('disconnected') })
		pending.resolve({ accounts: [account], links: [], transactions: [] })
		expect(f.writeRequest).not.toHaveBeenCalled()
	})

	it.each<{ type: 'CANCEL' | 'SHUTDOWN' }>([{ type: 'CANCEL' }, { type: 'SHUTDOWN' }])(
		'drains an issued transaction on $type and retains the operation lock',
		async ({ type: interruption }) => {
			const f = mappingFixture()
			const pending = Promise.withResolvers<void>()
			f.wait.mockReturnValue(pending.promise)
			const reconnect = createAccountReconnectMachine(f.deps).provide({
				actors: {
					identity: createAsyncLogic({ run: async () => account.id }),
					snapshot: createAsyncLogic({
						run: async (): Promise<Snapshot> => ({
							accounts: [account],
							links: [],
							transactions: []
						})
					}),
					write: f.write
				}
			})
			const mapping = f.mapping.provide({ actors: { reconnect } })
			const operation = f.operationMachine.provide({ actors: { mapAccounts: mapping } })
			const actor = createActor(operation, {
				input: { command: { type: 'RECONNECT' }, discovered: [provider] }
			}).start()
			await vi.waitFor(() => expect(f.wait).toHaveBeenCalledOnce())
			// Shutdown is forwarded directly to the mapping child; operation cancellation is the parent path.
			if (interruption === 'SHUTDOWN')
				actor.getSnapshot().children.mapping?.send({ type: 'SHUTDOWN' })
			else actor.send({ type: 'CANCEL' })
			expect(f.releaseLock).not.toHaveBeenCalled()
			expect(f.rollback).not.toHaveBeenCalled()
			pending.resolve()
			const result = await toPromise(actor)
			expect(result.kind).toBe('cancelled')
			expect(f.releaseLock).toHaveBeenCalledOnce()
			expect(f.commit).toHaveBeenCalledOnce()
			expect(f.insert).toHaveBeenCalledWith(
				expect.anything(),
				expect.objectContaining({ accountId: account.id, connectionId: work.current.id }),
				expect.anything()
			)
		}
	)

	it('checks authorization before the reconnection child can write', async () => {
		const f = mappingFixture()
		f.observe.mockReturnValue({ ...f.observation, allowed: false, organizationId: id(20) })
		expect(await toPromise(f.operation({ type: 'RECONNECT' }))).toMatchObject({ kind: 'failed' })
		expect(f.beginTransaction).not.toHaveBeenCalled()
		expect(f.releaseLock).toHaveBeenCalledOnce()
	})
})
