import type { FinanceWorkerView } from '../../contracts/worker-application.js'
import { afterEach, expect, it, vi } from 'vitest'
import { get } from 'svelte/store'
import { createFinanceWorkerClient } from './client.js'
vi.mock('#jazz-broker-worker?sharedworker&url', () => ({ default: '/broker.js' }))
const cleanups = new Set<() => void>()
afterEach(() => {
	for (const cleanup of cleanups) cleanup()
	cleanups.clear()
	vi.unstubAllGlobals()
})
function fixture(constructionFailure = false) {
	const location = new URL('https://example.invalid/expenses')
	const window = Object.assign(new EventTarget(), { location })
	vi.stubGlobal('window', window)
	vi.stubGlobal('location', location)
	vi.stubGlobal('navigator', { onLine: true })
	const postMessage =
			vi.fn<(message: unknown, options?: StructuredSerializeOptions | Transferable[]) => void>(),
		terminate = vi.fn()
	const worker: Worker = Object.assign(new EventTarget(), {
		postMessage,
		terminate,
		onmessage: null,
		onerror: null,
		onmessageerror: null
	})
	const client = createFinanceWorkerClient(
		{ serverUrl: 'https://example.invalid/jazz', scope: 'test', environment: 'test' },
		async () => {},
		() => {
			if (constructionFailure) throw new Error('Native Worker unavailable')
			return worker
		}
	)
	const emit = (data: unknown, ports: MessagePort[] = []) =>
		worker.onmessage?.(new MessageEvent('message', { data, ports }))
	cleanups.add(() => {
		client.close()
		emit({ type: 'CLOSED' })
	})
	return { client, worker, emit, postMessage, terminate, window }
}
it('closes the shared native host only after the real Finance close envelope', () => {
	const f = fixture()
	expect(
		f.postMessage.mock.calls.map(([message]) =>
			typeof message === 'object' && message !== null && 'type' in message
				? message.type
				: undefined
		)
	).toEqual(['OPEN', 'OBSERVE_LOCATION', 'OBSERVE_NETWORK'])
	f.client.close()
	f.client.close()
	expect(
		f.postMessage.mock.calls.filter(
			([message]) =>
				typeof message === 'object' &&
				message !== null &&
				'type' in message &&
				message.type === 'CLOSE'
		)
	).toHaveLength(1)
	expect(get(f.client.view).status).toBe('closing')
	expect(f.terminate).not.toHaveBeenCalled()
	f.emit({ type: 'CLOSED' })
	expect(get(f.client.view).status).toBe('closed')
	expect(f.terminate).toHaveBeenCalledOnce()
})
it('withdraws feature data after a native fault and refuses commands while retaining close control', () => {
	const f = fixture()
	f.worker.onmessageerror?.(new MessageEvent('messageerror'))
	expect(get(f.client.view).status).toBe('failed')
	const count = f.postMessage.mock.calls.length
	f.client.signOut()
	f.window.dispatchEvent(new Event('offline'))
	expect(f.postMessage).toHaveBeenCalledTimes(count)
	expect(f.terminate).not.toHaveBeenCalled()
	f.emit({ type: 'CLOSED' })
	expect(get(f.client.view).status).toBe('closed')
	expect(f.terminate).toHaveBeenCalledOnce()
})
it('does not replay an uncertain native command post or terminate its host', () => {
	const f = fixture(),
		count = f.postMessage.mock.calls.length
	f.postMessage.mockImplementationOnce(() => {
		throw new Error('Unknown native post')
	})
	f.client.signOut()
	f.client.signOut()
	expect(f.postMessage).toHaveBeenCalledTimes(count + 1)
	expect(get(f.client.view).status).toBe('failed')
	expect(f.terminate).not.toHaveBeenCalled()
	f.emit({ type: 'CLOSED' })
	expect(f.terminate).toHaveBeenCalledOnce()
})
it('does not publish clean closure when native termination fails after the domain receipt', () => {
	const f = fixture()
	f.terminate.mockImplementation(() => {
		throw new Error('Native termination failed')
	})
	f.client.close()
	f.emit({ type: 'CLOSED' })
	expect(f.terminate).toHaveBeenCalledOnce()
	expect(get(f.client.view).status).toBe('failed')
	f.emit({ type: 'CLOSED' })
	expect(f.terminate).toHaveBeenCalledOnce()
})
it('closes an unexpected private port and rejects its close envelope without losing late control', () => {
	const f = fixture(),
		channel = new MessageChannel(),
		close = vi.spyOn(channel.port1, 'close')
	cleanups.add(() => {
		channel.port1.close()
		channel.port2.close()
	})
	f.emit({ type: 'CLOSED' }, [channel.port1])
	expect(close).toHaveBeenCalledOnce()
	expect(get(f.client.view).status).toBe('failed')
	expect(f.terminate).not.toHaveBeenCalled()
	f.emit({ type: 'CLOSED' })
	expect(get(f.client.view).status).toBe('closed')
})

it('can close a failed construction after partial native acquisition was released', () => {
	const f = fixture(true)
	expect(get(f.client.view).status).toBe('failed')
	expect(f.postMessage).not.toHaveBeenCalled()
	expect(f.terminate).not.toHaveBeenCalled()
	f.client.close()
	expect(get(f.client.view).status).toBe('closed')
})

it('admits filter intent only for the current mounted activation and skips initialized observations', () => {
	const f = fixture()
	const ready: FinanceWorkerView = {
		...get(f.client.view),
		status: 'ready',
		sessionRevision: 4,
		selection: {
			workspaceId: '20000000-0000-4000-8000-000000000001',
			revision: 0,
			activation: { attachment: 1, epoch: 1 }
		}
	}
	f.emit(ready)
	const filters = {
		start: '2026-11-01',
		end: '2026-11-26',
		categoryId: '',
		currency: 'USD',
		query: ''
	}
	f.postMessage.mockClear()
	expect(f.client.initializeOverviewFilters(filters, ready)?.kind).toBe('posted')
	f.emit({ ...ready, overviewFilters: filters })
	f.client.initializeOverviewFilters(filters, ready)
	expect(f.postMessage).toHaveBeenCalledOnce()
	f.emit({
		...ready,
		selection: { ...ready.selection, revision: 0, activation: { attachment: 1, epoch: 3 } },
		overviewFilters: filters
	})
	expect(f.client.setOverviewFilters({ query: 'old A' }, ready)).toBeUndefined()
	expect(f.client.initializeOverviewFilters(filters, ready)).toBeUndefined()
	expect(f.postMessage).toHaveBeenCalledOnce()
	const current = get(f.client.view)
	expect(f.client.setOverviewFilters({ currency: 'TZS' }, current)?.kind).toBe('posted')
	expect(f.postMessage.mock.lastCall?.[0]).toEqual({
		type: 'SET_OVERVIEW_FILTERS',
		filters: { currency: 'TZS' },
		sessionRevision: 4,
		selection: current.selection
	})
})
