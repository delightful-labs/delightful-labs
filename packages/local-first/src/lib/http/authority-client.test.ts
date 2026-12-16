import { createServer, type ServerResponse } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createAuthorityClientOperation, requestAuthority } from './authority-client.js'
import type { InvitationEvent } from '../contracts/workspace-invitation.js'

type Reply = { operationId: string; outcome: 'applied' }
const reply = { operationId: 'original-operation', outcome: 'applied' } satisfies Reply
const received: {
	accountId: string | undefined
	authorization: string | undefined
	body: string
}[] = []
let origin: string
let held: ReturnType<typeof Promise.withResolvers<ServerResponse>>
const server = createServer(async (request, response) => {
	let body = ''
	for await (const chunk of request) body += chunk
	const accountId = request.headers['x-delightful-account-id']
	received.push({
		accountId: typeof accountId === 'string' ? accountId : undefined,
		authorization: request.headers.authorization,
		body
	})
	if (request.url === '/hold') {
		held.resolve(response)
		return
	}
	if (request.url === '/disconnect') {
		response.destroy()
		return
	}
	if (request.url === '/partial') {
		response.setHeader('Content-Type', 'application/json')
		response.write('{"operationId":')
		return
	}
	if (request.url === '/failure') response.statusCode = 500
	response.setHeader('Content-Type', request.url === '/html' ? 'text/html' : 'application/json')
	if (request.url === '/oversized')
		response.end(JSON.stringify({ operationId: 'x'.repeat(20_000) }))
	else if (request.url === '/malformed') response.end(Uint8Array.from([0xff, 0xfe]))
	else if (request.url === '/mismatched')
		response.end(JSON.stringify({ ...reply, operationId: 'other-operation' }))
	else response.end(JSON.stringify(reply))
})
beforeAll(async () => {
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject)
		server.listen(0, '127.0.0.1', resolve)
	})
	const address = server.address()
	if (!address || typeof address === 'string') throw new Error('Missing disposable HTTP endpoint')
	origin = `http://127.0.0.1:${address.port}`
})
afterAll(async () => {
	server.closeAllConnections()
	await new Promise<void>((resolve, reject) =>
		server.close((error) => (error ? reject(error) : resolve()))
	)
})
function parse(body: unknown): Reply | undefined {
	if (typeof body !== 'object' || body === null || !('operationId' in body) || !('outcome' in body))
		return
	return body.operationId === reply.operationId && body.outcome === reply.outcome
		? { ...reply }
		: undefined
}
function send(path: string, timeoutMs = 30_000) {
	return requestAuthority(
		{
			endpoint: origin + path,
			accountId: 'expected-account',
			timeoutMs,
			body: { operationId: reply.operationId }
		},
		parse
	)
}

describe('shared authority client exchange', () => {
	it('carries a selected device proof only in the native authorization header', async () => {
		expect(
			await requestAuthority(
				{
					endpoint: origin + '/success',
					accountId: 'expected-account',
					deviceAccountProof: 'synthetic-native-proof',
					body: { operationId: reply.operationId }
				},
				parse
			)
		).toEqual(reply)
		expect(received.at(-1)).toEqual({
			accountId: 'expected-account',
			authorization: 'Bearer synthetic-native-proof',
			body: JSON.stringify({ operationId: reply.operationId })
		})
		await send('/success')
		expect(received.at(-1)?.authorization).toBeUndefined()
	})
	it('sends the current account correlation and exact intent using a native HTTP request', async () => {
		expect(await send('/success')).toEqual(reply)
		expect(received.at(-1)).toEqual({
			accountId: 'expected-account',
			body: JSON.stringify({ operationId: reply.operationId })
		})
	})
	it.each(['/html', '/oversized', '/malformed', '/mismatched', '/failure'])(
		'refuses an unconfirmed %s reply',
		async (path) => {
			await expect(send(path)).rejects.toThrow()
		}
	)
	type Request = { operationId: string; workspaceId: string; path: string }
	type Identity = Pick<Request, 'operationId' | 'workspaceId'>
	type Capability = {
		assess: () => { kind: 'ready' }
		execute: (request: Request) => Promise<Reply>
	}
	const machine = createAuthorityClientOperation<Identity, Request, Reply, Capability>({
		capture: (request) => ({ ...request }),
		identity: ({ operationId, workspaceId }) => ({ operationId, workspaceId }),
		valid: (request) => request.operationId.length > 0,
		execute: (capability, request) => capability.execute(request)
	})
	function actorFor(path: string, timeoutMs = 30_000) {
		return createActor(machine, {
			input: {
				request: { operationId: reply.operationId, workspaceId: 'workspace', path },
				capability: {
					assess: () => ({ kind: 'ready' }),
					execute: (request) => send(request.path, timeoutMs)
				}
			}
		})
	}
	it.each(['/hold', '/partial'])(
		'bounds a native %s response without replaying or confirming a write',
		async (path) => {
			held = Promise.withResolvers<ServerResponse>()
			const before = received.length
			const actor = actorFor(path, 1000)
			try {
				const result = await toPromise(actor.start())
				expect(result.result).toEqual({ outcome: 'failed', settlement: { kind: 'unknown' } })
				expect(received.length - before).toBe(1)
				expect(actor.getSnapshot().context.resources).toEqual({
					request: undefined,
					capability: undefined
				})
			} finally {
				actor.stop()
			}
		}
	)
	const interruptions = [
		{ events: [{ type: 'CANCEL' }], outcome: 'cancelled' },
		{
			events: [{ type: 'CANCEL' }, { type: 'INVALIDATE' }, { type: 'CANCEL' }],
			outcome: 'scopeChanged'
		},
		{
			events: [{ type: 'SHUTDOWN' }, { type: 'CANCEL' }, { type: 'INVALIDATE' }],
			outcome: 'closed'
		},
		{
			events: [
				{ type: 'CANCEL' },
				{ type: 'INVALIDATE' },
				{ type: 'SHUTDOWN' },
				{ type: 'CANCEL' }
			],
			outcome: 'closed'
		}
	] satisfies {
		events: InvitationEvent[]
		outcome: 'cancelled' | 'scopeChanged' | 'closed'
	}[]
	it.each(interruptions)(
		'drains an issued command with $outcome priority',
		async ({ events, outcome }) => {
			held = Promise.withResolvers<ServerResponse>()
			const actor = actorFor('/hold')
			const before = received.length
			try {
				actor.start()
				const response = await held.promise
				for (const event of events) actor.send(event)
				expect(actor.getSnapshot().status).toBe('active')
				expect(actor.getSnapshot().context.resources.request).toBeDefined()
				response.setHeader('Content-Type', 'application/json')
				response.end(JSON.stringify(reply))
				const result = await toPromise(actor)
				expect(result).toEqual({
					identity: { operationId: reply.operationId, workspaceId: 'workspace' },
					result: { outcome, settlement: { kind: 'confirmed', decision: reply } }
				})
				expect(received.length - before).toBe(1)
				expect(actor.getSnapshot().context.resources).toEqual({
					request: undefined,
					capability: undefined
				})
			} finally {
				actor.stop()
			}
		}
	)
	it('keeps the original operation unknown after disconnect without replaying it', async () => {
		const before = received.length
		const actor = actorFor('/disconnect')
		try {
			actor.start()
			const result = await toPromise(actor)
			expect(result).toEqual({
				identity: { operationId: reply.operationId, workspaceId: 'workspace' },
				result: { outcome: 'failed', settlement: { kind: 'unknown' } }
			})
			expect(received.length - before).toBe(1)
			expect(actor.getSnapshot().context.resources).toEqual({
				request: undefined,
				capability: undefined
			})
		} finally {
			actor.stop()
		}
	})
})
