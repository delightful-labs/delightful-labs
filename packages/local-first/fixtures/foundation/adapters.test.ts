import { selectRealmCloseIssue } from 'delightful-local-first/worker/realm-close'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { waitFor } from 'xstate'
import {
	fixture as financeFixture,
	restoreFixture,
	a,
	row,
	last
} from '../../../../apps/finance/src/lib/machines/runtime/worker-application.test-support.js'
import { createWorkerHostFixture } from '../../../../apps/clipper/apps/web/src/lib/runtime/worker/host-machine.test-support.js'
import {
	nativeSessionFixture,
	readyAccount
} from '../../../../apps/clipper/apps/web/src/lib/machines/runtime/session.test-support.js'
import { selectApplicationView } from '../../../../apps/clipper/apps/web/src/lib/machines/runtime/application-readiness.js'
import { selectIdentityCommandScope } from '../../../../apps/clipper/apps/web/src/lib/runtime/worker/host-machine.js'
import {
	controlledSave,
	testLibraryCapability
} from '../../../../apps/clipper/apps/web/src/lib/machines/capture/library.test-support.js'
import type { SaveResult } from '../../../../apps/clipper/apps/web/src/lib/contracts/storage.js'
import { retainFinanceTransaction } from '../../../../apps/finance/src/lib/machines/persistence/domain-transaction.js'

vi.mock('delightful-local-first/transactions/detached', async (importOriginal) => {
	const { isolatedRealm } = await import('../../tests/helpers/realm.js')
	return isolatedRealm(await importOriginal())
})
beforeEach(() => {
	const events = new EventTarget()
	vi.stubGlobal('addEventListener', events.addEventListener.bind(events))
	vi.stubGlobal('removeEventListener', events.removeEventListener.bind(events))
})
const cleanups = new Set<() => void>()
afterEach(() => {
	for (const cleanup of cleanups) cleanup()
	cleanups.clear()
	vi.unstubAllGlobals()
	vi.useRealTimers()
})

type Harness = {
	domain: () => object | undefined
	invalid: () => Promise<void>
	restore: () => Promise<void>
	replace: () => Promise<void>
	stale: () => void
	write: () => Promise<() => void>
	writes: () => number
	recoveryDrain: () => boolean
	mutations: () => number
	close: () => void
	closed: () => boolean
	failed: () => boolean
	done: () => Promise<void>
	closes: () => number
	holdClose: () => () => void
	overdue: () => boolean
	failStore: () => void
	brokerCalls: () => number
}
async function finance(): Promise<Harness> {
	const f = financeFixture()
	cleanups.add(f.stop)
	await f.start()
	let revision = 1
	const select = () => {
		f.select(a, revision++)
		last(f.queries).publish([row('Wallet')])
	}
	select()
	const stale = f.view()
	const archive = (scope = f.view()) =>
		f.actor.send({
			type: 'ARCHIVE_ACCOUNT',
			accountId: row('Wallet').id,
			sessionRevision: scope.sessionRevision,
			selection: scope.selection
		})
	return {
		domain: () => f.actor.getSnapshot().context.forms?.owner,
		invalid: async () => {
			const r = restoreFixture(
				f,
				vi.fn(async () => {
					throw new Error('invalid phrase')
				})
			)
			await waitFor(r.actor, (s) => s.status === 'done')
		},
		restore: async () => {
			const r = restoreFixture(f)
			await waitFor(r.actor, (s) => s.status === 'done')
			await waitFor(f.actor, (s) => !!s.context.forms)
		},
		replace: async () => {
			for (const identityId of ['other', stale.identityId ?? 'original']) {
				f.publishSession({ ...f.ready({}), identityId })
				await waitFor(f.actor, (s) => s.context.ready?.identityId === identityId)
				select()
			}
		},
		stale: () => archive(stale),
		write: async () => {
			const held = Promise.withResolvers<void>()
			f.archiveWrite.mockImplementation(() => held.promise)
			archive()
			await vi.waitFor(() => expect(f.archiveWrite).toHaveBeenCalledOnce())
			return () => held.resolve()
		},
		writes: () => f.archiveWrite.mock.calls.length,
		recoveryDrain: () => f.actor.getSnapshot().matches('restoring'),
		mutations: () => f.changeIdentity.mock.calls.length,
		close: () => f.actor.send({ type: 'CLOSE' }),
		closed: () => f.actor.getSnapshot().output?.outcome === 'closed',
		failed: () => f.actor.getSnapshot().matches('closeFailed'),
		done: async () => {
			await waitFor(f.actor, (s) => s.status === 'done')
		},
		closes: () => f.nativeClose.mock.calls.length,
		holdClose: () => {
			const held = Promise.withResolvers<void>()
			f.nativeClose.mockImplementation(() => held.promise)
			cleanups.add(() => held.resolve())
			return () => held.resolve()
		},
		overdue: () => {
			const owner = f.actor.getSnapshot().children.realmClose?.getSnapshot()
			return !!owner && selectRealmCloseIssue(owner)?.reason === 'overdue'
		},
		failStore: () => {
			f.closeAccountStore.mockRejectedValueOnce(new Error('store close failed'))
		},
		brokerCalls: () => f.closeBroker.mock.calls.length
	}
}
async function clipper(): Promise<Harness> {
	const held = Promise.withResolvers<SaveResult>(),
		issued = vi.fn(() => held.promise)
	const save = controlledSave(issued),
		operationId = crypto.randomUUID()
	const capability = testLibraryCapability(
		{
			id: operationId,
			title: 'fixture',
			text: '',
			html: '',
			submittedUrl: 'https://example.test/',
			finalUrl: 'https://example.test/',
			provenance: '{}',
			imagesMissing: false
		},
		{ spawnSave: (spawn, request) => spawn(save, { input: request }) }
	)
	const account = (identityId: string) => {
		const value = readyAccount(identityId)
		return { ...value, capabilities: { ...value.capabilities, createLibrary: () => capability } }
	}
	const native = nativeSessionFixture(account('A'))
	const closeStore = vi.fn(async () => {}),
		closeBroker = vi.fn(async () => ({ scope: 'broker', requestId: 'broker-proof' }))
	const f = createWorkerHostFixture(undefined, closeStore, closeBroker, { account: native })
	cleanups.add(() => {
		held.resolve({ kind: 'unknown', operationId })
		f.actor.stop()
		f.owner.stop()
	})
	f.actor.start()
	await waitFor(f.actor, (s) => !!s.context.library && s.context.facts?.active === true)
	const stale = f.actor.getSnapshot().context.scope
	const add = (scope = f.actor.getSnapshot().context.scope) =>
		f.actor.send({
			type: 'LIBRARY',
			scope,
			requestId: crypto.randomUUID(),
			event: { type: 'ADD', url: 'https://example.test/' }
		})
	return {
		domain: () => f.actor.getSnapshot().context.library,
		invalid: async () => {
			f.actor.send({
				type: 'ACCOUNT',
				scope: selectIdentityCommandScope(f.actor.getSnapshot()),
				event: { type: 'RESTORE', phrase: 'invalid synthetic phrase' }
			})
			await vi.waitFor(() =>
				expect(
					selectApplicationView(f.actor.getSnapshot().children.application?.getSnapshot(), true)
						.feedback
				).toBe('restoreInvalid')
			)
		},
		restore: async () => {
			const before = f.actor.getSnapshot().context.library
			f.actor.send({
				type: 'ACCOUNT',
				scope: selectIdentityCommandScope(f.actor.getSnapshot()),
				event: { type: 'RESTORE', phrase: 'valid synthetic phrase' }
			})
			await waitFor(f.actor, (s) => !!s.context.library && s.context.library !== before)
		},
		replace: async () => {
			for (const identity of ['B', 'A']) {
				const before = f.actor.getSnapshot().context.library
				native.emit(account(identity))
				await waitFor(f.actor, (s) => !!s.context.library && s.context.library !== before)
			}
		},
		stale: () => add(stale),
		write: async () => {
			add()
			await vi.waitFor(() => expect(issued).toHaveBeenCalledOnce())
			return () => held.resolve({ kind: 'saved', operationId, receipts: [] })
		},
		writes: () => issued.mock.calls.length,
		recoveryDrain: () =>
			f.actor
				.getSnapshot()
				.children.application?.getSnapshot()
				.matches({
					active: { flow: { running: { library: { ready: { stopping: 'restore' } } } } }
				}) === true,
		mutations: () => native.change.mock.calls.length,
		close: () => f.actor.send({ type: 'SHUTDOWN' }),
		closed: () => f.actor.getSnapshot().output?.outcome === 'closed',
		failed: () => f.actor.getSnapshot().matches('failed'),
		done: async () => {
			await waitFor(f.actor, (s) => s.status === 'done')
		},
		closes: () => f.close.mock.calls.length,
		holdClose: () => {
			const held = Promise.withResolvers<void>()
			f.close.mockImplementation(() => held.promise)
			cleanups.add(() => held.resolve())
			return () => held.resolve()
		},
		overdue: () => f.actor.getSnapshot().context.closeIssue?.reason === 'overdue',
		failStore: () => {
			closeStore.mockRejectedValueOnce(new Error('store close failed'))
		},
		brokerCalls: () => closeBroker.mock.calls.length
	}
}
for (const [name, open] of Object.entries({ finance, clipper })) {
	it(`${name}: invalid recovery leaves the admitted domain intact`, async () => {
		const f = await open(),
			domain = f.domain()
		await f.invalid()
		expect(f.domain()).toBe(domain)
		expect(f.mutations()).toBe(0)
		f.close()
		await f.done()
	})
	it(`${name}: A → B → A rejects the original attachment's command`, async () => {
		const f = await open()
		await f.replace()
		f.stale()
		expect(f.writes()).toBe(0)
		f.close()
		await f.done()
	})
	it(`${name}: recovery waits for held domain work and issues identity mutation once`, async () => {
		const f = await open(),
			release = await f.write()
		const recovery = f.restore()
		await vi.waitFor(() => expect(f.recoveryDrain()).toBe(true))
		expect(f.mutations()).toBe(0)
		expect(f.closes()).toBe(0)
		release()
		await recovery
		expect(f.mutations()).toBe(1)
		expect(f.writes()).toBe(1)
		f.close()
		await f.done()
	})
	it(`${name}: repeated close drains held work without replay`, async () => {
		const f = await open(),
			release = await f.write()
		f.close()
		f.close()
		expect(f.closed()).toBe(false)
		expect(f.closes()).toBe(0)
		release()
		await f.done()
		expect(f.writes()).toBe(1)
		expect(f.closes()).toBe(1)
	})
	it(`${name}: retained native custody refuses clean closure`, async () => {
		const f = await open()
		retainFinanceTransaction({
			acquisition: Promise.resolve({}),
			pending: undefined,
			commit: Promise.resolve({})
		})
		f.close()
		await vi.waitFor(() => expect(f.failed()).toBe(true))
		expect(f.closed()).toBe(false)
		expect(f.closes()).toBe(0)
	})
	it(`${name}: overdue closure retains its original native owner until the late receipt`, async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const f = await open(),
			release = f.holdClose()
		f.close()
		await vi.waitFor(() => expect(f.closes()).toBe(1))
		await vi.advanceTimersByTimeAsync(30_000)
		expect(f.overdue()).toBe(true)
		expect(f.closed()).toBe(false)
		f.close()
		expect(f.closes()).toBe(1)
		release()
		await f.done()
		expect(f.closed()).toBe(true)
	})
	it(`${name}: failed store release prevents broker release and a clean result`, async () => {
		const f = await open()
		f.failStore()
		f.close()
		await vi.waitFor(() => expect(f.failed()).toBe(true))
		expect(f.closed()).toBe(false)
		expect(f.brokerCalls()).toBe(0)
	})
}
