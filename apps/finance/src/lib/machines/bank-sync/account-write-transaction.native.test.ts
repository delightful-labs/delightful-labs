import { afterEach, expect, it, vi } from 'vitest'
import { PersistedWriteRejectedError } from 'jazz-tools'
import { createActor, toPromise } from 'xstate'
import { createPolicyTestApp, type PolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { app } from '#lib/queries.js'
import permissions from '#lib/jazz.permissions.json' with { type: 'json' }
import { createAccountWriteTransaction } from './account-write-transaction.js'
import type { AccountWrite } from './account-write.js'
import type { FinanceTransaction } from '../persistence/domain-transaction.js'

let authority: PolicyTestApp | undefined
const cleanups = new Set<() => void>()
afterEach(async () => {
	for (const cleanup of cleanups) cleanup()
	cleanups.clear()
	vi.restoreAllMocks()
	await authority?.shutdown()
	authority = undefined
})
async function fixture(onOpen?: (tx: FinanceTransaction) => void) {
	authority = await createPolicyTestApp(app, permissions, expect)
	const session = {
		user_id: 'native-bank-owner',
		authMode: 'device-account',
		claims: {}
	} satisfies PolicyTestSession
	const ownerId = authority.accountFor(session),
		organizationId = crypto.randomUUID(),
		connectionId = crypto.randomUUID()
	await authority.seed((db) =>
		db.insert(
			app.organizations,
			{
				name: 'Native mapping',
				kind: 'personal',
				defaultCurrency: 'USD',
				ownerId
			},
			{ id: organizationId }
		)
	)
	await authority.seed((db) =>
		db.insert(app.organizationMembers, {
			organizationId,
			userId: ownerId,
			role: 'owner',
			accountAccessMode: 'all'
		})
	)
	await authority.seed((db) =>
		db.insert(
			app.simplefinConnections,
			{
				organizationId,
				ownerId,
				accessUrl: '',
				status: 'active',
				claimedAt: new Date('2026-11-25T12:00:00Z')
			},
			{ id: connectionId }
		)
	)
	const db = authority.as(session)
	const connection = await db.one(app.simplefinConnections.where({ id: connectionId }), {
		tier: 'remote'
	})
	if (!connection) throw new Error('Missing native mapping connection')
	const transactions: FinanceTransaction[] = [],
		writes: ReturnType<FinanceTransaction['commit']>[] = []
	const beginTransaction = vi.fn(() => {
		const tx = db.beginTransaction(),
			commit = tx.commit.bind(tx)
		transactions.push(tx)
		vi.spyOn(tx, 'commit').mockImplementation(() => {
			const write = commit()
			writes.push(write)
			return write
		})
		onOpen?.(tx)
		return tx
	})
	const request: AccountWrite = {
		kind: 'create',
		accountId: crypto.randomUUID(),
		values: {
			organizationId,
			name: 'Provider Checking',
			kind: 'bank',
			currency: 'USD',
			archivedAt: null
		},
		provider: { id: 'native-provider-checking', name: 'Provider Checking', currency: 'USD' },
		work: {
			command: { type: 'CREATE_ACCOUNT', providerId: 'native-provider-checking' },
			current: connection,
			scope: { ownerId, organizationId, connectionId },
			attemptAt: new Date('2026-11-25T12:00:00Z'),
			trace: {
				id: 'native-mapping',
				log: () => {},
				failed: () => {},
				step: async (_stage, effect) => effect()
			}
		}
	}
	const machine = createAccountWriteTransaction({ beginTransaction })
	function start(input = request, linkId = crypto.randomUUID()) {
		const actor = createActor(machine, { input: { request: input, linkId } }).start()
		cleanups.add(() => actor.stop())
		return actor
	}
	return { db, request, start, beginTransaction, transactions, writes }
}
it('creates, recognizes unchanged creation and remaps a real provider link through one transaction per operation', async () => {
	const f = await fixture(),
		linkId = crypto.randomUUID()
	expect(await toPromise(f.start(f.request, linkId))).toEqual({
		outcome: 'succeeded',
		settlement: 'locallyPersisted'
	})
	const first = f.writes[0]
	if (!first) throw new Error('Missing mapping receipt')
	await first.wait({ tier: 'global' })
	expect(
		await f.db.one(app.accounts.where({ id: f.request.accountId }), { tier: 'remote' })
	).toMatchObject({ name: 'Provider Checking', currency: 'USD' })
	expect(
		await f.db.one(app.simplefinAccountLinks.where({ id: linkId }), { tier: 'remote' })
	).toMatchObject({ accountId: f.request.accountId, connectionId: f.request.work.current.id })
	expect(await toPromise(f.start())).toEqual({ outcome: 'unchanged', settlement: 'rolledBack' })
	expect(f.writes).toHaveLength(1)
	const destinationId = crypto.randomUUID()
	const destination = f.db.insert(
		app.accounts,
		{
			organizationId: f.request.work.scope.organizationId,
			name: 'Remap destination',
			kind: 'bank',
			currency: 'USD'
		},
		{ id: destinationId }
	)
	await destination.wait({ tier: 'global' })
	expect(
		await toPromise(
			f.start({
				kind: 'map',
				work: f.request.work,
				provider: f.request.provider,
				accountId: destinationId
			})
		)
	).toEqual({ outcome: 'succeeded', settlement: 'locallyPersisted' })
	const second = f.writes[1]
	if (!second) throw new Error('Missing remapping receipt')
	await second.wait({ tier: 'global' })
	expect(
		await f.db.all(app.simplefinAccountLinks.where({ simplefinAccountId: f.request.provider.id }), {
			tier: 'remote'
		})
	).toMatchObject([{ id: linkId, accountId: destinationId }])
	expect(f.beginTransaction).toHaveBeenCalledTimes(3)
	expect(f.writes).toHaveLength(2)
})
it('rolls back a native staged account when link staging throws, leaving neither row persisted', async () => {
	const error = new Error('Synthetic link staging failure')
	const f = await fixture((tx) => {
		const insert = tx.insert.bind(tx)
		vi.spyOn(tx, 'insert')
			.mockImplementationOnce(insert)
			.mockImplementationOnce(() => {
				throw error
			})
	})
	expect(await toPromise(f.start())).toEqual({ outcome: 'failed', settlement: 'rolledBack', error })
	expect(
		await f.db.all(app.accounts.where({ id: f.request.accountId }), { tier: 'remote' })
	).toEqual([])
	expect(
		await f.db.all(app.simplefinAccountLinks.where({ simplefinAccountId: f.request.provider.id }), {
			tier: 'remote'
		})
	).toEqual([])
	expect(f.beginTransaction).toHaveBeenCalledOnce()
	expect(f.writes).toHaveLength(0)
})

it('distinguishes local completion from later native rejection after connection revocation', async () => {
	const f = await fixture()
	const revoke = f.db.update(app.simplefinConnections, f.request.work.current.id, {
		status: 'revoked'
	})
	await revoke.wait({ tier: 'global' })
	const result = await toPromise(f.start())
	expect(result).toEqual({ outcome: 'succeeded', settlement: 'locallyPersisted' })
	const write = f.writes[0]
	if (!write) throw new Error('Missing exact native mapping receipt')
	await expect(write.wait({ tier: 'global' })).rejects.toBeInstanceOf(PersistedWriteRejectedError)
	expect(
		await f.db.all(app.accounts.where({ id: f.request.accountId }), { tier: 'remote' })
	).toEqual([])
	expect(
		await f.db.all(app.simplefinAccountLinks.where({ simplefinAccountId: f.request.provider.id }), {
			tier: 'remote'
		})
	).toEqual([])
	expect(f.beginTransaction).toHaveBeenCalledOnce()
})
