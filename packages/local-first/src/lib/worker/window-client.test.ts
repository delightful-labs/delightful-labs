import { afterEach, expect, it, vi } from 'vitest'
import { createActor, SimulatedClock } from 'xstate'
import { createWindowClientMachine, type WindowClientReport } from './window-client.js'

const roots = new Set<{ stop: () => void }>()
afterEach(() => {
	for (const root of roots) root.stop()
	roots.clear()
})
function fixture() {
	const clock = new SimulatedClock()
	let publish: (event: WindowClientReport<string, string>) => void = () => {}
	const transport = {
		initialize: vi.fn(),
		send: vi.fn(),
		detach: vi.fn(),
		shutdown: vi.fn(),
		release: vi.fn()
	}
	const view = vi.fn(),
		failed = vi.fn(),
		closed = vi.fn()
	const actor = createActor(createWindowClientMachine<{ operationId: string }, string, string>(), {
		clock,
		input: {
			open: (report) => {
				publish = report
				return transport
			},
			publish: view,
			failed,
			closed,
			overdue: 'overdue',
			closeTimeoutMs: 5,
			track: (message) => message
		}
	})
	roots.add(actor)
	return {
		actor,
		clock,
		transport,
		view,
		failed,
		closed,
		publish: (event: WindowClientReport<string, string>) => publish(event)
	}
}
it('tracks admitted commands and withdraws delivery while retaining the actual close receipt', () => {
	const f = fixture()
	f.actor.start()
	expect(f.transport.initialize).toHaveBeenCalledOnce()
	f.actor.send({ type: 'SEND', message: { operationId: 'operation' } })
	expect(f.transport.send).toHaveBeenCalledOnce()
	expect(f.actor.getSnapshot().context.record.pending).toEqual([{ operationId: 'operation' }])
	f.publish({ type: 'RECEIVED', operationId: 'old' })
	expect(f.actor.getSnapshot().context.record.pending).toHaveLength(1)
	f.publish({ type: 'RECEIVED', operationId: 'operation' })
	expect(f.actor.getSnapshot().context.record.pending).toEqual([])
	f.publish({ type: 'VIEW', view: 'visible' })
	expect(f.view).toHaveBeenCalledExactlyOnceWith('visible')
	f.actor.send({ type: 'SHUTDOWN' })
	f.actor.send({ type: 'SHUTDOWN' })
	f.actor.send({ type: 'SEND', message: { operationId: 'late' } })
	f.publish({ type: 'VIEW', view: 'withdrawn' })
	expect(f.transport.shutdown).toHaveBeenCalledOnce()
	expect(f.transport.send).toHaveBeenCalledOnce()
	expect(f.view).toHaveBeenCalledOnce()
	f.clock.increment(5)
	expect(f.failed).toHaveBeenCalledExactlyOnceWith('overdue')
	expect(f.transport.release).not.toHaveBeenCalled()
	f.publish({ type: 'CLOSED' })
	expect(f.actor.getSnapshot().status).toBe('done')
	expect(f.transport.release).toHaveBeenCalledOnce()
	expect(f.closed).toHaveBeenCalledOnce()
})
it.each(['initialize', 'send'] satisfies ('initialize' | 'send')[])(
	'retains transport custody after native %s throws',
	(operation) => {
		const f = fixture()
		f.transport[operation].mockImplementation(() => {
			throw new Error('native failure')
		})
		f.actor.start()
		if (operation === 'send') f.actor.send({ type: 'SEND', message: { operationId: 'issued' } })
		expect(f.actor.getSnapshot().matches('failed')).toBe(true)
		expect(f.failed).toHaveBeenCalledOnce()
		expect(f.transport.release).not.toHaveBeenCalled()
		f.actor.send({ type: 'SHUTDOWN' })
		expect(f.transport.shutdown).toHaveBeenCalledOnce()
		f.publish({ type: 'CLOSED' })
		expect(f.transport.release).toHaveBeenCalledOnce()
	}
)
