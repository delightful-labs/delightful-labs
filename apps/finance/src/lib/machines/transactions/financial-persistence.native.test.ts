import { createTagManagementPersistence } from '../management/tag-persistence.js'
import { afterEach, expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { testApp, type PolicyTestApp } from 'jazz-tools/testing'
import schemaFile from '../../jazz.app.json' with { type: 'json' }
import { createFinancePolicyFixture } from '../../../../tests/fixtures/finance-policy.js'
import type { QueryBuilder, QueryOptions } from 'jazz-tools/backend'
import { app } from '#lib/queries.js'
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
	const seeded = await createFinancePolicyFixture('financial-persistence-owner')
	authority = seeded.authority
	const { db, organizationId, accountId, categoryId } = seeded
	const writes: ReturnType<FinanceTransaction['commit']>[] = [],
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
	const tagId = crypto.randomUUID()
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
			tags: [tagId],
			newTags: [{ id: tagId, name: 'Garden' }]
		}
	}
	return { db, authority: seeded.authority, beginTransaction, writes, transactions, check, ledger }
}
it('persists Check, ledger and tag management through the native workflows', async () => {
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

	const membership = await f.db.one(
		app.organizationMembers.where({ organizationId: f.ledger.values.organizationId })
	)
	if (!membership) throw new Error('Missing native membership')
	const scope = {
		identityId: membership.userId,
		organizationId: membership.organizationId,
		binding: f.db
	}
	const tagId = f.ledger.values.tags?.[0]
	if (!tagId) throw new Error('Missing native tag')
	const machine = createTagManagementPersistence(f, () => true)
	const change = async (action: 'rename' | 'archive' | 'restore', name?: string) => {
		const result = await toPromise(
			createActor(machine, {
				input: {
					request: {
						id: 1,
						scope,
						scopeRevision: 1,
						values: {
							organizationId: membership.organizationId,
							tagId,
							action,
							...(name === undefined ? {} : { name })
						}
					},
					observation: {
						revision: 1,
						facts: {
							...scope,
							accounts: [],
							accountCategories: [],
							accountTags: [],
							grants: [],
							membership,
							sessionReady: true,
							loading: false,
							failed: false,
							categories: [],
							tags: []
						}
					}
				}
			}).start()
		)
		expect(result).toMatchObject({ outcome: 'succeeded', settlement: 'locallyPersisted' })
		await Promise.all(f.writes.map((write) => write.wait({ tier: 'global' })))
	}
	const beforeManagement = await f.db.one(app.transactions.where({ id: f.ledger.transactionId }))
	await change('rename', 'Travel')
	expect(await f.db.one(app.tags.where({ id: tagId }))).toMatchObject({ name: 'Travel' })
	await change('archive')
	expect(await f.db.one(app.tags.where({ id: tagId }))).toMatchObject({
		archivedAt: expect.any(Date)
	})
	await change('restore')
	expect(await f.db.one(app.tags.where({ id: tagId }))).toMatchObject({ archivedAt: null })
	await expect(f.db.delete(app.tags, tagId).wait({ tier: 'global' })).rejects.toThrow()
	expect(await f.db.one(app.tags.where({ id: tagId }))).toMatchObject({
		name: 'Travel',
		archivedAt: null
	})
	expect(
		await f.db.all(app.transactionTags.where({ transactionId: f.ledger.transactionId }))
	).toHaveLength(1)
	expect(await f.db.one(app.transactions.where({ id: f.ledger.transactionId }))).toEqual(
		beforeManagement
	)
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

it('reads existing-schema assignments as selected without changing IDs or long historical names', async () => {
	const f = await fixture()
	const previous = testApp(schemaFile.history.a891af7b5bc8)
	const tagId = crypto.randomUUID(),
		linkId = crypto.randomUUID(),
		name = 'a'.repeat(80)
	const values = f.ledger.values
	await f.db
		.insert(
			previous.tags,
			{
				organizationId: values.organizationId,
				kind: 'expense',
				name,
				categoryId: null,
				archivedAt: null
			},
			{ id: tagId }
		)
		.wait({ tier: 'global' })
	await f.db
		.insert(
			app.transactions,
			{
				organizationId: values.organizationId,
				accountId: values.accountId,
				categoryId: values.categoryId,
				kind: 'expense',
				amountMinor: 100,
				currency: 'USD',
				bookedOn: '2026-12-12',
				source: 'manual'
			},
			{ id: f.ledger.transactionId }
		)
		.wait({ tier: 'global' })
	await f.authority.seed((db) => {
		const tx = db.beginTransaction()
		tx.insert(
			previous.transactionTags,
			{ organizationId: values.organizationId, transactionId: f.ledger.transactionId, tagId },
			{ id: linkId }
		)
		tx.insert(app.accountTags, {
			organizationId: values.organizationId,
			accountId: values.accountId,
			tagId
		})
		return tx.commit()
	})
	expect(await f.db.one(app.transactionTags.where({ id: linkId }))).toMatchObject({
		tagId,
		assigned: true
	})
	const actor = createActor(createIndependentTransactionPersistenceMachine(f), {
		input: {
			...f.ledger,
			mode: 'edit',
			values: { ...values, paymentMethod: null, checkId: null, tags: [tagId], newTags: [] }
		}
	}).start()
	expect(await toPromise(actor)).toMatchObject({ outcome: 'succeeded' })
	await Promise.all(f.writes.map((write) => write.wait({ tier: 'global' })))
	expect(await f.db.one(app.tags.where({ id: tagId }))).toMatchObject({ id: tagId, name })
	expect(
		await f.db.all(app.transactionTags.where({ transactionId: f.ledger.transactionId }))
	).toEqual([expect.objectContaining({ id: linkId, tagId, assigned: true })])
})
