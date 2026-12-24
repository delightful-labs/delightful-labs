import { describe, expect, it, vi } from 'vitest'
import { toPromise } from 'xstate'
import { fixture, input } from '../transactions/check-create-persistence.test-support.js'

// Exercise the shared Finance adapter through one real domain consumer.
// Other consumers retain their domain writes, validation and result-mapping checks.
describe('Finance persistence lifecycle (Check consumer)', () => {
	it('handles transaction acquisition failure without attempting rollback', async () => {
		const f = fixture()
		f.beginTransaction.mockImplementation(() => {
			throw new Error('open failed')
		})
		await expect(toPromise(f.start())).resolves.toEqual({
			outcome: 'failed',
			checkId: input.id,
			settlement: 'notStarted'
		})
		expect(f.rollback).not.toHaveBeenCalled()
	})

	it('rolls back a staging failure and waits for cleanup', async () => {
		const f = fixture()
		const cleaned = Promise.withResolvers<boolean>()
		f.insert.mockImplementation(() => {
			throw new Error('stage failed')
		})
		f.rollback.mockReturnValue(cleaned.promise)
		const actor = f.start()
		await vi.waitFor(() => expect(f.rollback).toHaveBeenCalledOnce())
		expect(actor.getSnapshot().status).toBe('active')
		expect(f.commit).not.toHaveBeenCalled()
		cleaned.resolve(true)
		await expect(toPromise(actor)).resolves.toEqual({
			outcome: 'failed',
			checkId: input.id,
			settlement: 'rejected'
		})
	})

	it.each(['commit', 'settle'] satisfies ('commit' | 'settle')[])(
		'keeps %s failure uncertain even when local rollback returns true',
		async (failure) => {
			const f = fixture()
			if (failure === 'commit')
				f.commit.mockImplementation(() => {
					throw new Error('commit failed')
				})
			else f.wait.mockRejectedValue(new Error('settlement failed'))
			await expect(toPromise(f.start())).resolves.toEqual({
				outcome: 'failed',
				checkId: input.id,
				settlement: 'unknown'
			})
			expect(f.rollback).toHaveBeenCalledTimes(1)
			expect(f.beginTransaction).toHaveBeenCalledTimes(1)
			expect(f.insert).toHaveBeenCalledTimes(1)
		}
	)

	it.each(['false', 'reject'])(
		'reports unknown settlement when rollback cannot confirm cleanup (%s)',
		async (failure) => {
			const f = fixture()
			f.insert.mockImplementation(() => {
				throw new Error('stage failed')
			})
			if (failure === 'false') f.rollback.mockResolvedValue(false)
			else f.rollback.mockRejectedValue(new Error('rollback failed'))
			await expect(toPromise(f.start())).resolves.toMatchObject({
				outcome: 'failed',
				settlement: 'unknown'
			})
		}
	)
})

describe('Check creation interruptions', () => {
	it('cancels before persistence without opening a transaction', async () => {
		const f = fixture()
		const actor = f.start()
		actor.send({ type: 'CANCEL' })
		await expect(toPromise(actor)).resolves.toEqual({
			outcome: 'cancelled',
			checkId: input.id,
			settlement: 'notStarted'
		})
		expect(f.beginTransaction).not.toHaveBeenCalled()
	})

	it('drains acquisition but stages nothing when scope changes before staging', async () => {
		const f = fixture()
		const actor = f.start()
		f.beginTransaction.mockImplementation(() => {
			actor.send({ type: 'INVALIDATE' })
			return f.tx
		})
		await expect(toPromise(actor)).resolves.toMatchObject({
			outcome: 'scopeChanged',
			settlement: 'rejected'
		})
		expect(f.insert).not.toHaveBeenCalled()
		expect(f.rollback).toHaveBeenCalledTimes(1)
	})

	it('rolls back after an issued stage settles instead of committing on cancellation', async () => {
		const f = fixture()
		const actor = f.start()
		f.insert.mockImplementation(() => {
			actor.send({ type: 'CANCEL' })
		})
		await expect(toPromise(actor)).resolves.toMatchObject({
			outcome: 'cancelled',
			settlement: 'rejected'
		})
		expect(f.commit).not.toHaveBeenCalled()
		expect(f.rollback).toHaveBeenCalledTimes(1)
	})

	it.each([
		{ type: 'CANCEL', outcome: 'cancelled' },
		{ type: 'INVALIDATE', outcome: 'scopeChanged' },
		{ type: 'SHUTDOWN', outcome: 'closed' }
	] satisfies { type: 'CANCEL' | 'INVALIDATE' | 'SHUTDOWN'; outcome: string }[])(
		'drains local settlement after $type and retains the persisted Check result',
		async ({ type, outcome }) => {
			const f = fixture()
			const settled = Promise.withResolvers<void>()
			f.wait.mockReturnValue(settled.promise)
			const actor = f.start()
			await vi.waitFor(() => expect(f.wait).toHaveBeenCalledOnce())
			actor.send({ type })
			expect(actor.getSnapshot().status).toBe('active')
			settled.resolve()
			await expect(toPromise(actor)).resolves.toEqual({
				outcome,
				checkId: input.id,
				settlement: 'locallyPersisted'
			})
			expect(f.rollback).not.toHaveBeenCalled()
		}
	)

	it('preserves shutdown over late invalidation, cancellation, and write failure', async () => {
		const f = fixture()
		const settled = Promise.withResolvers<void>()
		f.wait.mockReturnValue(settled.promise)
		const actor = f.start()
		await vi.waitFor(() => expect(f.wait).toHaveBeenCalledOnce())
		actor.send({ type: 'CANCEL' })
		actor.send({ type: 'INVALIDATE' })
		actor.send({ type: 'SHUTDOWN' })
		actor.send({ type: 'INVALIDATE' })
		actor.send({ type: 'CANCEL' })
		settled.reject(new Error('late failure'))
		await expect(toPromise(actor)).resolves.toEqual({
			outcome: 'closed',
			checkId: input.id,
			settlement: 'unknown'
		})
	})
})
