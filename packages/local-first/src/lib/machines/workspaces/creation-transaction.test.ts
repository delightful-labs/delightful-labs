import { afterEach, describe, expect, it, vi } from 'vitest'
import { createActor, waitFor } from 'xstate'
import { createWorkspaceCreationTransaction } from './creation-transaction.js'
import type {
	WorkspaceCreationAttempt,
	WorkspaceCreationTransactionCapability
} from '../../contracts/workspace-creation.js'

type Work =
	| 'opening'
	| 'readingLocal'
	| 'staging'
	| 'committing'
	| 'persistingLocal'
	| 'rollingBack'
type Draft = { name: string }
type Transaction = { token: object }
type Records = { exists: boolean }
type Workspace = { id: string }
type Write = { token: object }
type Capability = WorkspaceCreationTransactionCapability<
	Draft,
	Transaction,
	Records,
	Workspace,
	Write
>
const actors = new Set<{ stop: () => void }>()
afterEach(() => {
	for (const actor of actors) actor.stop()
	actors.clear()
})
function deferred<Value>() {
	let resolve!: (value: Value) => void
	let reject!: (error: unknown) => void
	const promise = new Promise<Value>((accept, fail) => {
		resolve = accept
		reject = fail
	})
	return { promise, resolve, reject }
}
function fixture(
	authority?: NonNullable<Capability['authority']>,
	cleanupAfterIssue?: Capability['cleanupAfterIssue']
) {
	const attempt: WorkspaceCreationAttempt<Draft> = {
		operationId: 'operation',
		workspaceId: 'workspace',
		membershipId: 'membership',
		draft: { name: 'Private workspace' }
	}
	const transaction: Transaction = { token: {} }
	const records: Records = { exists: false }
	const workspace: Workspace = { id: attempt.workspaceId }
	const write: Write = { token: {} }
	const capability = {
		...(cleanupAfterIssue ? { cleanupAfterIssue } : {}),
		retainDetached: vi.fn<Capability['retainDetached']>(),
		open: vi.fn<Capability['open']>(() => transaction),
		readLocal: vi.fn<Capability['readLocal']>(() => records),
		assess: vi.fn<Capability['assess']>(() => ({ outcome: 'eligible' })),
		stage: vi.fn<Capability['stage']>(() => workspace),
		commit: vi.fn<Capability['commit']>(() => write),
		persistLocal: vi.fn<NonNullable<Capability['persistLocal']>>(() => undefined),
		rollback: vi.fn<Capability['rollback']>(() => true),
		isRejected: vi.fn<NonNullable<Capability['isRejected']>>(() => false)
	}
	const { persistLocal, ...common } = capability
	const actor = createActor(
		createWorkspaceCreationTransaction<Draft, Transaction, Records, Workspace, Write>(
			authority ? { ...common, authority } : { ...common, persistLocal }
		),
		{
			input: { attempt }
		}
	)
	actors.add(actor)
	return {
		actor,
		capability,
		attempt,
		transaction,
		records,
		workspace,
		write,
		start: () => actor.start(),
		at: (work: Work) => waitFor(actor, (s) => s.matches({ running: { work } }), { timeout: 1_000 }),
		done: async () => (await waitFor(actor, (s) => s.status === 'done', { timeout: 1_000 })).output
	}
}

describe('private workspace creation transaction ownership', () => {
	it('waits for actual authority confirmation and retains shutdown until that receipt', async () => {
		const receipt = deferred<void>()
		const confirm = vi.fn(() => receipt.promise)
		const f = fixture({ confirm, isRejected: () => false })
		f.start()
		await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith(f.write))
		f.actor.send({ type: 'SHUTDOWN' })
		expect(f.actor.getSnapshot().status).toBe('active')
		expect(f.capability.persistLocal).not.toHaveBeenCalled()
		receipt.resolve()
		expect(await f.done()).toEqual({
			attempt: f.attempt,
			outcome: 'closed',
			settlement: { kind: 'authorityAccepted', workspace: f.workspace }
		})
		expect(f.capability.retainDetached).not.toHaveBeenCalled()
		expect(f.capability.rollback).not.toHaveBeenCalled()
	})
	it('relinquishes custody only for an explicitly observed authority rejection', async () => {
		const rejection = new Error('Definitive authority rejection')
		const f = fixture({
			confirm: () => Promise.reject(rejection),
			isRejected: (error) => error === rejection
		})
		f.start()
		expect(await f.done()).toEqual({
			attempt: f.attempt,
			outcome: 'failed',
			error: rejection,
			settlement: { kind: 'rejected', error: rejection }
		})
		expect(f.capability.rollback).not.toHaveBeenCalled()
		expect(f.capability.retainDetached).not.toHaveBeenCalled()
	})
	it('retains unresolved custody when authority confirmation fails without a rejection receipt', async () => {
		const failure = new Error('Confirmation transport failed')
		const f = fixture({ confirm: () => Promise.reject(failure), isRejected: () => false })
		f.start()
		expect(await f.done()).toMatchObject({
			outcome: 'failed',
			settlement: { kind: 'unresolved', error: failure }
		})
		expect(f.capability.retainDetached).toHaveBeenCalledOnce()
	})
	it('keeps one transaction and attempt through local eligibility, staging, commit and persistence', async () => {
		const f = fixture()
		f.start()
		expect(await f.done()).toEqual({
			attempt: f.attempt,
			outcome: 'succeeded',
			settlement: { kind: 'locallyPersisted', workspace: f.workspace }
		})
		expect(f.capability.readLocal).toHaveBeenCalledWith(f.transaction, f.attempt)
		expect(f.capability.assess).toHaveBeenCalledWith(f.records, f.attempt)
		expect(f.capability.stage).toHaveBeenCalledWith(f.transaction, f.attempt)
		expect(f.capability.commit).toHaveBeenCalledExactlyOnceWith(f.transaction)
		expect(f.capability.persistLocal).toHaveBeenCalledExactlyOnceWith(f.write, f.attempt)
		expect(f.capability.rollback).not.toHaveBeenCalled()
	})
	it('does not report persistence before the local durability operation settles', async () => {
		const local = deferred<void>()
		const f = fixture()
		f.capability.persistLocal.mockReturnValue(local.promise)
		f.start()
		await f.at('persistingLocal')
		expect(f.actor.getSnapshot().status).toBe('active')
		local.resolve()
		expect((await f.done())?.settlement.kind).toBe('locallyPersisted')
	})
	it('rolls back blocked local eligibility without staging or committing', async () => {
		const f = fixture()
		f.capability.assess.mockReturnValue({ outcome: 'blocked', reason: 'conflict' })
		f.start()
		expect(await f.done()).toEqual({
			attempt: f.attempt,
			outcome: 'blocked',
			reason: 'conflict',
			rollback: { kind: 'confirmed' },
			settlement: { kind: 'notStarted' }
		})
		expect(f.capability.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
		expect(f.capability.stage).not.toHaveBeenCalled()
		expect(f.capability.commit).not.toHaveBeenCalled()
	})
	it.each(['open', 'readLocal', 'assess', 'stage'] satisfies (keyof Capability)[])(
		'handles a %s failure before commit without inventing a persisted workspace',
		async (step) => {
			const f = fixture()
			const error = new Error(step)
			f.capability[step].mockImplementation(() => {
				throw error
			})
			f.start()
			expect(await f.done()).toEqual({
				attempt: f.attempt,
				outcome: 'failed',
				error,
				...(step === 'open' ? {} : { rollback: { kind: 'confirmed' } }),
				settlement: { kind: 'notStarted' }
			})
			expect(f.capability.rollback).toHaveBeenCalledTimes(step === 'open' ? 0 : 1)
			expect(f.capability.commit).not.toHaveBeenCalled()
		}
	)
	it.each(['commit', 'persistLocal'] satisfies (keyof Capability)[])(
		'retains uncertain settlement after %s fails, even when rollback succeeds',
		async (step) => {
			const f = fixture()
			const error = new Error(step)
			f.capability[step].mockImplementation(() => {
				throw error
			})
			f.start()
			expect(await f.done()).toEqual({
				attempt: f.attempt,
				outcome: 'failed',
				phase: step === 'commit' ? 'commit' : 'localPersistence',
				error,
				rollback: { kind: 'confirmed' },
				settlement: { kind: 'unresolved', error }
			})
			expect(f.capability.commit).toHaveBeenCalledTimes(1)
			expect(f.capability.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
			expect(f.capability.retainDetached).toHaveBeenCalledOnce()
			const receipt = f.capability.retainDetached.mock.calls[0]?.[0]
			if (!receipt?.commit) throw new Error('Missing uncertain commit custody')
			expect(await receipt.acquisition).toBe(f.transaction)
			if (step === 'commit') await expect(receipt.commit).rejects.toBe(error)
			else expect(await receipt.commit).toBe(f.write)
		}
	)
	for (const type of ['CANCEL', 'SHUTDOWN'] satisfies ('CANCEL' | 'SHUTDOWN')[]) {
		const outcome = type === 'CANCEL' ? 'cancelled' : 'closed'
		it.each(['opening', 'readingLocal', 'staging'] satisfies Work[])(
			`retains acquired resources during ${type} in %s and prevents commit`,
			async (step) => {
				const f = fixture()
				const pending = deferred<void>()
				if (step === 'opening')
					f.capability.open.mockImplementation(async () => {
						await pending.promise
						return f.transaction
					})
				if (step === 'readingLocal')
					f.capability.readLocal.mockImplementation(async () => {
						await pending.promise
						return f.records
					})
				if (step === 'staging')
					f.capability.stage.mockImplementation(async () => {
						await pending.promise
						return f.workspace
					})
				f.start()
				await f.at(step)
				f.actor.send({ type })
				expect(f.actor.getSnapshot().status).toBe('active')
				expect(f.capability.rollback).not.toHaveBeenCalled()
				pending.resolve()
				expect(await f.done()).toEqual({
					attempt: f.attempt,
					outcome,
					rollback: { kind: 'confirmed' },
					settlement: { kind: 'notStarted' }
				})
				expect(f.capability.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
				expect(f.capability.commit).not.toHaveBeenCalled()
			}
		)
		it.each(['committing', 'persistingLocal'] satisfies Work[])(
			`drains ${type} during %s through local persistence without replay`,
			async (step) => {
				const f = fixture()
				const pending = deferred<void>()
				if (step === 'committing')
					f.capability.commit.mockImplementation(async () => {
						await pending.promise
						return f.write
					})
				if (step === 'persistingLocal') f.capability.persistLocal.mockReturnValue(pending.promise)
				f.start()
				await f.at(step)
				f.actor.send({ type })
				f.actor.send({ type: 'CANCEL' })
				expect(f.actor.getSnapshot().status).toBe('active')
				pending.resolve()
				expect(await f.done()).toEqual({
					attempt: f.attempt,
					outcome,
					settlement: { kind: 'locallyPersisted', workspace: f.workspace }
				})
				expect(f.capability.commit).toHaveBeenCalledTimes(1)
				expect(f.capability.persistLocal).toHaveBeenCalledTimes(1)
				expect(f.capability.rollback).not.toHaveBeenCalled()
			}
		)
	}
	it('gives shutdown priority during cancellation while rollback remains pending', async () => {
		const f = fixture()
		const pending = deferred<boolean>()
		f.capability.assess.mockReturnValue({ outcome: 'blocked', reason: 'conflict' })
		f.capability.rollback.mockReturnValue(pending.promise)
		f.start()
		await f.at('rollingBack')
		f.actor.send({ type: 'CANCEL' })
		f.actor.send({ type: 'SHUTDOWN' })
		f.actor.send({ type: 'CANCEL' })
		expect(f.actor.getSnapshot().status).toBe('active')
		pending.resolve(true)
		expect(await f.done()).toEqual({
			attempt: f.attempt,
			outcome: 'closed',
			rollback: { kind: 'confirmed' },
			settlement: { kind: 'notStarted' }
		})
	})
	it.each(['false', 'reject'])(
		'keeps the attempt unresolved when rollback returns %s',
		async (failure) => {
			const f = fixture()
			f.capability.assess.mockReturnValue({ outcome: 'blocked', reason: 'conflict' })
			if (failure === 'false') f.capability.rollback.mockReturnValue(false)
			else f.capability.rollback.mockRejectedValue(new Error('rollback failed'))
			f.start()
			const result = await f.done()
			expect(result?.outcome).toBe('failed')
			expect(result?.settlement.kind).toBe('unresolved')
			expect(result?.attempt).toBe(f.attempt)
			expect(f.capability.commit).not.toHaveBeenCalled()
		}
	)
})

describe('creation detached native custody', () => {
	it('hands late acquisition to the host after stop without starting more work', async () => {
		const f = fixture(),
			opening = deferred<Transaction>()
		f.capability.open.mockReturnValue(opening.promise)
		f.start()
		f.actor.stop()
		expect(f.capability.retainDetached).toHaveBeenCalledOnce()
		const receipt = f.capability.retainDetached.mock.calls[0]?.[0]
		if (!receipt) throw new Error('Missing custody')
		opening.resolve(f.transaction)
		expect(await receipt.acquisition).toBe(f.transaction)
		expect(receipt.commit).toBeUndefined()
		expect(f.capability.readLocal).not.toHaveBeenCalled()
		expect(f.capability.rollback).not.toHaveBeenCalled()
	})
	it.each(['readLocal', 'stage'] satisfies (keyof Pick<Capability, 'readLocal' | 'stage'>)[])(
		'retains the actual pending %s before host cleanup',
		async (step) => {
			const f = fixture(),
				pending = deferred<Records & Workspace>()
			f.capability[step].mockReturnValue(pending.promise)
			f.start()
			await vi.waitFor(() => expect(f.capability[step]).toHaveBeenCalledOnce())
			f.actor.stop()
			const receipt = f.capability.retainDetached.mock.calls[0]?.[0]
			if (!receipt) throw new Error('Missing custody')
			expect(await receipt.acquisition).toBe(f.transaction)
			pending.resolve({ ...f.records, ...f.workspace })
			await receipt.pending
			expect(f.capability.commit).not.toHaveBeenCalled()
			expect(f.capability.rollback).not.toHaveBeenCalled()
		}
	)
	it('hands off the actual commit receipt without rollback or persistence replay', async () => {
		const f = fixture(),
			commit = deferred<Write>()
		f.capability.commit.mockReturnValue(commit.promise)
		f.start()
		await vi.waitFor(() => expect(f.capability.commit).toHaveBeenCalledOnce())
		f.actor.stop()
		const receipt = f.capability.retainDetached.mock.calls[0]?.[0]
		if (!receipt?.commit) throw new Error('Missing commit custody')
		commit.resolve(f.write)
		expect(await receipt.commit).toBe(f.write)
		expect(f.capability.rollback).not.toHaveBeenCalled()
		expect(f.capability.persistLocal).not.toHaveBeenCalled()
	})
	it('retains an unconfirmed rollback instead of treating it as disposal', async () => {
		const f = fixture()
		f.capability.assess.mockReturnValue({ outcome: 'blocked', reason: 'blocked' })
		f.capability.rollback.mockReturnValue(false)
		f.start()
		expect((await f.done())?.settlement.kind).toBe('unresolved')
		expect(f.capability.retainDetached).toHaveBeenCalledOnce()
	})
	it('does not hand off confirmed persistence or confirmed cancellation rollback', async () => {
		const success = fixture()
		success.start()
		await success.done()
		expect(success.capability.retainDetached).not.toHaveBeenCalled()
		const f = fixture(),
			opening = deferred<Transaction>()
		f.capability.open.mockReturnValue(opening.promise)
		f.start()
		f.actor.send({ type: 'CANCEL' })
		opening.resolve(f.transaction)
		await f.done()
		expect(f.capability.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
		expect(f.capability.retainDetached).not.toHaveBeenCalled()
	})
})

it('retains creation custody when the owner crashes after acquisition', async () => {
	const f = fixture(),
		errors: unknown[] = []
	const logic = createWorkspaceCreationTransaction<Draft, Transaction, Records, Workspace, Write>(
		f.capability
	).provide({
		guards: {
			closing: () => {
				throw new Error('owner failed')
			}
		}
	})
	const actor = createActor(logic, { input: { attempt: f.attempt } })
	actors.add(actor)
	actor.subscribe({ error: (error) => errors.push(error) })
	actor.start()
	await vi.waitFor(() => expect(errors).toHaveLength(1))
	const receipt = f.capability.retainDetached.mock.calls[0]?.[0]
	if (!receipt) throw new Error('Missing custody')
	expect(await receipt.acquisition).toBe(f.transaction)
	expect(f.capability.rollback).not.toHaveBeenCalled()
})

describe('native rejection and rollback evidence', () => {
	for (const phase of ['commit', 'persistLocal'] satisfies ('commit' | 'persistLocal')[])
		for (const cleanup of [true, false])
			it(`preserves explicit ${phase} rejection when rollback returns ${cleanup}`, async () => {
				const f = fixture(),
					error = new Error('known rejection')
				f.capability[phase].mockImplementation(() => {
					throw error
				})
				f.capability.isRejected.mockImplementation((value) => value === error)
				f.capability.rollback.mockReturnValue(cleanup)
				f.start()
				const result = await f.done()
				expect(result).toMatchObject({
					outcome: 'failed',
					settlement: { kind: 'rejected', error },
					rollback: { kind: cleanup ? 'confirmed' : 'unconfirmed' }
				})
				expect(f.capability.commit).toHaveBeenCalledOnce()
				expect(f.capability.retainDetached).toHaveBeenCalledTimes(cleanup ? 0 : 1)
			})
	it('keeps the blocked reason alongside failed cleanup evidence', async () => {
		const f = fixture(),
			error = new Error('rollback failed')
		f.capability.assess.mockReturnValue({ outcome: 'blocked', reason: 'domain-refusal' })
		f.capability.rollback.mockRejectedValue(error)
		f.start()
		expect(await f.done()).toMatchObject({
			outcome: 'failed',
			reason: 'domain-refusal',
			settlement: { kind: 'unresolved', error },
			rollback: { kind: 'unconfirmed', error }
		})
		expect(f.capability.retainDetached).toHaveBeenCalledOnce()
	})
})

describe('original operation failure and cleanup evidence', () => {
	for (const phase of ['readLocal', 'stage', 'commit', 'persistLocal'] satisfies (
		| 'readLocal'
		| 'stage'
		| 'commit'
		| 'persistLocal'
	)[])
		for (const cleanup of ['false', 'reject'])
			it(`retains the original ${phase} error when rollback fails by ${cleanup}`, async () => {
				const f = fixture(),
					original = new Error('original operation failure'),
					rollbackError = new Error('cleanup failure')
				f.capability[phase].mockImplementation(() => {
					throw original
				})
				if (cleanup === 'false') f.capability.rollback.mockReturnValue(false)
				else f.capability.rollback.mockRejectedValue(rollbackError)
				f.start()
				expect(await f.done()).toMatchObject({
					outcome: 'failed',
					error: original,
					settlement: { kind: 'unresolved', error: original },
					rollback:
						cleanup === 'reject'
							? { kind: 'unconfirmed', error: rollbackError }
							: { kind: 'unconfirmed' }
				})
				expect(f.capability.retainDetached).toHaveBeenCalledOnce()
			})
})

it.each(['commit', 'persistLocal'] satisfies (keyof Capability)[])(
	'retains issued work without rollback when the backend selects retention and %s fails',
	async (step) => {
		const f = fixture(undefined, 'retain'),
			error = new Error(step)
		f.capability[step].mockImplementation(() => {
			throw error
		})
		f.start()
		expect(await f.done()).toEqual({
			attempt: f.attempt,
			outcome: 'failed',
			error,
			phase: step === 'commit' ? 'commit' : 'localPersistence',
			settlement: { kind: 'unresolved', error }
		})
		expect(f.capability.rollback).not.toHaveBeenCalled()
		expect(f.capability.retainDetached).toHaveBeenCalledOnce()
		const receipt = f.capability.retainDetached.mock.calls[0]?.[0]
		if (!receipt?.commit) throw new Error('Missing issued-work custody')
		expect(await receipt.acquisition).toBe(f.transaction)
		if (step === 'commit') await expect(receipt.commit).rejects.toBe(error)
		else {
			expect(await receipt.commit).toBe(f.write)
			await expect(receipt.pending).rejects.toBe(error)
		}
	}
)
it('still rolls back a pre-issue refusal when the backend selects post-issue retention', async () => {
	const f = fixture(undefined, 'retain')
	f.capability.assess.mockReturnValue({ outcome: 'blocked', reason: 'unavailable' })
	f.start()
	expect(await f.done()).toMatchObject({ outcome: 'blocked', settlement: { kind: 'notStarted' } })
	expect(f.capability.commit).not.toHaveBeenCalled()
	expect(f.capability.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
})
