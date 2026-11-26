import { afterEach, expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createPolicyTestApp, type PolicyTestApp } from 'jazz-tools/testing'
import type { QueryBuilder, QueryOptions } from 'jazz-tools/backend'
import { app } from '#lib/queries.js'
import permissions from '#lib/jazz.permissions.json' with { type: 'json' }
import { createCheckCreationMachine } from './check-create-persistence.js'
import {
	createIndependentTransactionPersistenceMachine,
	type IndependentTransactionInput
} from './independent-transaction-persistence.js'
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
async function fixture(onWrite?: (write: ReturnType<FinanceTransaction['commit']>) => void) {
	authority = await createPolicyTestApp(app, permissions, expect)
	const session = {
		user_id: 'financial-persistence-owner',
		authMode: 'device-account',
		claims: {}
	} satisfies import('jazz-tools/testing').PolicyTestSession
	const ownerId = authority.accountFor(session),
		organizationId = crypto.randomUUID(),
		accountId = crypto.randomUUID(),
		categoryId = crypto.randomUUID()
	await authority.seed((db) =>
		db.insert(
			app.organizations,
			{ name: 'Native ownership fixture', kind: 'personal', defaultCurrency: 'USD', ownerId },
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
			app.accounts,
			{ organizationId, name: 'Native ledger', kind: 'cash', currency: 'USD' },
			{ id: accountId }
		)
	)
	await authority.seed((db) =>
		db.insert(
			app.categories,
			{ organizationId, name: 'Native category', kind: 'expense', isSystem: false },
			{ id: categoryId }
		)
	)
	const db = authority.as(session),
		writes: ReturnType<FinanceTransaction['commit']>[] = [],
		transactions: FinanceTransaction[] = []
	const beginTransaction = vi.fn(() => {
		const tx = db.beginTransaction(),
			commit = tx.commit.bind(tx)
		transactions.push(tx)
		vi.spyOn(tx, 'commit').mockImplementation(() => {
			const write = commit()
			writes.push(write)
			onWrite?.(write)
			return write
		})
		return tx
	})
	const check = {
		id: crypto.randomUUID(),
		values: { organizationId, accountId, checkNumber: '101', checkDate: '2026-10-23' }
	}
	const ledger: IndependentTransactionInput = {
		transactionId: crypto.randomUUID(),
		values: {
			organizationId,
			accountId,
			categoryId,
			kind: 'expense',
			bookedOn: '2026-10-23',
			money: { amountMinor: 1234, currency: 'USD' },
			source: { source: 'manual' },
			paymentMethod: 'check',
			checkId: check.id,
			tags: ['Garden']
		}
	}
	return { db, beginTransaction, writes, transactions, check, ledger }
}
it('persists Check, ledger and tags through real Jazz receipts with one transaction per operation', async () => {
	const f = await fixture()
	const check = createActor(createCheckCreationMachine(f), { input: f.check }).start()
	cleanups.add(() => check.stop())
	expect(await toPromise(check)).toEqual({
		outcome: 'succeeded',
		checkId: f.check.id,
		settlement: 'locallyPersisted'
	})
	const first = f.writes[0]
	if (!first) throw new Error('Missing native Check receipt')
	await first.wait({ tier: 'global' })
	const ledger = createActor(createIndependentTransactionPersistenceMachine(f), {
		input: f.ledger
	}).start()
	cleanups.add(() => ledger.stop())
	expect(await toPromise(ledger)).toEqual({
		outcome: 'succeeded',
		transactionId: f.ledger.transactionId,
		settlement: 'locallyPersisted'
	})
	const second = f.writes[1]
	if (!second) throw new Error('Missing native ledger receipt')
	await second.wait({ tier: 'global' })
	expect(await f.db.one(app.checks.where({ id: f.check.id }), { tier: 'remote' })).toMatchObject({
		accountId: f.check.values.accountId,
		checkNumber: '101'
	})
	const row = await f.db.one(
		app.transactions.where({ id: f.ledger.transactionId }).include({ tags: { tag: true } }),
		{ tier: 'remote' }
	)
	expect(row).toMatchObject({
		amountMinor: 1234,
		checkId: f.check.id,
		tags: [{ tag: { name: 'Garden' } }]
	})
	expect(f.beginTransaction).toHaveBeenCalledTimes(2)
	expect(f.writes).toHaveLength(2)
})
it('drains native edit reads after invalidation before issuing tag reads or mutations', async () => {
	const f = await fixture(),
		entered = Promise.withResolvers<void>(),
		release = Promise.withResolvers<void>()
	cleanups.add(() => release.resolve())
	const observed = vi.fn(),
		rollback = vi.fn()
	f.beginTransaction.mockImplementation(() => {
		const tx = f.db.beginTransaction(),
			all = tx.all.bind(tx)
		async function read<T>(query: QueryBuilder<T>, options?: QueryOptions) {
			observed()
			const rows = await all(query, options)
			entered.resolve()
			await release.promise
			return rows
		}
		vi.spyOn(tx, 'all').mockImplementation(read)
		const nativeRollback = tx.rollback.bind(tx)
		vi.spyOn(tx, 'rollback').mockImplementation(() => {
			rollback()
			return nativeRollback()
		})
		f.transactions.push(tx)
		return tx
	})
	const actor = createActor(createIndependentTransactionPersistenceMachine(f), {
		input: { ...f.ledger, mode: 'edit' }
	}).start()
	cleanups.add(() => actor.stop())
	await entered.promise
	actor.send({ type: 'INVALIDATE' })
	expect(actor.getSnapshot().status).toBe('active')
	expect(rollback).not.toHaveBeenCalled()
	release.resolve()
	expect(await toPromise(actor)).toMatchObject({ outcome: 'scopeChanged', settlement: 'rejected' })
	expect(observed).toHaveBeenCalledTimes(4)
	expect(rollback).toHaveBeenCalledOnce()
	expect(f.writes).toHaveLength(0)
})
it('reports an unknown receipt without replay even when the native Check write actually persisted', async () => {
	const f = await fixture((write) => {
		const wait = write.wait.bind(write)
		vi.spyOn(write, 'wait').mockImplementation(async (options) => {
			await wait(options)
			if (options?.tier === 'local') throw new Error('Synthetic lost local acknowledgment')
		})
	})
	const actor = createActor(createCheckCreationMachine(f), { input: f.check }).start()
	cleanups.add(() => actor.stop())
	expect(await toPromise(actor)).toEqual({
		outcome: 'failed',
		checkId: f.check.id,
		settlement: 'unknown'
	})
	const write = f.writes[0]
	if (!write) throw new Error('Missing issued native receipt')
	await write.wait({ tier: 'global' })
	expect(await f.db.one(app.checks.where({ id: f.check.id }), { tier: 'remote' })).toMatchObject({
		checkNumber: '101'
	})
	expect(f.beginTransaction).toHaveBeenCalledOnce()
	expect(f.writes).toHaveLength(1)
})
