import { createAsyncLogic, setup, types, type InputFrom } from 'xstate'
import { sessionCloseMachine } from 'delightful-local-first/session/runtime'

/** Offscreen owns its SDK session and selection store through actual closure. */
export const accountCloseMachine = setup({
	schemas: {
		input: types<{
			session: InputFrom<typeof sessionCloseMachine>
			closeStore: () => Promise<void>
		}>(),
		context: types<{
			session: InputFrom<typeof sessionCloseMachine>
			closeStore: () => Promise<void>
			outcome: 'closed' | 'failed'
		}>(),
		output: types<{ outcome: 'closed' | 'failed' }>()
	},
	actors: {
		session: sessionCloseMachine,
		store: createAsyncLogic<void, () => Promise<void>>({ run: ({ input }) => input() })
	}
}).createMachine({
	id: 'extension-account-close',
	context: ({ input }) => ({ ...input, outcome: 'failed' }),
	initial: 'session',
	output: ({ context }) => ({ outcome: context.outcome }),
	states: {
		session: {
			invoke: {
				src: 'session',
				input: ({ context }) => context.session,
				onDone: ({ event }) =>
					event.output.outcome === 'closed' ? { target: 'store' } : { target: 'settled' },
				onError: { target: 'settled' }
			}
		},
		store: {
			invoke: {
				src: 'store',
				input: ({ context }) => context.closeStore,
				onDone: { target: 'settled', context: { outcome: 'closed' } },
				onError: { target: 'settled' }
			}
		},
		settled: { type: 'final' }
	}
})
