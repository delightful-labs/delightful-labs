import { afterEach, expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createPolicyTestApp, type PolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { app } from '#lib/queries.js'
import permissions from '#lib/jazz.permissions.json' with { type: 'json' }
import { issuedWriteSettlement } from './issued-write-settlement.js'
import * as native from './native-custody.js'

let authority: PolicyTestApp | undefined
const cleanups = new Set<() => void>()
afterEach(async () => {
	for (const cleanup of cleanups) cleanup()
	cleanups.clear()
	vi.restoreAllMocks()
	await authority?.shutdown()
	authority = undefined
})
async function fixture() {
	authority = await createPolicyTestApp(app, permissions, expect)
	const session = {
		user_id: 'native-issued-write-owner',
		authMode: 'device-account',
		claims: {}
	} satisfies PolicyTestSession
	const ownerId = authority.accountFor(session),
		organizationId = crypto.randomUUID()
	await authority.seed((db) =>
		db.insert(
			app.organizations,
			{ ownerId, name: 'Issued write fixture', kind: 'personal', defaultCurrency: 'USD' },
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
	const db = authority.as(session),
		insert = vi.spyOn(db, 'insert'),
		id = crypto.randomUUID()
	const write = db.insert(
		app.accounts,
		{ organizationId, name: 'One native account', kind: 'cash', currency: 'USD' },
		{ id }
	)
	return { db, insert, id, write }
}
it('observes actual local durability despite a failed tracking callback without reissuing the native write', async () => {
	const f = await fixture(),
		trackingError = new Error('Synthetic tracking failure')
	const report = vi.fn(() => {
			throw trackingError
		}),
		retained = vi.spyOn(native, 'retainFinanceIssuedWrite')
	const actor = createActor(issuedWriteSettlement, {
		input: { owner: f.db, write: f.write, report }
	}).start()
	cleanups.add(() => actor.stop())
	const result = await toPromise(actor)
	expect(result).toEqual({
		tracking: { kind: 'failed', phase: 'tracking', error: trackingError },
		settlement: { kind: 'locallyPersisted' }
	})
	expect(report).toHaveBeenCalledExactlyOnceWith(await f.write.txId)
	expect(retained).toHaveBeenCalledOnce()
	expect(retained.mock.calls[0]?.[1].write).toBe(f.write)
	await f.write.wait({ tier: 'global' })
	expect(await f.db.one(app.accounts.where({ id: f.id }), { tier: 'remote' })).toMatchObject({
		name: 'One native account'
	})
	expect(f.insert).toHaveBeenCalledOnce()
})
it('keeps a lost local acknowledgement unresolved even when that exact native handle later confirms acceptance', async () => {
	const f = await fixture(),
		error = new Error('Synthetic lost local acknowledgement')
	const wait = f.write.wait.bind(f.write)
	vi.spyOn(f.write, 'wait').mockImplementation(async (options) => {
		const value = await wait(options)
		if (options.tier === 'local') throw error
		return value
	})
	const report = vi.fn((_id: string) => {}),
		retained = vi.spyOn(native, 'retainFinanceIssuedWrite')
	const actor = createActor(issuedWriteSettlement, {
		input: { owner: f.db, write: f.write, report }
	}).start()
	cleanups.add(() => actor.stop())
	const result = await toPromise(actor)
	expect(result).toEqual({
		tracking: { kind: 'tracked', transactionId: await f.write.txId },
		settlement: { kind: 'unresolved', error }
	})
	expect(retained).toHaveBeenCalledOnce()
	expect(retained.mock.calls[0]?.[1].write).toBe(f.write)
	await f.write.wait({ tier: 'global' })
	expect(await f.db.one(app.accounts.where({ id: f.id }), { tier: 'remote' })).toMatchObject({
		name: 'One native account'
	})
	expect(f.insert).toHaveBeenCalledOnce()
	expect(report).toHaveBeenCalledOnce()
})
