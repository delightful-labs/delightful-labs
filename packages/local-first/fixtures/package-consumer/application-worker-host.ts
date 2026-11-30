import assert from 'node:assert/strict'
import { createActor, toPromise } from 'xstate'
import { createApplicationWorkerHost } from 'delightful-local-first/worker/application-host/workflow'
import type { ApplicationWorkerHostInput } from 'delightful-local-first/worker/application-host/contracts'

type Reply = { type: 'VIEW' | 'CLOSED' }
type Request = { type: 'WRITE' }
const posts: unknown[] = []
let terminations = 0,
	deliveries = 0,
	closures = 0
const worker: Worker = Object.assign(new EventTarget(), {
	onmessage: null,
	onerror: null,
	onmessageerror: null,
	postMessage(message: unknown) {
		posts.push(message)
	},
	terminate() {
		terminations++
	}
})
const input: ApplicationWorkerHostInput<Request, Reply> = {
	open: () => ({ worker }),
	configure: ({ channel }) => {
		const data = channel(),
			control = channel()
		return { message: { type: 'OPEN' }, transfers: [data.port2, control.port2] }
	},
	classify: ({ data }) => (data.type === 'CLOSED' ? { kind: 'closed' } : { kind: 'message' }),
	message: () => {
		deliveries++
	},
	postClose: (worker) => worker.postMessage({ type: 'CLOSE' }),
	failed: () => assert.fail('Unexpected native host failure'),
	closed: () => {
		closures++
	},
	retainDetached: () => assert.fail('Unexpected detached host custody')
}
const actor = createActor(createApplicationWorkerHost<Request, Reply>(), { input }).start()
try {
	assert.deepEqual(posts, [{ type: 'OPEN' }])
	worker.onmessage?.(new MessageEvent('message', { data: { type: 'VIEW' } }))
	assert.equal(deliveries, 1)
	actor.send({ type: 'SHUTDOWN' })
	actor.send({ type: 'SEND', message: { type: 'WRITE' } })
	worker.onmessage?.(new MessageEvent('message', { data: { type: 'VIEW' } }))
	assert.equal(deliveries, 1)
	assert.equal(terminations, 0)
	assert.deepEqual(posts, [{ type: 'OPEN' }, { type: 'CLOSE' }])
	worker.onmessage?.(new MessageEvent('message', { data: { type: 'CLOSED' } }))
	assert.deepEqual(await toPromise(actor), { outcome: 'closed' })
	assert.equal(terminations, 1)
	assert.equal(closures, 1)
} finally {
	actor.stop()
}
