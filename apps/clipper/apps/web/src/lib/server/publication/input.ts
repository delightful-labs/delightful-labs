import { createAsyncLogic, matchesState, setup, types, type StateValue } from 'xstate'
import { z } from 'zod'
import { readPublicationInput } from './http.js'

type InputResult<Selection> =
	| { kind: 'ready'; selection: Selection }
	| { kind: 'invalid' | 'failed' | 'disconnected' }

export function publicationInputTransition<Selection>(
	result: InputResult<Selection>
):
	| { target: 'readingAccess'; context: { selection: Selection } }
	| { target: 'invalid' | 'failed' | 'disconnected' } {
	if (result.kind === 'ready')
		return { target: 'readingAccess', context: { selection: result.selection } }
	return { target: result.kind }
}

function interruptedInput(value: StateValue): 'disconnected' | 'failed' | undefined {
	if (matchesState({ reading: 'disconnecting' }, value)) return 'disconnected'
	if (matchesState({ reading: 'cancelling' }, value)) return 'failed'
}

/** One native body-read lifetime, shared by preview and publish. Interruption
 * keeps the invocation alive until native stream cancellation has settled. */
export function createPublicationInput<Schema extends z.ZodType>(schema: Schema, limit: number) {
	type Selection = z.output<Schema>
	type Context = { request: Request; controller: AbortController; result: InputResult<Selection> }
	const read = createAsyncLogic({
		run: ({ input, signal }: { input: Context; signal: AbortSignal }) =>
			readPublicationInput(
				input.request,
				AbortSignal.any([input.request.signal, input.controller.signal, signal]),
				schema,
				limit
			)
	})
	return setup({
		schemas: {
			input: types<{ request: Request }>(),
			context: types<Context>(),
			output: types<InputResult<Selection>>(),
			events: { REQUEST_DEADLINE: types(), DISCONNECT: types() }
		},
		actors: { read }
	}).createMachine({
		id: 'publication-input',
		context: ({ input }) => ({
			...input,
			controller: new AbortController(),
			result: { kind: 'invalid' }
		}),
		initial: 'reading',
		output: ({ context }) => context.result,
		states: {
			reading: {
				initial: 'waiting',
				states: {
					waiting: {},
					cancelling: { on: { REQUEST_DEADLINE: {} } },
					disconnecting: { on: { REQUEST_DEADLINE: {}, DISCONNECT: {} } }
				},
				on: {
					REQUEST_DEADLINE: ({ context }, enq) => {
						enq(() => context.controller.abort())
						return { target: '.cancelling' }
					},
					DISCONNECT: ({ context }, enq) => {
						enq(() => context.controller.abort())
						return { target: '.disconnecting' }
					}
				},
				invoke: {
					src: 'read',
					input: ({ context }) => context,
					onDone: ({ event, value }) => {
						const interruption = interruptedInput(value)
						return {
							target: 'done',
							context: {
								result: interruption
									? { kind: interruption }
									: { kind: 'ready', selection: event.output }
							}
						}
					},
					onError: ({ value }) => ({
						target: 'done',
						context: { result: { kind: interruptedInput(value) ?? 'invalid' } }
					})
				}
			},
			done: { type: 'final' }
		}
	})
}
