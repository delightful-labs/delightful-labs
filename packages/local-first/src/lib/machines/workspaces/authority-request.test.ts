import { afterEach, expect, it, vi } from 'vitest'
import { createActor, createAsyncLogic, setup, toPromise, types } from 'xstate'
import { authorityJson, createAuthorityRequestMachine } from './authority-request.js'
import type { AuthorityHttpConfiguration } from './authority-request.js'

type Call = { operationId: string }
type Output = { receipt: string }
const actors = new Set<{ stop(): void }>()
afterEach(() => {
	for (const actor of actors) actor.stop()
	actors.clear()
})
function request(
	body = '{"operationId":"synthetic-operation"}',
	origin = 'https://app.example',
	signal?: AbortSignal
) {
	return new Request('https://app.example/api/sharing', {
		method: 'POST',
		headers: { origin, 'content-type': 'application/json' },
		body,
		...(signal ? { signal } : {})
	})
}
function fixture() {
	const pending = Promise.withResolvers<Output>()
	const interrupted = vi.fn(),
		issued = vi.fn(() => pending.promise)
	const child = setup({
		schemas: {
			input: types<{ credentials: Request; request: Call }>(),
			output: types<Output>(),
			events: { SHUTDOWN: types() }
		},
		actors: { work: createAsyncLogic({ run: issued }) }
	}).createMachine({
		initial: 'working',
		output: () => ({ receipt: 'bounded-receipt' }),
		states: {
			working: {
				invoke: { src: 'work', onDone: { target: 'done' }, onError: { target: 'done' } },
				on: { SHUTDOWN: (_args, enq) => enq(interrupted) }
			},
			done: { type: 'final' }
		}
	})
	const parse = vi.fn((body: unknown) => {
		if (
			typeof body === 'object' &&
			body !== null &&
			'operationId' in body &&
			typeof body.operationId === 'string'
		)
			return { operationId: body.operationId }
		return undefined
	})
	const respond = vi.fn((output: Output) => authorityJson(output))
	const spawn: AuthorityHttpConfiguration<Call, Output>['spawn'] = (spawn, input) =>
		spawn(child, { input })
	const configuration = { parse, respond, spawn }
	const machine = createAuthorityRequestMachine(configuration)
	function start(httpRequest = request()) {
		const actor = createActor(machine, { input: { request: httpRequest } })
		actors.add(actor)
		return actor.start()
	}
	return { start, pending, interrupted, issued, parse, respond }
}

it('rejects a foreign origin before parsing or spawning authority work', async () => {
	const f = fixture(),
		actor = f.start(request(undefined, 'https://foreign.example'))
	const result = await toPromise(actor)
	if (result.outcome !== 'response') throw new Error('Missing refused response')
	expect(result.response.status).toBe(403)
	expect(f.parse).not.toHaveBeenCalled()
	expect(f.issued).not.toHaveBeenCalled()
})
it.each(['not json', '{"unexpected":true}', JSON.stringify({ operationId: 'x'.repeat(17_000) })])(
	'rejects malformed or oversized input before effects',
	async (body) => {
		const f = fixture(),
			result = await toPromise(f.start(request(body)))
		if (result.outcome !== 'response') throw new Error('Missing invalid response')
		expect(result.response.status).toBe(400)
		expect(f.issued).not.toHaveBeenCalled()
	}
)
it('returns only the configured projection and clears private request context', async () => {
	const f = fixture(),
		actor = f.start()
	await vi.waitFor(() => expect(f.issued).toHaveBeenCalledOnce())
	f.pending.resolve({ receipt: 'bounded-receipt' })
	const result = await toPromise(actor)
	if (result.outcome !== 'response') throw new Error('Missing projected response')
	expect(await result.response.json()).toEqual({ receipt: 'bounded-receipt' })
	expect(result.response.headers.get('cache-control')).toBe('no-store')
	expect(actor.getSnapshot().context.resources).toEqual({ request: undefined, parsed: undefined })
})
it('keeps a disconnected body read owned until native cancellation finishes', async () => {
	const f = fixture(),
		controller = new AbortController()
	const cancelled = Promise.withResolvers<void>(),
		release = Promise.withResolvers<void>()
	const init: RequestInit & { duplex: 'half' } = {
		method: 'POST',
		headers: { origin: 'https://app.example', 'content-type': 'application/json' },
		signal: controller.signal,
		duplex: 'half',
		body: new ReadableStream<Uint8Array>({
			cancel: () => {
				cancelled.resolve()
				return release.promise
			}
		})
	}
	const http = new Request('https://app.example/api/sharing', init)
	const actor = f.start(http)
	try {
		controller.abort()
		actor.send({ type: 'DISCONNECT' })
		await cancelled.promise
		expect(actor.getSnapshot().status).toBe('active')
		expect(f.issued).not.toHaveBeenCalled()
	} finally {
		release.resolve()
	}
	expect(await toPromise(actor)).toEqual({ outcome: 'disconnected' })
	expect(http.body?.locked).toBe(false)
})
it('drains issued authority work on disconnect and projects custody before ending the request', async () => {
	const f = fixture(),
		controller = new AbortController(),
		actor = f.start(request(undefined, undefined, controller.signal))
	await vi.waitFor(() => expect(f.issued).toHaveBeenCalledOnce())
	controller.abort()
	actor.send({ type: 'DISCONNECT' })
	expect(f.interrupted).toHaveBeenCalledOnce()
	expect(actor.getSnapshot().status).toBe('active')
	expect(f.respond).not.toHaveBeenCalled()
	f.pending.resolve({ receipt: 'bounded-receipt' })
	expect(await toPromise(actor)).toEqual({ outcome: 'disconnected' })
	expect(f.respond).toHaveBeenCalledOnce()
})
