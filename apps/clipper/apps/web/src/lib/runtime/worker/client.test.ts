import { SimulatedClock } from 'xstate'
import { afterEach, expect, it, vi } from 'vitest'
import { openApplicationClient } from './client.js'
import type { WorkerReply } from './client.js'
import type { RuntimeView } from './views.js'
class NativeWorker {
	static latest: NativeWorker | undefined
	onmessage: ((event: { data: WorkerReply }) => void) | null = null
	onerror: (() => void) | null = null
	onmessageerror: (() => void) | null = null
	postMessage = vi.fn()
	terminate = vi.fn()
	constructor() {
		NativeWorker.latest = this
	}
	emit(data: WorkerReply) {
		this.onmessage?.(new MessageEvent('message', { data }))
	}
}
const view: RuntimeView = {
	type: 'VIEW',
	accountScope: crypto.randomUUID(),
	scope: crypto.randomUUID(),
	library: undefined,
	oauth: { busy: false, message: undefined },
	worker: { windowPresent: false },
	account: {
		status: 'starting',
		message: { text: '', variant: 'info' },
		feedbackMessage: undefined,
		connectionMessage: undefined,
		feedback: undefined,
		showIdentityForm: false,
		canLogout: false,
		canRestore: false,
		canRetry: false,
		requiresReload: false
	}
}
afterEach(() => vi.unstubAllGlobals())
it.each(['failure', 'detach'])(
	'stops delivering render and sensitive recovery views after UI %s, and waits for the worker close acknowledgment',
	(phase) => {
		vi.stubGlobal('Worker', NativeWorker)
		vi.stubGlobal(
			'window',
			Object.assign(new EventTarget(), {
				location: { href: 'https://example.invalid/', origin: 'https://example.invalid' }
			})
		)
		vi.stubGlobal('navigator', { onLine: true })
		const publish = vi.fn(),
			recovery = vi.fn(),
			failed = vi.fn()
		const client = openApplicationClient({
			appId: crypto.randomUUID(),
			serverUrl: 'https://example.com',
			publish,
			recovery,
			failed
		})
		const worker = NativeWorker.latest
		if (!worker) throw new Error('Worker fixture unavailable')
		worker.emit(view)
		expect(publish).toHaveBeenCalledTimes(1)
		if (phase === 'failure') worker.onerror?.()
		else client.close()
		worker.emit(view)
		worker.emit({
			type: 'RECOVERY',
			scope: view.scope,
			available: true,
			view: { kind: 'revealed', phrase: 'test-only fixture', confirmation: 'unconfirmed' }
		})
		expect(publish).toHaveBeenCalledTimes(1)
		expect(recovery).not.toHaveBeenCalled()
		expect(worker.terminate).not.toHaveBeenCalled()
		if (phase === 'failure') client.close()
		worker.emit({ type: 'CLOSED' })
		expect(worker.terminate).toHaveBeenCalledTimes(1)
		expect(worker.onmessage).toBeNull()
	}
)

it('executes an acknowledged provider navigation and releases the already-closed worker', () => {
	vi.stubGlobal('Worker', NativeWorker)
	const assign = vi.fn()
	const window = Object.assign(new EventTarget(), {
		location: { href: 'https://example.invalid/', origin: 'https://example.invalid', assign }
	})
	vi.stubGlobal('window', window)
	vi.stubGlobal('navigator', { onLine: true })
	const client = openApplicationClient({
		appId: crypto.randomUUID(),
		serverUrl: 'https://example.invalid/jazz',
		publish: vi.fn(),
		recovery: vi.fn(),
		failed: vi.fn()
	})
	const worker = NativeWorker.latest!
	worker.emit({ type: 'NAVIGATE', url: 'https://provider.example.invalid/authorize' })
	expect(assign).toHaveBeenCalledExactlyOnceWith('https://provider.example.invalid/authorize')
	expect(worker.terminate).toHaveBeenCalledOnce()
	client.close()
	expect(worker.terminate).toHaveBeenCalledOnce()
})

it('accepts a genuine late close acknowledgement after a shutdown failure without requiring another UI shutdown', () => {
	vi.stubGlobal('Worker', NativeWorker)
	vi.stubGlobal(
		'window',
		Object.assign(new EventTarget(), {
			location: { href: 'https://example.invalid/', origin: 'https://example.invalid' }
		})
	)
	vi.stubGlobal('navigator', { onLine: true })
	const client = openApplicationClient({
		appId: crypto.randomUUID(),
		serverUrl: 'https://example.invalid/jazz',
		publish: vi.fn(),
		recovery: vi.fn(),
		failed: vi.fn()
	})
	const worker = NativeWorker.latest!
	client.close()
	worker.emit({ type: 'FAILED' })
	expect(worker.terminate).not.toHaveBeenCalled()
	worker.emit({ type: 'CLOSED' })
	expect(worker.terminate).toHaveBeenCalledOnce()
})

it('reports a silent Worker close as overdue, keeps native custody and accepts its late CLOSED', () => {
	vi.stubGlobal('Worker', NativeWorker)
	vi.stubGlobal(
		'window',
		Object.assign(new EventTarget(), {
			location: { href: 'https://example.invalid/', origin: 'https://example.invalid' }
		})
	)
	vi.stubGlobal('navigator', { onLine: true })
	const clock = new SimulatedClock(),
		failed = vi.fn()
	const client = openApplicationClient({
		appId: crypto.randomUUID(),
		serverUrl: 'https://example.invalid/jazz',
		publish: vi.fn(),
		recovery: vi.fn(),
		failed,
		clock,
		closeTimeoutMs: 5
	})
	const worker = NativeWorker.latest
	if (!worker) throw new Error('Missing native Worker')
	client.close()
	clock.increment(5)
	expect(failed).toHaveBeenCalledExactlyOnceWith({ stage: 'realm', reason: 'overdue' })
	expect(worker.terminate).not.toHaveBeenCalled()
	worker.emit({ type: 'CLOSED' })
	expect(worker.terminate).toHaveBeenCalledOnce()
})

it('can close a failed Worker construction after the shared owner releases partial acquisition', () => {
	vi.stubGlobal('Worker', function () {
		throw new Error('Native Worker unavailable')
	})
	vi.stubGlobal(
		'window',
		Object.assign(new EventTarget(), {
			location: { href: 'https://example.invalid/', origin: 'https://example.invalid' }
		})
	)
	vi.stubGlobal('navigator', { onLine: true })
	const clock = new SimulatedClock(),
		failed = vi.fn()
	const client = openApplicationClient({
		appId: crypto.randomUUID(),
		serverUrl: 'https://example.invalid/jazz',
		publish: vi.fn(),
		recovery: vi.fn(),
		failed,
		clock,
		closeTimeoutMs: 5
	})
	expect(failed).toHaveBeenCalledOnce()
	client.close()
	clock.increment(6)
	expect(failed).toHaveBeenCalledOnce()
})
it('reports native disposal failure separately from a genuine domain-close receipt', () => {
	vi.stubGlobal('Worker', NativeWorker)
	vi.stubGlobal(
		'window',
		Object.assign(new EventTarget(), {
			location: { href: 'https://example.invalid/', origin: 'https://example.invalid' }
		})
	)
	vi.stubGlobal('navigator', { onLine: true })
	const failed = vi.fn()
	openApplicationClient({
		appId: crypto.randomUUID(),
		serverUrl: 'https://example.invalid/jazz',
		publish: vi.fn(),
		recovery: vi.fn(),
		failed
	})
	const worker = NativeWorker.latest
	if (!worker) throw new Error('Missing native Worker')
	worker.terminate.mockImplementation(() => {
		throw new Error('Native termination failed')
	})
	worker.emit({ type: 'CLOSED' })
	expect(worker.terminate).toHaveBeenCalledOnce()
	expect(failed).toHaveBeenCalledExactlyOnceWith({ stage: 'realm', reason: 'failed' })
	worker.emit({ type: 'CLOSED' })
	expect(worker.terminate).toHaveBeenCalledOnce()
})
