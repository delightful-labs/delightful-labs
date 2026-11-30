import { afterEach, expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import {
	issuedWriteSettlement,
	issuedWriteError,
	issuedWriteSucceeded
} from './issued-write-settlement.js'
import * as native from './native-custody.js'

const cleanups = new Set<() => void>()
afterEach(() => {
	for (const cleanup of cleanups) cleanup()
	cleanups.clear()
	vi.restoreAllMocks()
})
function fixture() {
	const identification = Promise.withResolvers<string>(),
		local = Promise.withResolvers<void>()
	const wait = vi.fn(() => local.promise),
		report = vi.fn((_id: string) => {})
	const write = { txId: identification.promise, wait },
		owner = {}
	const retained = vi.spyOn(native, 'retainFinanceIssuedWrite')
	const actor = createActor(issuedWriteSettlement, { input: { owner, write, report } })
	cleanups.add(() => actor.stop())
	return { actor, identification, local, wait, report, retained, write, owner }
}
for (const metadata of ['tracked', 'identification', 'tracking'])
	for (const durability of ['persisted', 'failed'])
		for (const interrupt of ['CANCEL', 'SHUTDOWN'] satisfies ('CANCEL' | 'SHUTDOWN')[])
			it(`${metadata}/${durability} drains the exact receipt after ${interrupt}`, async () => {
				const f = fixture(),
					trackingError = new Error('metadata failed'),
					localError = new Error('local wait failed')
				if (metadata === 'tracking')
					f.report.mockImplementation(() => {
						throw trackingError
					})
				f.actor.start()
				f.actor.send({ type: interrupt })
				expect(f.wait).not.toHaveBeenCalled()
				if (metadata === 'identification') f.identification.reject(trackingError)
				else f.identification.resolve('exact-issued-write')
				await vi.waitFor(() => expect(f.wait).toHaveBeenCalledExactlyOnceWith({ tier: 'local' }))
				expect(f.actor.getSnapshot().status).toBe('active')
				if (durability === 'persisted') f.local.resolve()
				else f.local.reject(localError)
				const result = await toPromise(f.actor)
				if (metadata === 'tracked')
					expect(result.tracking).toEqual({ kind: 'tracked', transactionId: 'exact-issued-write' })
				else
					expect(result.tracking).toEqual({ kind: 'failed', phase: metadata, error: trackingError })
				expect(result.settlement).toEqual(
					durability === 'persisted'
						? { kind: 'locallyPersisted' }
						: { kind: 'unresolved', error: localError }
				)
				expect(f.report).toHaveBeenCalledTimes(metadata === 'identification' ? 0 : 1)
				expect(f.wait).toHaveBeenCalledOnce()
				expect(issuedWriteSucceeded(result)).toBe(
					metadata === 'tracked' && durability === 'persisted'
				)
				expect(f.retained).toHaveBeenCalledTimes(issuedWriteSucceeded(result) ? 0 : 1)
				if (metadata !== 'tracked' && durability === 'failed') {
					expect(issuedWriteError(result)).toBeInstanceOf(AggregateError)
					expect(issuedWriteError(result)).toMatchObject({ errors: [trackingError, localError] })
				} else
					expect(issuedWriteError(result)).toBe(
						metadata !== 'tracked'
							? trackingError
							: durability === 'failed'
								? localError
								: undefined
					)
			})
it('preserves tracking-before-wait order for successful metadata', async () => {
	const f = fixture(),
		trace: string[] = []
	f.report.mockImplementation(() => {
		trace.push('tracked')
	})
	f.wait.mockImplementation(() => {
		trace.push('wait')
		return f.local.promise
	})
	f.actor.start()
	f.identification.resolve('one-write')
	await vi.waitFor(() => expect(f.wait).toHaveBeenCalledOnce())
	expect(trace).toEqual(['tracked', 'wait'])
	f.local.resolve()
	expect(issuedWriteSucceeded(await toPromise(f.actor))).toBe(true)
	expect(f.retained).not.toHaveBeenCalled()
})
it('hands off the exact handle and pending identification on forced stop without starting another observation', async () => {
	const f = fixture()
	f.actor.start()
	f.actor.stop()
	expect(f.retained).toHaveBeenCalledOnce()
	const receipt = f.retained.mock.calls[0]?.[1]
	expect(receipt?.write).toBe(f.write)
	expect(receipt?.identification).toBe(f.identification.promise)
	expect(receipt?.local).toBeUndefined()
	f.identification.resolve('late-id')
	await expect(receipt?.identification).resolves.toBe('late-id')
	expect(f.report).not.toHaveBeenCalled()
	expect(f.wait).not.toHaveBeenCalled()
})
it('hands off the exact in-flight persistence promise on forced stop', async () => {
	const f = fixture()
	f.actor.start()
	f.identification.resolve('one-write')
	await vi.waitFor(() => expect(f.wait).toHaveBeenCalledOnce())
	f.actor.stop()
	expect(f.retained).toHaveBeenCalledOnce()
	const receipt = f.retained.mock.calls[0]?.[1]
	expect(receipt?.write).toBe(f.write)
	expect(receipt?.local).toBe(f.local.promise)
	f.local.resolve()
	await expect(receipt?.local).resolves.toBeUndefined()
	expect(f.wait).toHaveBeenCalledOnce()
	expect(f.report).toHaveBeenCalledOnce()
})
