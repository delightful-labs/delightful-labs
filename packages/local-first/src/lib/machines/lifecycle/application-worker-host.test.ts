import { afterEach, expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createApplicationWorkerHost } from './application-worker-host.js'
import type {
	ApplicationHostPostReceipt,
	ApplicationWorkerHostInput
} from '../../contracts/application-worker-host.js'

type Reply = { type: 'VIEW' | 'CLOSED' | 'FAILED' | 'PRIVATE' | 'NAVIGATE' }
type Request = { type: 'WRITE'; id: string }
const cleanups = new Set<() => void>()
afterEach(() => {
	for (const cleanup of cleanups) cleanup()
	cleanups.clear()
})
function fixture(configureFailure = false) {
	const postMessage = vi.fn(),
		terminate = vi.fn(),
		disposal = vi.fn(),
		observer = vi.fn(),
		failed = vi.fn(),
		closed = vi.fn()
	const worker: Worker = Object.assign(new EventTarget(), {
		postMessage,
		terminate,
		onmessage: null,
		onerror: null,
		onmessageerror: null
	})
	const detached = vi.fn<ApplicationWorkerHostInput<Request, Reply>['retainDetached']>()
	const channels: MessageChannel[] = []
	const configuration = vi.fn<ApplicationWorkerHostInput<Request, Reply>['configure']>(
		({ channel, own }) => {
			channels.push(channel(), channel())
			own(disposal)
			if (configureFailure) throw new Error('Binding failed')
			return { message: { type: 'OPEN' }, transfers: channels.map((channel) => channel.port2) }
		}
	)
	const finalRelease = vi.fn()
	const open = vi.fn<ApplicationWorkerHostInput<Request, Reply>['open']>((acquisition) => ({
		worker: acquisition.worker(worker),
		release: finalRelease
	}))
	const input: ApplicationWorkerHostInput<Request, Reply> = {
		open,
		configure: configuration,
		classify: ({ data, ports }) =>
			data.type === 'CLOSED'
				? { kind: 'closed' }
				: data.type === 'FAILED'
					? { kind: 'failed' }
					: data.type === 'NAVIGATE'
						? { kind: 'control' }
						: { kind: 'message', acceptedPorts: data.type === 'PRIVATE' ? ports : [] },
		message: observer,
		postClose: (worker) => worker.postMessage({ type: 'CLOSE' }),
		failed,
		closed,
		retainDetached: detached
	}
	const actor = createActor(createApplicationWorkerHost<Request, Reply>(), { input })
	cleanups.add(() => {
		actor.stop()
		for (const channel of channels) {
			channel.port1.close()
			channel.port2.close()
		}
	})
	const emit = (data: Reply, ports: MessagePort[] = []) =>
		worker.onmessage?.(new MessageEvent('message', { data, ports }))
	return {
		actor,
		input,
		worker,
		emit,
		postMessage,
		terminate,
		disposal,
		observer,
		failed,
		closed,
		detached,
		channels,
		configuration,
		open,
		finalRelease
	}
}
it('initializes exactly once, delivers data, and releases only after actual domain closure', async () => {
	const f = fixture()
	f.actor.start()
	expect(f.postMessage).toHaveBeenCalledOnce()
	expect(f.postMessage.mock.calls[0]?.[0]).toEqual({ type: 'OPEN' })
	const transfer = f.postMessage.mock.calls[0]?.[1]
	if (!Array.isArray(transfer)) throw new Error('Missing initialization transfers')
	expect(transfer).toHaveLength(2)
	expect(transfer[0]).toBe(f.channels[0]?.port2)
	expect(transfer[1]).toBe(f.channels[1]?.port2)
	f.emit({ type: 'VIEW' })
	expect(f.observer).toHaveBeenCalledOnce()
	f.actor.send({ type: 'SEND', message: { type: 'WRITE', id: 'one' } })
	expect(f.postMessage).toHaveBeenLastCalledWith({ type: 'WRITE', id: 'one' }, [])
	f.actor.send({ type: 'SHUTDOWN' })
	f.actor.send({ type: 'SHUTDOWN' })
	expect(f.postMessage).toHaveBeenLastCalledWith({ type: 'CLOSE' })
	expect(f.postMessage).toHaveBeenCalledTimes(3)
	expect(f.terminate).not.toHaveBeenCalled()
	expect(f.closed).not.toHaveBeenCalled()
	f.emit({ type: 'CLOSED' })
	expect(await toPromise(f.actor)).toEqual({ outcome: 'closed' })
	expect(f.disposal).toHaveBeenCalledOnce()
	expect(f.terminate).toHaveBeenCalledOnce()
	expect(f.closed).toHaveBeenCalledOnce()
	expect(f.detached).not.toHaveBeenCalled()
	expect(f.worker.onmessage).toBeNull()
})
it.each(['detach', 'fault', 'drain'])(
	'refuses sends and private delivery after %s while preserving late close control',
	async (phase) => {
		const f = fixture()
		f.actor.start()
		if (phase === 'detach') f.actor.send({ type: 'DETACH' })
		else if (phase === 'fault') f.worker.onmessageerror?.(new MessageEvent('messageerror'))
		else f.actor.send({ type: 'SHUTDOWN' })
		const calls = f.postMessage.mock.calls.length
		f.actor.send({ type: 'SEND', message: { type: 'WRITE', id: 'obsolete' } })
		const port = new MessageChannel(),
			dispose = vi.spyOn(port.port1, 'close')
		cleanups.add(() => {
			port.port1.close()
			port.port2.close()
		})
		f.emit({ type: 'PRIVATE' }, [port.port1])
		expect(f.postMessage).toHaveBeenCalledTimes(calls)
		expect(f.observer).not.toHaveBeenCalled()
		expect(dispose).toHaveBeenCalledOnce()
		expect(f.terminate).not.toHaveBeenCalled()
		f.emit({ type: 'CLOSED' })
		expect(await toPromise(f.actor)).toEqual({ outcome: 'closed' })
	}
)
it('cleans every partial acquisition before any initialization post', async () => {
	const f = fixture(true)
	f.actor.start()
	expect(await toPromise(f.actor)).toEqual({ outcome: 'unavailable' })
	expect(f.postMessage).not.toHaveBeenCalled()
	expect(f.disposal).toHaveBeenCalledOnce()
	expect(f.terminate).toHaveBeenCalledOnce()
	expect(f.failed).toHaveBeenCalledExactlyOnceWith('acquisition')
	expect(f.closed).not.toHaveBeenCalled()
	expect(f.detached).not.toHaveBeenCalled()
})
it.each(['initialization', 'post'] satisfies ('initialization' | 'post')[])(
	'keeps an uncertain %s failure alive without replay or inferred closure',
	async (phase) => {
		const f = fixture()
		if (phase === 'initialization')
			f.postMessage.mockImplementationOnce(() => {
				throw new Error('Unknown post')
			})
		f.actor.start()
		if (phase === 'post') {
			f.postMessage.mockImplementationOnce(() => {
				throw new Error('Unknown post')
			})
			f.actor.send({ type: 'SEND', message: { type: 'WRITE', id: 'one' } })
		}
		expect(f.failed).toHaveBeenCalledWith(phase)
		const calls = f.postMessage.mock.calls.length
		f.actor.send({ type: 'SEND', message: { type: 'WRITE', id: 'retry' } })
		expect(f.postMessage).toHaveBeenCalledTimes(calls)
		expect(f.terminate).not.toHaveBeenCalled()
		f.emit({ type: 'CLOSED' })
		expect(await toPromise(f.actor)).toEqual({ outcome: 'closed' })
	}
)
it('never reissues close after an uncertain close post, and still accepts its late receipt', async () => {
	const f = fixture()
	f.actor.start()
	f.postMessage.mockImplementationOnce(() => {
		throw new Error('Unknown close post')
	})
	f.actor.send({ type: 'SHUTDOWN' })
	f.actor.send({ type: 'SHUTDOWN' })
	expect(f.postMessage).toHaveBeenCalledTimes(2)
	expect(f.actor.getSnapshot().status).toBe('active')
	expect(f.terminate).not.toHaveBeenCalled()
	f.emit({ type: 'CLOSED' })
	expect(await toPromise(f.actor)).toEqual({ outcome: 'closed' })
})
it('rejects an extra port on a close receipt without acknowledging native closure', async () => {
	const f = fixture()
	f.actor.start()
	const channel = new MessageChannel(),
		close = vi.spyOn(channel.port1, 'close')
	cleanups.add(() => {
		channel.port1.close()
		channel.port2.close()
	})
	f.emit({ type: 'CLOSED' }, [channel.port1])
	expect(close).toHaveBeenCalledOnce()
	expect(f.failed).toHaveBeenCalledWith('protocol')
	expect(f.terminate).not.toHaveBeenCalled()
	expect(f.closed).not.toHaveBeenCalled()
	f.emit({ type: 'CLOSED' })
	expect(await toPromise(f.actor)).toEqual({ outcome: 'closed' })
})
it('closes accepted private ports when delivery throws and preserves close control', async () => {
	const f = fixture()
	f.actor.start()
	f.observer.mockImplementation(() => {
		throw new Error('Delivery failed')
	})
	const channel = new MessageChannel(),
		close = vi.spyOn(channel.port1, 'close')
	cleanups.add(() => {
		channel.port1.close()
		channel.port2.close()
	})
	f.emit({ type: 'PRIVATE' }, [channel.port1])
	expect(close).toHaveBeenCalledOnce()
	expect(f.failed).toHaveBeenCalledWith('delivery')
	expect(f.terminate).not.toHaveBeenCalled()
	f.emit({ type: 'CLOSED' })
	expect(await toPromise(f.actor)).toEqual({ outcome: 'closed' })
})
it('attempts all native disposers and retains failed release without claiming clean closure', () => {
	const f = fixture(),
		error = new Error('Broker disposal failed')
	f.disposal.mockImplementation(() => {
		throw error
	})
	f.actor.start()
	f.emit({ type: 'CLOSED' })
	expect(f.terminate).toHaveBeenCalledOnce()
	expect(f.detached).toHaveBeenCalledOnce()
	expect(f.detached.mock.calls[0]?.[0]).toMatchObject({ worker: f.worker, errors: [error] })
	expect(f.failed).toHaveBeenCalledWith('release')
	expect(f.closed).not.toHaveBeenCalled()
	expect(f.actor.getSnapshot().status).toBe('active')
})
it('hands off exact native custody on forced stop without terminating or acknowledging closure', () => {
	const f = fixture()
	f.actor.start()
	f.actor.stop()
	expect(f.detached).toHaveBeenCalledOnce()
	expect(f.detached.mock.calls[0]?.[0].worker).toBe(f.worker)
	expect(f.detached.mock.calls[0]?.[0].ports).toEqual(
		f.channels.flatMap((channel) => [channel.port1, channel.port2])
	)
	expect(f.terminate).not.toHaveBeenCalled()
	expect(f.closed).not.toHaveBeenCalled()
})
it('cannot deliver an old A host message into another A activation', () => {
	const first = fixture(),
		second = fixture()
	first.actor.start()
	second.actor.start()
	first.actor.send({ type: 'DETACH' })
	first.emit({ type: 'VIEW' })
	expect(first.observer).not.toHaveBeenCalled()
	expect(second.observer).not.toHaveBeenCalled()
	second.emit({ type: 'VIEW' })
	expect(second.observer).toHaveBeenCalledOnce()
	first.emit({ type: 'CLOSED' })
	expect(second.terminate).not.toHaveBeenCalled()
})

it('retains acknowledged navigation control after data failure and releases only after its handler succeeds', async () => {
	const f = fixture()
	f.actor.start()
	f.emit({ type: 'FAILED' })
	f.observer.mockImplementation(() => ({ kind: 'closed' }))
	f.emit({ type: 'NAVIGATE' })
	expect(f.observer).toHaveBeenCalledOnce()
	expect(await toPromise(f.actor)).toEqual({ outcome: 'closed' })
	expect(f.terminate).toHaveBeenCalledOnce()
})

it('refuses a failed Worker construction without inventing acquisition or closure', async () => {
	const f = fixture()
	f.open.mockImplementation(() => {
		throw new Error('Worker unavailable')
	})
	f.actor.start()
	expect(await toPromise(f.actor)).toEqual({ outcome: 'unavailable' })
	expect(f.postMessage).not.toHaveBeenCalled()
	expect(f.terminate).not.toHaveBeenCalled()
	expect(f.failed).toHaveBeenCalledExactlyOnceWith('acquisition')
	expect(f.closed).not.toHaveBeenCalled()
})

it('reports native post evidence without treating an unknown post as not-issued', () => {
	const f = fixture(),
		receipts: ApplicationHostPostReceipt[] = []
	const settle = (receipt: ApplicationHostPostReceipt) => {
		receipts.push(receipt)
	}
	f.actor.start()
	f.actor.send({ type: 'SEND', message: { type: 'WRITE', id: 'one' }, settle })
	f.postMessage.mockImplementationOnce(() => {
		throw new Error('Unknown native post')
	})
	f.actor.send({ type: 'SEND', message: { type: 'WRITE', id: 'two' }, settle })
	f.actor.send({ type: 'SEND', message: { type: 'WRITE', id: 'three' }, settle })
	expect(receipts).toEqual([{ kind: 'posted' }, { kind: 'unknown' }, { kind: 'refused' }])
	expect(f.postMessage).toHaveBeenCalledTimes(3)
	expect(f.terminate).not.toHaveBeenCalled()
})
it('routes native connectivity observations through the same post admission after detachment', () => {
	const f = fixture()
	f.actor.start()
	const resources = f.configuration.mock.calls[0]?.[0]
	if (!resources) throw new Error('Missing native binding')
	resources.post({ type: 'WRITE', id: 'online' })
	expect(f.postMessage).toHaveBeenLastCalledWith({ type: 'WRITE', id: 'online' }, [])
	f.actor.send({ type: 'DETACH' })
	resources.post({ type: 'WRITE', id: 'offline' })
	expect(f.postMessage).toHaveBeenCalledTimes(2)
})

it('owns a Worker and private adapter ports even when bootstrap throws before the factory returns', async () => {
	const f = fixture(),
		bridge = new MessageChannel()
	cleanups.add(() => {
		bridge.port1.close()
		bridge.port2.close()
	})
	const close = vi.spyOn(bridge.port1, 'close')
	f.open.mockImplementation((acquisition) => {
		acquisition.worker(f.worker)
		acquisition.port(bridge.port1)
		acquisition.port(bridge.port2)
		throw new Error('Private bootstrap post failed')
	})
	f.actor.start()
	expect(await toPromise(f.actor)).toEqual({ outcome: 'unavailable' })
	expect(close).toHaveBeenCalledOnce()
	expect(f.terminate).toHaveBeenCalledOnce()
	expect(f.postMessage).not.toHaveBeenCalled()
	expect(f.detached).not.toHaveBeenCalled()
})

it('runs the adapter close callback only after genuine closure and successful native termination', () => {
	const f = fixture()
	f.actor.start()
	expect(f.finalRelease).not.toHaveBeenCalled()
	f.emit({ type: 'CLOSED' })
	expect(f.terminate).toHaveBeenCalledOnce()
	expect(f.finalRelease).toHaveBeenCalledOnce()
	const terminated = f.terminate.mock.invocationCallOrder[0],
		notified = f.finalRelease.mock.invocationCallOrder[0]
	if (terminated === undefined || notified === undefined)
		throw new Error('Missing native release order')
	expect(terminated).toBeLessThan(notified)
	const partial = fixture(true)
	partial.actor.start()
	expect(partial.terminate).toHaveBeenCalledOnce()
	expect(partial.finalRelease).not.toHaveBeenCalled()
})
it('retains private bootstrap ports in exact forced-stop custody', () => {
	const f = fixture(),
		bridge = new MessageChannel()
	cleanups.add(() => {
		bridge.port1.close()
		bridge.port2.close()
	})
	f.open.mockImplementation((acquisition) => {
		acquisition.worker(f.worker)
		acquisition.port(bridge.port1)
		acquisition.port(bridge.port2)
		return { worker: f.worker }
	})
	f.actor.start()
	f.actor.stop()
	const receipt = f.detached.mock.calls[0]?.[0]
	expect(receipt?.ports.includes(bridge.port1)).toBe(true)
	expect(receipt?.ports.includes(bridge.port2)).toBe(true)
	expect(f.terminate).not.toHaveBeenCalled()
})
it('hands off exact native custody if a consumer fault observer crashes the host actor', () => {
	const f = fixture(),
		error = new Error('Consumer observer crashed'),
		observed = vi.fn()
	f.failed.mockImplementation(() => {
		throw error
	})
	f.actor.subscribe({ error: observed })
	f.actor.start()
	f.emit({ type: 'FAILED' })
	expect(observed).toHaveBeenCalledExactlyOnceWith(error)
	expect(f.detached).toHaveBeenCalledOnce()
	expect(f.detached.mock.calls[0]?.[0].worker).toBe(f.worker)
	expect(f.terminate).not.toHaveBeenCalled()
	expect(f.closed).not.toHaveBeenCalled()
})
