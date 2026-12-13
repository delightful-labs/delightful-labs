import assert from 'node:assert/strict'
import { readBoundedBody } from 'delightful-local-first/http/body'
import { createActor, setup, toPromise, types, waitFor } from 'xstate'
import {
	createSharingMachine,
	selectSharingView
} from 'delightful-local-first/workspace/sharing/workflow'
import {
	captureInvitationSecret,
	readInvitationSecret
} from 'delightful-local-first/workspace/sharing/secrets'
import type { SharingMessages } from 'delightful-local-first/workspace/sharing/contracts'
import { createSharingClipboardReplyMachine } from 'delightful-local-first/workspace/sharing/clipboard'
import { createAuthorityClientOperation } from 'delightful-local-first/workspace/invitations/client'
import {
	authorityJson,
	createAuthorityRequestHandler
} from 'delightful-local-first/workspace/invitations/http'

type Call = { operationId: string }
// Window hosts in other apps reuse the finite clipboard protocol without Finance routes or stores.
const clipboardEffects: string[] = []
const clipboard = createActor(
	createSharingClipboardReplyMachine({
		subscribe: (notify) => {
			notify(true)
			return () => clipboardEffects.push('unsubscribe')
		},
		write: async () => {
			clipboardEffects.push('write')
		},
		manual: () => {
			clipboardEffects.push('manual')
		},
		reply: (outcome) => {
			clipboardEffects.push(outcome)
		},
		close: () => {
			clipboardEffects.push('close')
		}
	})
).start()
assert.deepEqual(await toPromise(clipboard), { outcome: 'completed', hostFailed: false })
assert.deepEqual(clipboardEffects, ['write', 'completed', 'close', 'unsubscribe'])
assert.deepEqual(
	await readBoundedBody(new Response('packed').body, {
		maxBytes: 6,
		signal: new AbortController().signal
	}),
	new TextEncoder().encode('packed')
)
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

// Message descriptors and fixed app bundles remain consumer values, not library policy.
type Notice = { id: string }
const notices: SharingMessages<Notice> = {
	loading: { id: 'loading' },
	offline: { id: 'offline' },
	sessionUnavailable: { id: 'session' },
	unavailable: { id: 'unavailable' },
	unknown: { id: 'unknown' },
	saved: { id: 'saved' },
	copied: { id: 'copied' },
	failed: { id: 'failed' }
}
const secret = captureInvitationSecret('s'.repeat(43))
let requests = 0
const sharing = createActor(
	createSharingMachine<'editor', Notice>({
		messages: notices,
		capability: {
			assess: () => ({ kind: 'ready' }),
			newOperationId: () => 'consumer-review',
			copy: async () => {},
			execute: async () => {
				requests += 1
				return {
					kind: 'reviewed',
					review: {
						target: {
							workspaceId: 'consumer-workspace',
							scopeId: 'consumer-resource',
							name: 'Consumer resource'
						},
						role: 'editor',
						expiresAt: 100
					}
				}
			}
		}
	}),
	{
		input: {
			scope: { binding: {}, identityId: 'consumer-identity', generation: 1, authenticated: true },
			online: true
		}
	}
)
try {
	sharing.start()
	sharing.send({ type: 'REVIEW', link: { invitationId: 'consumer-link', secret } })
	await waitFor(sharing, (snapshot) => selectSharingView(snapshot, notices).canAccept)
	assert.equal(requests, 1)
	assert.equal(
		JSON.stringify(selectSharingView(sharing.getSnapshot(), notices)).includes('s'.repeat(43)),
		false
	)
	sharing.send({ type: 'CLOSE' })
	assert.throws(() => readInvitationSecret(secret))
	sharing.send({ type: 'SHUTDOWN' })
	assert.deepEqual(await toPromise(sharing), { outcome: 'closed' })
} finally {
	sharing.stop()
	secret.release()
}
