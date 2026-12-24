import { afterEach, expect, it, vi } from 'vitest'
import { waitFor, SimulatedClock } from 'xstate'
import { realmCloseFixture as fixture } from './realm-close.test-support.js'
import { selectRealmCloseStage } from './realm-close.js'
import { retainDetachedTransaction } from '../../transactions/detached.js'

const roots = new Set<ReturnType<typeof fixture>>()
afterEach(() => {
	for (const root of roots) root.stop()
	roots.clear()
})
function start(acquisition?: Promise<void>, options?: Parameters<typeof fixture>[1]) {
	const f = fixture(acquisition, options)
	roots.add(f)
	f.start()
	return f
}
it('awaits session, store and the exact broker receipt in order', async () => {
	const f = fixture()
	roots.add(f)
	const session = Promise.withResolvers<void>(),
		store = Promise.withResolvers<void>(),
		broker = Promise.withResolvers<typeof f.identity>()
	f.close.mockImplementation(() => session.promise)
	f.closeStore.mockImplementation(() => store.promise)
	f.closeBroker.mockImplementation(() => broker.promise)
	f.start()
	await vi.waitFor(() => expect(f.close).toHaveBeenCalledOnce())
	expect(f.closeStore).not.toHaveBeenCalled()
	session.resolve()
	await vi.waitFor(() => expect(f.closeStore).toHaveBeenCalledOnce())
	expect(f.closeBroker).not.toHaveBeenCalled()
	store.resolve()
	await vi.waitFor(() => expect(f.closeBroker).toHaveBeenCalledOnce())
	expect(f.actor.getSnapshot().output).toBeUndefined()
	broker.resolve(f.identity)
	await waitFor(f.actor, (s) => s.status === 'done')
	expect(f.actor.getSnapshot().output).toEqual({ outcome: 'closed', issue: undefined })
})
it.each(['session', 'store', 'broker', 'receipt'])(
	'refuses clean closure after %s failure',
	async (fault) => {
		const f = fixture()
		roots.add(f)
		if (fault === 'session') f.close.mockRejectedValueOnce(new Error('native close failed'))
		if (fault === 'store') f.closeStore.mockRejectedValueOnce(new Error('native store failed'))
		if (fault === 'broker') f.closeBroker.mockRejectedValueOnce(new Error('native broker failed'))
		if (fault === 'receipt')
			f.closeBroker.mockResolvedValueOnce({ scope: 'other', requestId: 'stale' })
		f.start()
		await waitFor(f.actor, (s) => s.status === 'done')
		expect(f.actor.getSnapshot().output?.outcome).toBe('failed')
		if (fault === 'session') expect(f.closeStore).not.toHaveBeenCalled()
		if (fault === 'store') expect(f.closeBroker).not.toHaveBeenCalled()
	}
)
it('retains late acquisition across deadline feedback', async () => {
	const acquisition = Promise.withResolvers<void>(),
		clock = new SimulatedClock()
	const f = start(acquisition.promise, { clock, closePolicy: { acquisitionMs: 5 } })
	await waitFor(f.actor, (s) => selectRealmCloseStage(s) === 'acquisition')
	clock.increment(5)
	expect(f.actor.getSnapshot().context.issue).toEqual({ stage: 'acquisition', reason: 'overdue' })
	expect(f.close).not.toHaveBeenCalled()
	expect(f.actor.getSnapshot().output).toBeUndefined()
	acquisition.resolve()
	await waitFor(f.actor, (s) => s.status === 'done')
	expect(f.close).toHaveBeenCalledOnce()
})
it('custody blocks every native close even after pending work settles', async () => {
	const pending = Promise.withResolvers<void>()
	retainDetachedTransaction({
		acquisition: Promise.resolve({}),
		pending: pending.promise,
		commit: undefined
	})
	pending.resolve()
	const f = start()
	await waitFor(f.actor, (s) => s.status === 'done')
	expect(f.actor.getSnapshot().output).toEqual({
		outcome: 'failed',
		issue: { stage: 'application', reason: 'custody' }
	})
	expect(f.close).not.toHaveBeenCalled()
	expect(f.closeStore).not.toHaveBeenCalled()
	expect(f.closeBroker).not.toHaveBeenCalled()
})
