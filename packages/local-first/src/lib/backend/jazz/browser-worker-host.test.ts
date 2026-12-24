import { afterEach, expect, it, vi } from 'vitest'
import type { BrowserJobWorker } from '../../machines/lifecycle/browser-worker-job.js'
import { openBrowserWorkerHost } from './worker-broker.js'

afterEach(() => vi.unstubAllGlobals())
function fixture(origin = 'https://example.invalid') {
	const window = Object.assign(new EventTarget(), { location: { origin } })
	vi.stubGlobal('window', window)
	vi.stubGlobal('navigator', { onLine: false })
	const worker: BrowserJobWorker = {
		onmessage: null,
		onerror: null,
		onmessageerror: null,
		postMessage: vi.fn(),
		terminate: vi.fn()
	}
	const release = vi.fn(),
		failed = vi.fn(),
		network = vi.fn(),
		message = vi.fn()
	const input = { open: () => ({ worker, release }), message, failed, network }
	return { worker, window, release, failed, network, message, input }
}
it('retains native resources on delivery failure and releases once when the owner selects closure', () => {
	const f = fixture()
	const host = openBrowserWorkerHost(f.input)
	try {
		f.window.dispatchEvent(new Event('offline'))
		expect(f.network).toHaveBeenCalledExactlyOnceWith(false)
		f.message.mockImplementation(() => {
			throw new Error('Bad reply')
		})
		if (!f.worker.onmessage) throw new Error('Missing native listener')
		Reflect.apply(f.worker.onmessage, f.worker, [new MessageEvent('message', { data: null })])
		expect(f.failed).toHaveBeenCalledOnce()
		expect(f.worker.terminate).not.toHaveBeenCalled()
		expect(f.release).not.toHaveBeenCalled()
	} finally {
		host.release()
	}
	host.release()
	f.window.dispatchEvent(new Event('online'))
	expect(f.network).toHaveBeenCalledTimes(1)
	expect(f.worker.terminate).toHaveBeenCalledOnce()
	expect(f.release).toHaveBeenCalledOnce()
	expect(f.worker.onmessage).toBeNull()
	expect(f.worker.onerror).toBeNull()
	expect(f.worker.onmessageerror).toBeNull()
})
it('releases an uninitialized Worker when broker acquisition fails', () => {
	const f = fixture('file://')
	expect(() => openBrowserWorkerHost(f.input)).toThrow('Invalid browser worker host origin')
	expect(f.worker.terminate).toHaveBeenCalledOnce()
	expect(f.release).toHaveBeenCalledOnce()
})
it('surfaces native disposal failure after terminating the acknowledged Worker', () => {
	const f = fixture()
	const host = openBrowserWorkerHost(f.input)
	f.release.mockImplementation(() => {
		throw new Error('Native release failed')
	})
	expect(() => host.release()).toThrow('Native release failed')
	expect(f.worker.terminate).toHaveBeenCalledOnce()
})
