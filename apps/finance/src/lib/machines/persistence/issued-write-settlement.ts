import { createAsyncLogic, createCallbackLogic, setup, types } from 'xstate'
import type { ActorRefFrom } from 'xstate'
import { retainFinanceIssuedWrite, type IssuedLocalWrite } from './native-custody.js'

export type IssuedWriteInput = {
	owner: object
	write: IssuedLocalWrite
	report: (transactionId: string) => void
}
type Tracking =
	| { kind: 'tracked'; transactionId: string }
	| { kind: 'failed'; phase: 'identification' | 'tracking'; error: unknown }
type Settlement = { kind: 'locallyPersisted' } | { kind: 'unresolved'; error: unknown }
export type IssuedWriteResult = { tracking: Tracking; settlement: Settlement }
/** Native receipt bookkeeping only; all lifecycle choices remain in the chart. */
function custody(input: IssuedWriteInput) {
	let identification: Promise<string> | undefined, local: Promise<unknown> | undefined
	let retain: (() => void) | undefined = () =>
		retainFinanceIssuedWrite(input.owner, { write: input.write, identification, local })
	return Object.freeze({
		identify(run: () => Promise<string>) {
			try {
				identification = Promise.resolve(run())
			} catch (error) {
				identification = Promise.reject(error)
			}
			void identification.catch(() => {})
			return identification
		},
		persist(run: () => Promise<unknown>) {
			try {
				local = Promise.resolve(run())
			} catch (error) {
				local = Promise.reject(error)
			}
			void local.catch(() => {})
			return local
		},
		clear() {
			retain = undefined
			identification = undefined
			local = undefined
		},
		handoff() {
			const recipient = retain
			retain = undefined
			recipient?.()
		}
	})
}
type Custody = ReturnType<typeof custody>
type Context = {
	input: IssuedWriteInput
	custody: Custody
	transactionId: string | undefined
	tracking: Tracking | undefined
	settlement: Settlement | undefined
}
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing issued-write observation')
	return value
}
export function issuedWriteError(result: IssuedWriteResult): unknown {
	const tracking = result.tracking.kind === 'failed' ? result.tracking.error : undefined
	const settlement = result.settlement.kind === 'unresolved' ? result.settlement.error : undefined
	return result.tracking.kind === 'failed' && result.settlement.kind === 'unresolved'
		? new AggregateError([tracking, settlement], 'Write tracking and local persistence failed')
		: result.tracking.kind === 'failed'
			? tracking
			: settlement
}
export function issuedWriteSucceeded(result: IssuedWriteResult) {
	return result.tracking.kind === 'tracked' && result.settlement.kind === 'locallyPersisted'
}
const identify = createAsyncLogic({
	run: ({ input }: { input: Context }) => input.custody.identify(() => input.input.write.txId)
})
const report = createAsyncLogic({
	run: ({ input }: { input: { report: IssuedWriteInput['report']; transactionId: string } }) =>
		Promise.resolve(input.report(input.transactionId))
})
const persist = createAsyncLogic({
	run: ({ input }: { input: Context }) =>
		input.custody.persist(() => input.input.write.wait({ tier: 'local' }))
})
const custodian = createCallbackLogic<
	{ type: string },
	{
		custody: Custody
		owner: { subscribe(observer: { error: (error: unknown) => void }): { unsubscribe(): void } }
	}
>(({ input }) => {
	const subscription = input.owner.subscribe({ error: () => input.custody.handoff() })
	return () => {
		subscription.unsubscribe()
		input.custody.handoff()
	}
})
/** Observes one already-issued write. Metadata failure never skips native settlement. */
export const issuedWriteSettlement = setup({
	schemas: {
		context: types<Context>(),
		input: types<IssuedWriteInput>(),
		output: types<IssuedWriteResult>(),
		events: { CANCEL: types(), SHUTDOWN: types() },
		children: {
			identify: types<ActorRefFrom<typeof identify>>(),
			report: types<ActorRefFrom<typeof report>>(),
			persist: types<ActorRefFrom<typeof persist>>(),
			custodian: types<ActorRefFrom<typeof custodian>>()
		}
	},
	actors: { identify, report, persist, custodian }
}).createMachine({
	context: ({ input }) => ({
		input,
		custody: custody(input),
		transactionId: undefined,
		tracking: undefined,
		settlement: undefined
	}),

	initial: 'identifying',
	output: ({ context }) => ({
		tracking: required(context.tracking),
		settlement: required(context.settlement)
	}),
	invoke: {
		src: 'custodian',
		input: ({ context, self }) => ({ custody: context.custody, owner: self })
	},
	on: { CANCEL: {}, SHUTDOWN: {} },
	states: {
		identifying: {
			invoke: {
				src: 'identify',
				input: ({ context }) => context,
				onDone: ({ event }) => ({ target: 'reporting', context: { transactionId: event.output } }),
				onError: ({ event }) => ({
					target: 'persisting',
					context: { tracking: { kind: 'failed', phase: 'identification', error: event.error } }
				})
			}
		},
		reporting: {
			invoke: {
				src: 'report',
				input: ({ context }) => ({
					report: context.input.report,
					transactionId: required(context.transactionId)
				}),
				onDone: ({ context }) => ({
					target: 'persisting',
					context: { tracking: { kind: 'tracked', transactionId: required(context.transactionId) } }
				}),
				onError: ({ event }) => ({
					target: 'persisting',
					context: { tracking: { kind: 'failed', phase: 'tracking', error: event.error } }
				})
			}
		},
		persisting: {
			invoke: {
				src: 'persist',
				input: ({ context }) => context,
				onDone: ({ context }, enq) => {
					if (context.tracking?.kind === 'tracked') enq(() => context.custody.clear())
					return { target: 'done', context: { settlement: { kind: 'locallyPersisted' } } }
				},
				onError: ({ event }) => ({
					target: 'done',
					context: { settlement: { kind: 'unresolved', error: event.error } }
				})
			}
		},
		done: { type: 'final' }
	}
})
