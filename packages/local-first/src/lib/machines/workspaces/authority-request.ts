import { createActor, createAsyncLogic, matchesState, setup, toPromise, types } from 'xstate'
import type { OwnedOperationSpawner } from '../../contracts/owned-operation.js'
import { createOwnedOperation } from '../lifecycle/owned-operation.js'

type Shutdown = { type: 'SHUTDOWN' }
type Result = { outcome: 'response'; response: Response } | { outcome: 'disconnected' }
export type AuthorityHttpConfiguration<RequestValue, Output> = Readonly<{
	parse: (body: unknown) => RequestValue | undefined
	spawn: OwnedOperationSpawner<{ credentials: Request; request: RequestValue }, Output, Shutdown>
	/** One host projection/transfer leaf. Retain unknown native resources before returning bounded JSON. */
	respond: (output: Output) => Response | PromiseLike<Response>
}>

export function authorityJson(body: unknown, status = 200) {
	return Response.json(body, {
		status,
		headers: {
			'Cache-Control': 'no-store',
			Pragma: 'no-cache',
			'X-Content-Type-Options': 'nosniff',
			'Referrer-Policy': 'no-referrer'
		}
	})
}
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing authority HTTP resource')
	return value
}

/** A bounded native body read. No authentication, policy or application work lives here. */
async function readBody(request: Request): Promise<unknown> {
	const reader = request.body?.getReader()
	if (!reader) throw new Error('Missing request body')
	const chunks: Uint8Array[] = []
	let size = 0
	const cancel = () => {
		void reader.cancel().catch(() => {})
	}
	request.signal.addEventListener('abort', cancel, { once: true })
	try {
		request.signal.throwIfAborted()
		for (;;) {
			const result = await reader.read()
			request.signal.throwIfAborted()
			if (result.done) break
			size += result.value.length
			if (size > 16_384) throw new Error('Request body too large')
			chunks.push(result.value)
		}
		const body = new Uint8Array(size)
		let offset = 0
		for (const chunk of chunks) {
			body.set(chunk, offset)
			offset += chunk.length
		}
		return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body))
	} finally {
		request.signal.removeEventListener('abort', cancel)
		await reader.cancel().catch(() => {})
		reader.releaseLock()
	}
}

/** Same HTTP lifecycle for every consumer; native transaction lifetime stays with its authority child. */
export function createAuthorityRequestMachine<RequestValue, Output>(
	configuration: AuthorityHttpConfiguration<RequestValue, Output>
) {
	type Context = {
		resources: { request: Request | undefined; parsed: RequestValue | undefined }
		result: Result | undefined
	}
	const operation = createOwnedOperation<
		{ credentials: Request; request: RequestValue },
		Output,
		Shutdown
	>()
	const read = createAsyncLogic({ run: ({ input }: { input: Request }) => readBody(input) })
	const parse = createAsyncLogic({
		run: async ({ input }: { input: unknown }) => configuration.parse(input)
	})
	const respond = createAsyncLogic({
		run: async ({ input }: { input: Output }) => configuration.respond(input)
	})
	const fail = (status: number): Result => ({
		outcome: 'response',
		response: authorityJson({ outcome: 'unavailable' }, status)
	})
	const model = setup({
		schemas: {
			input: types<{ request: Request }>(),
			context: types<Context>(),
			output: types<Result>(),
			events: { DISCONNECT: types() },
			internalEvents: { DISCARD_RESPONSE: types() },
			children: { operation: types<import('xstate').ActorRefFrom<typeof operation>>() }
		},
		states: {
			validating: { schemas: { input: types<{ body: unknown }>() } },
			responding: { schemas: { input: types<{ output: Output; disconnected: boolean }>() } }
		},
		actors: { read, parse, operation, respond }
	})
	return model.createMachine({
		id: 'authority-http',
		initial: 'admitting',
		context: ({ input }) => ({
			resources: { request: input.request, parsed: undefined },
			result: undefined
		}),
		output: ({ context }) => required(context.result),
		states: {
			admitting: {
				type: 'choice',
				choice: ({ context }) => {
					const request = required(context.resources.request)
					if (request.signal.aborted) return { target: 'disconnected' }
					if (
						request.method !== 'POST' ||
						request.headers.get('origin') !== new URL(request.url).origin
					)
						return { target: 'responded', context: { result: fail(403) } }
					if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
						return { target: 'responded', context: { result: fail(415) } }
					return { target: 'reading' }
				}
			},
			reading: {
				initial: 'waiting',
				states: { waiting: { on: { DISCONNECT: { target: 'cancelling' } } }, cancelling: {} },
				invoke: {
					src: 'read',
					input: ({ context }) => required(context.resources.request),
					onDone: ({ event, value }) =>
						matchesState({ reading: 'cancelling' }, value)
							? { target: 'disconnected' }
							: { target: 'validating', input: { body: event.output } },
					onError: ({ value }) =>
						matchesState({ reading: 'cancelling' }, value)
							? { target: 'disconnected' }
							: { target: 'responded', context: { result: fail(400) } }
				}
			},
			validating: {
				initial: 'waiting',
				states: { waiting: { on: { DISCONNECT: { target: 'cancelling' } } }, cancelling: {} },
				invoke: {
					src: 'parse',
					input: ({ input }) => input.body,
					onDone: ({ event, value, context }) =>
						matchesState({ validating: 'cancelling' }, value)
							? { target: 'disconnected' }
							: event.output === undefined
								? { target: 'responded', context: { result: fail(400) } }
								: {
										target: 'operating',
										context: { resources: { ...context.resources, parsed: event.output } }
									},
					onError: ({ value }) =>
						matchesState({ validating: 'cancelling' }, value)
							? { target: 'disconnected' }
							: { target: 'responded', context: { result: fail(400) } }
				}
			},
			operating: {
				initial: 'waiting',
				states: {
					waiting: {
						on: {
							DISCONNECT: (_args, enq) => {
								enq.sendTo('operation', { type: 'INTERRUPT', command: { type: 'SHUTDOWN' } })
								return { target: 'cancelling' }
							}
						}
					},
					cancelling: {}
				},
				invoke: {
					id: 'operation',
					src: 'operation',
					input: ({ context }) => ({
						operationId: 'authority-http',
						input: {
							credentials: required(context.resources.request),
							request: required(context.resources.parsed)
						},
						spawn: configuration.spawn
					}),
					onDone: ({ event, value }) => {
						if (event.output.kind !== 'completed')
							return matchesState({ operating: 'cancelling' }, value)
								? { target: 'disconnected' }
								: { target: 'responded', context: { result: fail(503) } }
						return {
							target: 'responding',
							input: {
								output: event.output.output,
								disconnected: matchesState({ operating: 'cancelling' }, value)
							}
						}
					},
					onError: ({ value }) =>
						matchesState({ operating: 'cancelling' }, value)
							? { target: 'disconnected' }
							: { target: 'responded', context: { result: fail(503) } }
				}
			},
			responding: {
				initial: 'waiting',
				entry: ({ input }, enq) => {
					if (input.disconnected) enq.raise({ type: 'DISCARD_RESPONSE' })
				},
				states: {
					waiting: {
						on: { DISCONNECT: { target: 'cancelling' }, DISCARD_RESPONSE: { target: 'cancelling' } }
					},
					cancelling: { on: { DISCARD_RESPONSE: {} } }
				},
				invoke: {
					src: 'respond',
					input: ({ input }) => input.output,
					onDone: ({ event, value }, enq) => {
						if (matchesState({ responding: 'cancelling' }, value)) {
							enq(() => {
								void event.output.body?.cancel().catch(() => {})
							})
							return { target: 'disconnected' }
						}
						return {
							target: 'responded',
							context: { result: { outcome: 'response', response: event.output } }
						}
					},
					onError: ({ value }) =>
						matchesState({ responding: 'cancelling' }, value)
							? { target: 'disconnected' }
							: { target: 'responded', context: { result: fail(503) } }
				}
			},
			responded: {
				type: 'final',
				entry: () => ({ context: { resources: { request: undefined, parsed: undefined } } })
			},
			disconnected: {
				type: 'final',
				entry: () => ({
					context: {
						resources: { request: undefined, parsed: undefined },
						result: { outcome: 'disconnected' } satisfies Result
					}
				})
			}
		}
	})
}

/** Actual HTTP root boundary; callers never attach this private actor to inspection. */
export function createAuthorityRequestHandler<RequestValue, Output>(
	configuration: AuthorityHttpConfiguration<RequestValue, Output>
) {
	const machine = createAuthorityRequestMachine(configuration)
	return async (request: Request) => {
		const actor = createActor(machine, { input: { request } })
		const disconnect = () => actor.send({ type: 'DISCONNECT' })
		request.signal.addEventListener('abort', disconnect, { once: true })
		try {
			const result = await toPromise(actor.start())
			if (result.outcome === 'disconnected')
				throw new DOMException('Authority request disconnected', 'AbortError')
			return result.response
		} finally {
			request.signal.removeEventListener('abort', disconnect)
			actor.stop()
		}
	}
}
