import { describe, expect, it, vi } from 'vitest'
import { createActor, toPromise, waitFor } from 'xstate'
import { createWorkspaceDeletionTransaction } from './deletion.js'
import type { WorkspaceTransactionCapability } from '../../contracts/workspace-transaction.js'

type Capability = WorkspaceTransactionCapability<
	string,
	object,
	{ allowed: boolean },
	string,
	object,
	'confirmed'
>
function fixture(readTimeoutMs?: number, prepare?: Capability['prepare']) {
	const capability = {
		readTimeoutMs,
		...(prepare ? { prepare } : {}),
		open: vi.fn<Capability['open']>(() => Object.freeze({})),
		read: vi.fn<Capability['read']>(() => ({ allowed: true })),
		assess: vi.fn<Capability['assess']>((records) =>
			records.allowed ? { outcome: 'eligible' } : { outcome: 'blocked', reason: 'permissionDenied' }
		),
		mark: vi.fn<Capability['stage']>(() => 'workspace'),
		stage: vi.fn<Capability['stage']>(() => 'workspace'),
		commit: vi.fn<Capability['commit']>(() => Object.freeze({})),
		persist: vi.fn<Capability['persist']>(() => undefined),
		rollback: vi.fn<Capability['rollback']>(() => true),
		retainDetached: vi.fn<Capability['retainDetached']>()
	}
	const actor = createActor(createWorkspaceDeletionTransaction(capability), {
		input: {
			request: { operationId: 'delete-1', workspaceId: 'workspace', scope: 'identity-and-binding' }
		}
	})
	return { capability, actor }
}

describe('shared workspace deletion', () => {
	it('confirms intent before opening a separate deletion transaction', async () => {
		const { actor, capability } = fixture()
		actor.start()
		try {
			const output = await toPromise(actor)
			expect(output).toMatchObject({
				intent: 'confirmed',
				result: { outcome: 'succeeded', settlement: { kind: 'confirmed', workspace: 'workspace' } }
			})
			expect(capability.open).toHaveBeenCalledTimes(2)
			expect(capability.mark).toHaveBeenCalledOnce()
			expect(capability.stage).toHaveBeenCalledOnce()
			expect(capability.persist).toHaveBeenCalledTimes(2)
			expect(capability.rollback).not.toHaveBeenCalled()
		} finally {
			actor.stop()
		}
	})
	it('refuses access before recording intent or deleting data', async () => {
		const { actor, capability } = fixture()
		capability.read.mockReturnValue({ allowed: false })
		actor.start()
		try {
			expect(await toPromise(actor)).toMatchObject({
				intent: 'notStarted',
				result: {
					outcome: 'blocked',
					reason: 'permissionDenied',
					settlement: { kind: 'notStarted' }
				}
			})
			expect(capability.mark).not.toHaveBeenCalled()
			expect(capability.stage).not.toHaveBeenCalled()
			expect(capability.rollback).toHaveBeenCalledOnce()
		} finally {
			actor.stop()
		}
	})
	it('drains an issued intent on shutdown without starting deletion', async () => {
		const { actor, capability } = fixture(),
			pending = Promise.withResolvers<void>()
		capability.persist.mockReturnValueOnce(pending.promise)
		actor.start()
		try {
			await vi.waitFor(() => expect(capability.persist).toHaveBeenCalledOnce())
			actor.send({ type: 'SHUTDOWN' })
			expect(actor.getSnapshot().status).toBe('active')
			pending.resolve()
			expect(await toPromise(actor)).toMatchObject({
				intent: 'confirmed',
				result: { outcome: 'closed', settlement: { kind: 'notStarted' } }
			})
			expect(capability.stage).not.toHaveBeenCalled()
		} finally {
			pending.resolve()
			actor.stop()
		}
	})
	it('preserves uncertain intent without claiming deletion or beginning another transaction', async () => {
		const { actor, capability } = fixture()
		capability.persist.mockRejectedValueOnce(new Error('Lost authority response'))
		actor.start()
		try {
			expect(await toPromise(actor)).toMatchObject({
				intent: 'unresolved',
				result: { outcome: 'failed', settlement: { kind: 'notStarted' } }
			})
			expect(capability.stage).not.toHaveBeenCalled()
			expect(capability.retainDetached).toHaveBeenCalledOnce()
			expect(capability.rollback).not.toHaveBeenCalled()
		} finally {
			actor.stop()
		}
	})
	it('reassesses authorization after intent has settled', async () => {
		const { actor, capability } = fixture()
		capability.read.mockReturnValueOnce({ allowed: true }).mockReturnValueOnce({ allowed: false })
		actor.start()
		try {
			expect(await toPromise(actor)).toMatchObject({
				intent: 'confirmed',
				result: { outcome: 'blocked', settlement: { kind: 'notStarted' } }
			})
			expect(capability.stage).not.toHaveBeenCalled()
		} finally {
			actor.stop()
		}
	})
	it('does not claim rollback when cancellation follows an issued deletion', async () => {
		const { actor, capability } = fixture(),
			pending = Promise.withResolvers<void>()
		capability.persist.mockReturnValueOnce(undefined).mockReturnValueOnce(pending.promise)
		actor.start()
		try {
			await waitFor(actor, (snapshot) => snapshot.matches('running'))
			await vi.waitFor(() => expect(capability.persist).toHaveBeenCalledTimes(2))
			actor.send({ type: 'CANCEL' })
			pending.resolve()
			expect(await toPromise(actor)).toMatchObject({
				intent: 'confirmed',
				result: { outcome: 'cancelled', settlement: { kind: 'confirmed' } }
			})
			expect(capability.rollback).not.toHaveBeenCalled()
		} finally {
			pending.resolve()
			actor.stop()
		}
	})
	it('rolls back a read that never answers before any deletion intent is staged', async () => {
		vi.useFakeTimers()
		const { actor, capability } = fixture(20),
			pending = Promise.withResolvers<{ allowed: boolean }>()
		capability.read.mockReturnValue(pending.promise)
		actor.start()
		try {
			await vi.advanceTimersByTimeAsync(20)
			expect(await toPromise(actor)).toMatchObject({
				intent: 'notStarted',
				result: { outcome: 'failed', settlement: { kind: 'notStarted' } }
			})
			expect(capability.mark).not.toHaveBeenCalled()
			expect(capability.stage).not.toHaveBeenCalled()
			expect(capability.rollback).toHaveBeenCalledOnce()
		} finally {
			pending.resolve({ allowed: true })
			actor.stop()
			vi.useRealTimers()
		}
	})
	it('loads authority scopes before acquiring either transaction', async () => {
		const first = Promise.withResolvers<void>(),
			second = Promise.withResolvers<void>()
		const prepare = vi
			.fn<NonNullable<Capability['prepare']>>()
			.mockReturnValueOnce(first.promise)
			.mockReturnValueOnce(second.promise)
		const { actor, capability } = fixture(undefined, prepare)
		actor.start()
		try {
			await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce())
			expect(capability.open).not.toHaveBeenCalled()
			first.resolve()
			await vi.waitFor(() => expect(prepare).toHaveBeenCalledTimes(2))
			expect(capability.open).toHaveBeenCalledOnce()
			expect(capability.stage).not.toHaveBeenCalled()
			second.resolve()
			expect(await toPromise(actor)).toMatchObject({
				intent: 'confirmed',
				result: { outcome: 'succeeded' }
			})
			expect(capability.open).toHaveBeenCalledTimes(2)
		} finally {
			first.resolve()
			second.resolve()
			actor.stop()
		}
	})
	it('fails before acquisition when authority loading is refused', async () => {
		const { actor, capability } = fixture(undefined, () =>
			Promise.reject(new Error('Authority unavailable'))
		)
		actor.start()
		try {
			expect(await toPromise(actor)).toMatchObject({
				intent: 'notStarted',
				result: { outcome: 'failed', settlement: { kind: 'notStarted' } }
			})
			expect(capability.open).not.toHaveBeenCalled()
			expect(capability.mark).not.toHaveBeenCalled()
			expect(capability.rollback).not.toHaveBeenCalled()
		} finally {
			actor.stop()
		}
	})
	it('honors cancellation while authority loading is pending before opening a transaction', async () => {
		const held = Promise.withResolvers<void>(),
			prepare = vi.fn<NonNullable<Capability['prepare']>>(() => held.promise)
		const { actor, capability } = fixture(undefined, prepare)
		actor.start()
		try {
			await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce())
			actor.send({ type: 'CANCEL' })
			held.resolve()
			expect(await toPromise(actor)).toMatchObject({
				intent: 'notStarted',
				result: { outcome: 'cancelled', settlement: { kind: 'notStarted' } }
			})
			expect(capability.open).not.toHaveBeenCalled()
			expect(capability.mark).not.toHaveBeenCalled()
		} finally {
			held.resolve()
			actor.stop()
		}
	})
	it('times out unanswered authority loading without acquiring or rolling back a transaction', async () => {
		vi.useFakeTimers()
		const held = Promise.withResolvers<void>(),
			{ actor, capability } = fixture(20, () => held.promise)
		actor.start()
		try {
			await vi.advanceTimersByTimeAsync(20)
			expect(await toPromise(actor)).toMatchObject({
				intent: 'notStarted',
				result: { outcome: 'failed', settlement: { kind: 'notStarted' } }
			})
			expect(capability.open).not.toHaveBeenCalled()
			expect(capability.rollback).not.toHaveBeenCalled()
		} finally {
			held.resolve()
			actor.stop()
			vi.useRealTimers()
		}
	})
})
