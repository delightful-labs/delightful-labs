import { createActor, toPromise, waitFor } from 'xstate'
import { expect, it, vi } from 'vitest'
import { nativeSessionFixture } from '../../web/src/lib/machines/runtime/session.test-support.js'
import { accountCloseMachine } from './account-close-machine.js'

it('keeps the store open until acquisition and SDK close settle, then waits for store close', async () => {
	const acquisition = Promise.withResolvers<void>(),
		sdkClose = Promise.withResolvers<void>(),
		storeClose = Promise.withResolvers<void>()
	const native = nativeSessionFixture(undefined, { acquisition: acquisition.promise })
	native.close.mockImplementation(() => sdkClose.promise)
	const closeStore = vi.fn(() => storeClose.promise)
	const actor = createActor(accountCloseMachine, { input: { session: native.session, closeStore } })
	native.owner.start()
	actor.start()
	try {
		expect(closeStore).not.toHaveBeenCalled()
		acquisition.resolve()
		await vi.waitFor(() => expect(native.close).toHaveBeenCalledOnce())
		expect(closeStore).not.toHaveBeenCalled()
		sdkClose.resolve()
		await waitFor(actor, (snapshot) => snapshot.matches('store'))
		expect(closeStore).toHaveBeenCalledOnce()
		expect(actor.getSnapshot().status).toBe('active')
		storeClose.resolve()
		expect(await toPromise(actor)).toEqual({ outcome: 'closed' })
	} finally {
		acquisition.resolve()
		sdkClose.resolve()
		storeClose.resolve()
		actor.stop()
		native.owner.stop()
	}
})

it.each(['session', 'store'])('refuses clean closure after %s close fails', async (failure) => {
	const native = nativeSessionFixture()
	const closeStore = vi.fn(async () => {
		if (failure === 'store') throw new Error('Test store close failure')
	})
	if (failure === 'session') native.close.mockRejectedValue(new Error('Test SDK close failure'))
	const actor = createActor(accountCloseMachine, { input: { session: native.session, closeStore } })
	native.owner.start()
	actor.start()
	try {
		expect(await toPromise(actor)).toEqual({ outcome: 'failed' })
		expect(closeStore).toHaveBeenCalledTimes(failure === 'session' ? 0 : 1)
	} finally {
		actor.stop()
		native.owner.stop()
	}
})
