import { afterEach, expect, it, vi } from 'vitest'
import { SimulatedClock } from 'xstate'
import { brokerHostClient, serveBrokerHost } from './broker-channel.js'

const cleanup = new Set<() => void>()
afterEach(() => {
	for (const release of cleanup) release()
	cleanup.clear()
	vi.restoreAllMocks()
})
const origin = 'https://clipper.example'
const key = 'jazz:shared-worker-generation:jazz-runtime:original'
function channel() {
	const pair = new MessageChannel()
	const closed = vi.fn()
	pair.port2.addEventListener('close', closed)
	cleanup.add(() => {
		pair.port1.close()
		pair.port2.close()
	})
	return { ...pair, closed }
}
function fixture() {
	const data = new MessageChannel(),
		control = new MessageChannel()
	const scope = crypto.randomUUID(),
		clock = new SimulatedClock()
	const native = {
		origin,
		storage: { getItem: vi.fn((): string | null => '2'), setItem: vi.fn() },
		open: vi.fn((_url: string, _name: string) => {
			const pair = channel()
			const worker = Object.assign(new EventTarget(), { port: pair.port1 })
			vi.spyOn(worker, 'removeEventListener')
			return worker
		})
	}
	const onOverdue = vi.fn(),
		onBlocked = vi.fn()
	const release = serveBrokerHost(data.port1, control.port1, scope, native)
	const client = brokerHostClient(data.port2, control.port2, scope, {
		clock,
		requestTimeoutMs: 5,
		closeTimeoutMs: 10,
		onOverdue,
		onBlocked
	})
	cleanup.add(() => {
		client.dispose()
		release()
		data.port1.close()
		control.port1.close()
	})
	return { data, control, scope, clock, native, client, onOverdue, onBlocked }
}

it('retains Clipper admission for sibling same-origin brokers and Jazz generation scopes', async () => {
	const f = fixture()
	const siblingUrl = origin + '/sibling-worker.js'
	const siblingName = 'jazz-runtime:sibling:generation-1'
	const siblingKey = key + ':sibling'
	const opened = await f.client.open(siblingUrl, siblingName)
	cleanup.add(() => opened.port.close())
	expect(await f.client.readGeneration(siblingKey)).toBe('2')
	await f.client.writeGeneration(siblingKey, '4')
	expect(f.native.open).toHaveBeenCalledExactlyOnceWith(siblingUrl, siblingName)
	expect(f.native.storage.setItem).toHaveBeenCalledExactlyOnceWith(siblingKey, '4')
	await f.client.close()
})
