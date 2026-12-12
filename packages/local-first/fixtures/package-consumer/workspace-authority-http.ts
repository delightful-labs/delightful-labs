import assert from 'node:assert/strict'
import { createActor, setup, toPromise, types } from 'xstate'
import { createAuthorityClientOperation } from 'delightful-local-first/workspace/invitations/client'
import {
	authorityJson,
	createAuthorityRequestHandler
} from 'delightful-local-first/workspace/invitations/http'

type Call = { operationId: string }
const child = setup({
	schemas: {
		input: types<{ credentials: Request; request: Call }>(),
		output: types<{ receipt: string }>(),
		events: { SHUTDOWN: types() }
	}
}).createMachine({
	initial: 'done',
	output: () => ({ receipt: 'package-consumer-receipt' }),
	states: { done: { type: 'final' } }
})
const handle = createAuthorityRequestHandler<Call, { receipt: string }>({
	parse: (value) =>
		typeof value === 'object' &&
		value !== null &&
		'operationId' in value &&
		typeof value.operationId === 'string'
			? { operationId: value.operationId }
			: undefined,
	spawn: (spawn, input) => spawn(child, { input }),
	respond: (output) => authorityJson(output)
})
const response = await handle(
	new Request('https://consumer.example/api/sharing', {
		method: 'POST',
		headers: { origin: 'https://consumer.example', 'content-type': 'application/json' },
		body: JSON.stringify({ operationId: 'consumer-operation' })
	})
)
assert.equal(response.headers.get('cache-control'), 'no-store')
assert.deepEqual(await response.json(), { receipt: 'package-consumer-receipt' })

// An unrelated app binds the same finite client owner without invitation-specific identity fields.
type Scope = { attachment: object; generation: number }
type ClientRequest = Call & { workspaceId: string; scope: Scope }
type ClientIdentity = ClientRequest
type Reply = { receipt: string }
type Capability = {
	assess: (identity: ClientIdentity) => { kind: 'ready' }
	issue: (request: ClientRequest) => Promise<Reply>
}
const client = createAuthorityClientOperation<ClientIdentity, ClientRequest, Reply, Capability>({
	capture: (request) => ({ ...request }),
	identity: (request) => ({ ...request }),
	valid: (request) => request.operationId.length > 0,
	execute: (capability, request) => capability.issue(request)
})
const scope: Scope = { attachment: {}, generation: 3 }
const actor = createActor(client, {
	input: {
		request: { operationId: 'consumer-client-operation', workspaceId: 'consumer-workspace', scope },
		capability: {
			assess: () => ({ kind: 'ready' }),
			issue: async () => ({ receipt: 'consumer-client-receipt' })
		}
	}
})
try {
	actor.start()
	const completed = await toPromise(actor)
	assert.equal(completed.identity.scope, scope)
	assert.deepEqual(completed.result, {
		outcome: 'completed',
		settlement: { kind: 'confirmed', decision: { receipt: 'consumer-client-receipt' } }
	})
	assert.deepEqual(actor.getSnapshot().context.resources, {
		request: undefined,
		capability: undefined
	})
} finally {
	actor.stop()
}
