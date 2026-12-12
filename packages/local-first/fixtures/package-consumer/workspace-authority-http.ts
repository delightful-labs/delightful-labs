import assert from 'node:assert/strict'
import { setup, types } from 'xstate'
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
