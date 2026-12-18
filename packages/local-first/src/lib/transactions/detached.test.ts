import { expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { detachedTransactionCloseAdmission, retainDetachedTransaction } from './detached.js'

it('refuses clean closure after handoff even when native calls later settle', async () => {
	const admission = () => toPromise(createActor(detachedTransactionCloseAdmission).start())
	expect(await admission()).toBe(true)
	const rollback = vi.fn(async () => true)
	const acquisition = Promise.withResolvers<{ rollback: typeof rollback }>()
	const pending = Promise.withResolvers<void>()
	const commit = Promise.withResolvers<void>()
	retainDetachedTransaction({
		acquisition: acquisition.promise,
		pending: pending.promise,
		commit: commit.promise
	})
	expect(await admission()).toBe(false)
	acquisition.resolve({ rollback })
	pending.resolve()
	commit.resolve()
	await Promise.all([acquisition.promise, pending.promise, commit.promise])
	expect(await admission()).toBe(false)
	expect(rollback).not.toHaveBeenCalled()
})
