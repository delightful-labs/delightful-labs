import { createCallbackLogic, setup, types } from 'xstate'
import { REALM_CLOSE_POLICY, type RealmCloseIssue } from '../machines/lifecycle/realm-close.js'

export type WindowClientReport<View, Issue> =
	| { type: 'VIEW'; view: View }
	| { type: 'RECEIVED'; operationId: string }
	| { type: 'CLOSED' }
	| { type: 'FAILED'; issue?: Issue }
export type WindowClientTransport<Message> = {
	initialize: () => void
	send: (message: Message, transfers: Transferable[]) => void
	detach: () => void
	shutdown: () => void
	release: () => void
}
/** The app maps its protocol and native effects; this owner alone admits UI
 * commands/views, drains on detach, and releases after the actual CLOSED receipt. */
export function createWindowClientMachine<
	Message,
	View,
	Issue = RealmCloseIssue,
	Pending extends { operationId: string } = { operationId: string }
>() {
	type Input = {
		open: (
			report: (event: WindowClientReport<View, Issue>) => void
		) => WindowClientTransport<Message>
		publish: (view: View) => void
		failed: (issue?: Issue) => void
		overdue: Issue
		closed?: () => void
		track?: (message: Message) => Pending | undefined
		closeTimeoutMs?: number
	}
	type Command =
		| { type: 'SEND'; message: Message; transfers?: Transferable[] }
		| { type: 'SHUTDOWN' | 'DETACH' }
	const resource = createCallbackLogic<Command, Input>(({ input, receive, sendBack }) => {
		const transport = input.open(sendBack)
		receive((event) => {
			try {
				if (event.type === 'SEND') transport.send(event.message, event.transfers ?? [])
				else if (event.type === 'SHUTDOWN') transport.shutdown()
				else transport.detach()
			} catch {
				sendBack({ type: 'FAILED' })
			}
		})
		try {
			transport.initialize()
		} catch {
			sendBack({ type: 'FAILED' })
		}
		return transport.release
	})
	type Context = { options: Input; record: { pending: Pending[] } }
	return setup({
		schemas: {
			input: types<Input>(),
			context: types<Context>(),
			events: {
				SEND: types<{ message: Message; transfers?: Transferable[] }>(),
				SHUTDOWN: types(),
				CLOSED: types(),
				VIEW: types<{ view: View }>(),
				RECEIVED: types<{ operationId: string }>(),
				FAILED: types<{ issue?: Issue }>()
			},
			children: { resource: types<import('xstate').ActorRefFrom<typeof resource>>() }
		},
		actors: { resource }
	}).createMachine({
		id: 'window-client',
		initial: 'attached',
		context: ({ input }) => ({ options: input, record: { pending: [] } }),
		invoke: {
			id: 'resource',
			src: 'resource',
			input: ({ context }) => context.options,
			onError: ({ context }, enq) => {
				enq(() => context.options.failed())
				return { target: '.unavailable' }
			}
		},
		states: {
			attached: {
				on: {
					VIEW: ({ context, event }, enq) => enq(() => context.options.publish(event.view)),
					SEND: ({ context, event }, enq) => {
						enq.sendTo('resource', event)
						const pending = context.options.track?.(event.message)
						return pending
							? { context: { record: { pending: [...context.record.pending, pending] } } }
							: {}
					},
					RECEIVED: ({ context, event }) => ({
						context: {
							record: {
								pending: context.record.pending.filter(
									(item) => item.operationId !== event.operationId
								)
							}
						}
					}),
					SHUTDOWN: (_, enq) => {
						enq.sendTo('resource', { type: 'SHUTDOWN' })
						return { target: 'draining' }
					},
					CLOSED: { target: 'closed' },
					FAILED: ({ context, event }, enq) => {
						enq(() => context.options.failed(event.issue))
						return { target: 'failed' }
					}
				}
			},
			draining: {
				timeout: ({ context }) => context.options.closeTimeoutMs ?? REALM_CLOSE_POLICY.clientMs,
				onTimeout: ({ context }, enq) => {
					enq(() => context.options.failed(context.options.overdue))
					return { target: 'failed' }
				},
				on: {
					CLOSED: { target: 'closed' },
					FAILED: ({ context, event }, enq) => {
						enq(() => context.options.failed(event.issue))
						return { target: 'failed' }
					}
				}
			},
			failed: {
				entry: (_, enq) => enq.sendTo('resource', { type: 'DETACH' }),
				on: {
					CLOSED: { target: 'closed' },
					SHUTDOWN: (_, enq) => {
						enq.sendTo('resource', { type: 'SHUTDOWN' })
						return { target: 'draining' }
					}
				}
			},
			unavailable: { on: { CLOSED: { target: 'closed' } } },
			closed: { type: 'final', entry: ({ context }, enq) => enq(() => context.options.closed?.()) }
		}
	})
}
