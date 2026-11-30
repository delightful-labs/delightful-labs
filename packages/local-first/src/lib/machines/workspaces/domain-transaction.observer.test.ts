import { afterEach, expect, it, vi } from 'vitest'
import { createActor, createAsyncLogic, setup, types, toPromise } from 'xstate'
import { createDomainTransaction } from './domain-transaction.js'
import type {
	TransactionDomainInput,
	TransactionWriteObservation
} from '../../contracts/domain-transaction.js'

const cleanups = new Set<() => void>()
afterEach(() => {
	for (const cleanup of cleanups) cleanup()
	cleanups.clear()
})
function fixture() {
	type Draft = { name: string }
	type Input = TransactionDomainInput<Draft, object>
	const resource = {},
		write = {},
		receipt = { id: 'one-result' }
	const observerEntered = vi.fn(),
		native = Promise.withResolvers<TransactionWriteObservation>()
	const observation = createAsyncLogic({
		run: async () => {
			observerEntered()
			return native.promise
		}
	})
	const observer = setup({
		schemas: {
			input: types<{ attempt: { draft: Draft }; write: object }>(),
			context: types<{ result: TransactionWriteObservation | undefined }>(),
			output: types<TransactionWriteObservation>(),
			events: { CANCEL: types(), SHUTDOWN: types() },
			children: { observation: types<import('xstate').ActorRefFrom<typeof observation>>() }
		},
		actors: { observation }
	}).createMachine({
		context: () => ({ result: undefined }),
		initial: 'waiting',
		output: ({ context }) => {
			if (!context.result) throw new Error('Missing fixture observation')
			return context.result
		},
		states: {
			waiting: {
				invoke: {
					src: 'observation',
					onDone: ({ event }) => ({ target: 'done', context: { result: event.output } })
				}
			},
			done: { type: 'final' }
		}
	})
	const domain = setup({
		schemas: {
			input: types<Input>(),
			context: types<Input>(),
			output: types<typeof receipt>(),
			events: { STAGE: types() }
		}
	}).createMachine({
		context: ({ input }) => input,
		initial: 'ready',
		output: () => receipt,
		states: {
			ready: {
				entry: ({ context }, enq) => {
					enq.sendTo(context.owner, { type: 'PREPARED', assessment: { outcome: 'eligible' } })
				},
				on: { STAGE: { target: 'done' } }
			},
			done: { type: 'final' }
		}
	})
	const commit = vi.fn(() => write),
		persistLocal = vi.fn(async () => {}),
		rollback = vi.fn(async () => false),
		retained = vi.fn()
	const observeWrite = vi.fn(
		(
			spawn: import('../../contracts/domain-transaction.js').TransactionChildSpawner,
			input: { attempt: { draft: Draft }; write: object }
		) => spawn(observer, { input })
	)
	const machine = createDomainTransaction<Draft, object, object, typeof receipt>(
		(spawn, input) => spawn(domain, { input }),
		{ open: () => resource, commit, persistLocal, rollback, retainDetached: retained },
		{ observeWrite }
	)
	const attempt = {
		operationId: 'one-operation',
		workspaceId: 'one-workspace',
		membershipId: 'one-membership',
		draft: { name: 'one draft' }
	}
	const actor = createActor(machine, { input: { attempt } }).start()
	cleanups.add(() => actor.stop())
	return {
		actor,
		native,
		observerEntered,
		observeWrite,
		commit,
		persistLocal,
		rollback,
		retained,
		write,
		receipt,
		attempt
	}
}
it('uses one owned observer for the exact committed handle without a second persistence call', async () => {
	const f = fixture()
	await vi.waitFor(() => expect(f.observerEntered).toHaveBeenCalledOnce())
	expect(f.observeWrite.mock.calls[0]?.[1].write).toBe(f.write)
	expect(f.observeWrite.mock.calls[0]?.[1].attempt).toBe(f.attempt)
	expect(f.actor.getSnapshot().status).toBe('active')
	f.native.resolve({ tracking: { kind: 'tracked' }, settlement: { kind: 'locallyPersisted' } })
	expect(await toPromise(f.actor)).toEqual({
		outcome: 'succeeded',
		attempt: f.attempt,
		settlement: { kind: 'locallyPersisted', workspace: f.receipt }
	})
	expect(f.commit).toHaveBeenCalledOnce()
	expect(f.persistLocal).not.toHaveBeenCalled()
	expect(f.rollback).not.toHaveBeenCalled()
	expect(f.retained).not.toHaveBeenCalled()
})
it('reports metadata failure separately from confirmed native local persistence', async () => {
	const f = fixture(),
		error = new Error('metadata failed')
	await vi.waitFor(() => expect(f.observerEntered).toHaveBeenCalledOnce())
	f.native.resolve({
		tracking: { kind: 'failed', error },
		settlement: { kind: 'locallyPersisted' }
	})
	expect(await toPromise(f.actor)).toEqual({
		outcome: 'succeeded',
		attempt: f.attempt,
		settlement: { kind: 'locallyPersisted', workspace: f.receipt },
		observation: { error }
	})
	expect(f.persistLocal).not.toHaveBeenCalled()
	expect(f.rollback).not.toHaveBeenCalled()
})
it('preserves independent metadata and native failure evidence and native custody', async () => {
	const f = fixture(),
		metadata = new Error('metadata failed'),
		error = new Error('native wait failed')
	await vi.waitFor(() => expect(f.observerEntered).toHaveBeenCalledOnce())
	f.native.resolve({
		tracking: { kind: 'failed', error: metadata },
		settlement: { kind: 'unresolved', error }
	})
	expect(await toPromise(f.actor)).toMatchObject({
		outcome: 'failed',
		settlement: { kind: 'unresolved', error },
		observation: { error: metadata },
		rollback: { kind: 'unconfirmed' }
	})
	expect(f.retained).toHaveBeenCalledOnce()
	expect(f.rollback).toHaveBeenCalledOnce()
	expect(f.commit).toHaveBeenCalledOnce()
})
it('turns an observer crash into unresolved native settlement rather than waiting for a dead child', async () => {
	const f = fixture(),
		error = new Error('observer failed')
	await vi.waitFor(() => expect(f.observerEntered).toHaveBeenCalledOnce())
	f.native.reject(error)
	expect(await toPromise(f.actor)).toMatchObject({
		outcome: 'failed',
		settlement: { kind: 'unresolved', error }
	})
	expect(f.retained).toHaveBeenCalledOnce()
	expect(f.commit).toHaveBeenCalledOnce()
})
it('drains the issued observer through shutdown and gives shutdown priority over cancellation', async () => {
	const f = fixture()
	await vi.waitFor(() => expect(f.observerEntered).toHaveBeenCalledOnce())
	f.actor.send({ type: 'CANCEL' })
	f.actor.send({ type: 'SHUTDOWN' })
	f.actor.send({ type: 'CANCEL' })
	expect(f.actor.getSnapshot().status).toBe('active')
	expect(f.rollback).not.toHaveBeenCalled()
	f.native.resolve({ tracking: { kind: 'tracked' }, settlement: { kind: 'locallyPersisted' } })
	expect(await toPromise(f.actor)).toEqual({
		outcome: 'closed',
		settlement: { kind: 'locallyPersisted', workspace: f.receipt },
		attempt: f.attempt
	})
	expect(f.persistLocal).not.toHaveBeenCalled()
	expect(f.commit).toHaveBeenCalledOnce()
})
