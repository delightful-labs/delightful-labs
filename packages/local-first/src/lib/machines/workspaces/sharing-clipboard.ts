import { createAsyncLogic, createCallbackLogic, setup, types } from 'xstate'

export type SharingClipboardOutcome = 'completed' | 'manual' | 'failed'
export type SharingClipboardHost = Readonly<{
	/** Observe the request's exact identity, attachment and invitation scope. */
	subscribe: (notify: (current: boolean) => void) => () => void
	write: () => PromiseLike<void>
	manual: () => void
	reply: (outcome: SharingClipboardOutcome) => void
	close: () => void
}>
type Context = {
	current: boolean | undefined
	outcome: SharingClipboardOutcome
	hostFailed: boolean
}

/** Finite Window-only effect owner. Bearer text stays inside host I/O closures;
 * snapshots and replies contain only scope facts and non-secret outcomes.
 * Scope loss drains an issued native write without offering a stale fallback. */
export function createSharingClipboardReplyMachine(host: SharingClipboardHost) {
	return setup({
		schemas: {
			context: types<Context>(),
			events: { SCOPE: types<{ current: boolean }>() },
			output: types<{ outcome: SharingClipboardOutcome; hostFailed: boolean }>()
		},
		actors: {
			observe: createCallbackLogic(({ sendBack }) =>
				host.subscribe((current) => sendBack({ type: 'SCOPE', current }))
			),
			write: createAsyncLogic({ run: async () => host.write() }),
			manual: createAsyncLogic({ run: async () => host.manual() }),
			reply: createAsyncLogic<void, SharingClipboardOutcome>({
				run: async ({ input }) => host.reply(input)
			}),
			close: createAsyncLogic({ run: async () => host.close() })
		}
	}).createMachine({
		id: 'sharing-clipboard-reply',
		initial: 'awaitingScope',
		context: { current: undefined, outcome: 'failed', hostFailed: false },
		output: ({ context }) => ({ outcome: context.outcome, hostFailed: context.hostFailed }),
		invoke: {
			src: 'observe',
			onError: ({ context }) => {
				if (context.current === undefined)
					return { target: '.replying', context: { current: false, hostFailed: true } }
				return { context: { current: false, hostFailed: true } }
			}
		},
		on: {
			SCOPE: ({ context, event }) => ({
				// Once this request loses its scope, a later A -> B -> A cannot restore it.
				context: { current: context.current === true && event.current }
			})
		},
		states: {
			awaitingScope: {
				on: {
					SCOPE: ({ event }) => {
						if (event.current) return { target: 'writing', context: { current: true } }
						return { target: 'replying', context: { current: false } }
					}
				}
			},
			writing: {
				invoke: {
					src: 'write',
					onDone: { target: 'replying', context: { outcome: 'completed' } },
					onError: ({ context }) => {
						if (context.current) return { target: 'showingManual' }
						return { target: 'replying' }
					}
				}
			},
			showingManual: {
				invoke: {
					src: 'manual',
					onDone: ({ context }) => {
						if (context.current) return { target: 'replying', context: { outcome: 'manual' } }
						return { target: 'replying' }
					},
					onError: { target: 'replying', context: { hostFailed: true } }
				}
			},
			replying: {
				invoke: {
					src: 'reply',
					input: ({ context }) => context.outcome,
					onDone: { target: 'closing' },
					onError: { target: 'closing', context: { hostFailed: true } }
				}
			},
			closing: {
				invoke: {
					src: 'close',
					onDone: { target: 'done' },
					onError: { target: 'done', context: { hostFailed: true } }
				}
			},
			done: { type: 'final' }
		}
	})
}
