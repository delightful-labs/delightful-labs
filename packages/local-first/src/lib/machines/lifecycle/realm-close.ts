import { createAsyncLogic, setup, types, matchesState, type SnapshotFrom } from 'xstate'
import type { SessionRuntimeConnection } from '../../contracts/session-runtime.js'
import type { WorkerHostClosed } from '../../contracts/worker-channel.js'
import { sessionCloseMachine, selectSessionCloseStage } from '../identity/session-close.js'
import { canCloseDetachedTransactions } from '../../transactions/detached.js'
import { required } from '../../required.js'

/** Feedback deadlines never release a resource or replace a native receipt. */
export const REALM_CLOSE_POLICY: Readonly<{
	drainMs: number
	acquisitionMs: number
	sessionCloseMs: number
	clientMs: number
}> = Object.freeze({
	drainMs: 30_000,
	acquisitionMs: 30_000,
	sessionCloseMs: 30_000,
	clientMs: 45_000
})
export type RealmCloseIssue<Stage extends string = never> = Readonly<{
	stage: 'application' | 'acquisition' | 'session' | 'account-store' | 'broker' | 'realm' | Stage
	reason: 'overdue' | 'failed' | 'custody'
}>
type Input = {
	session: SessionRuntimeConnection
	closeAccountStore?: () => Promise<void>
	broker?: { identity: WorkerHostClosed; close: () => Promise<WorkerHostClosed> }
	closePolicy?: Partial<typeof REALM_CLOSE_POLICY>
}
type Result =
	| { outcome: 'closed'; issue: RealmCloseIssue | undefined }
	| { outcome: 'failed'; issue: RealmCloseIssue }
type Context = Input & { issue: RealmCloseIssue | undefined; result: Result | undefined }
const actors = {
	custody: createAsyncLogic({ run: async () => canCloseDetachedTransactions() }),
	session: sessionCloseMachine,
	store: createAsyncLogic({ run: ({ input }: { input: () => Promise<void> }) => input() }),
	broker: createAsyncLogic({
		run: ({ input }: { input: NonNullable<Input['broker']> }) => input.close()
	})
}
/** Domain drains precede this owner. It alone closes session, store and native
 * broker, retaining an overdue invocation until the actual receipt arrives. */
export const realmCloseMachine = setup({
	schemas: {
		input: types<Input>(),
		context: types<Context>(),
		output: types<Result>(),
		events: {},
		internalEvents: { SESSION_CLOSE_STAGE: types<{ stage: 'acquisition' | 'session' }>() }
	},
	actors,
	delays: {
		acquisition: ({ context }) =>
			context.closePolicy?.acquisitionMs ?? REALM_CLOSE_POLICY.acquisitionMs,
		session: ({ context }) =>
			context.closePolicy?.sessionCloseMs ?? REALM_CLOSE_POLICY.sessionCloseMs
	}
}).createMachine({
	id: 'realm-close',
	context: ({ input }) => ({ ...input, issue: undefined, result: undefined }),
	initial: 'custody',
	output: ({ context }) => required(context.result),
	states: {
		custody: {
			invoke: {
				src: 'custody',
				onDone: ({ event }) =>
					event.output
						? { target: 'closingSession' }
						: { target: 'failed', context: { issue: { stage: 'application', reason: 'custody' } } },
				onError: {
					target: 'failed',
					context: { issue: { stage: 'application', reason: 'custody' } }
				}
			}
		},
		closingSession: {
			initial: 'acquisition',
			invoke: {
				src: 'session',
				input: ({ context }) => context.session,
				onSnapshot: ({ event }, enq) =>
					enq.raise({
						type: 'SESSION_CLOSE_STAGE',
						stage: selectSessionCloseStage(event.snapshot)
					}),
				onDone: ({ event, context }) =>
					event.output.outcome === 'closed'
						? {
								target: context.closeAccountStore
									? 'closingAccountStore'
									: context.broker
										? 'closingBroker'
										: 'closed'
							}
						: { target: 'failed', context: { issue: { stage: 'session', reason: 'failed' } } },
				onError: { target: 'failed', context: { issue: { stage: 'session', reason: 'failed' } } }
			},
			on: {
				SESSION_CLOSE_STAGE: ({ event, value }) =>
					event.stage === 'session' && matchesState({ closingSession: 'acquisition' }, value)
						? { target: '.session' }
						: undefined
			},
			states: {
				acquisition: {
					initial: 'waiting',
					states: {
						waiting: {
							timeout: 'acquisition',
							onTimeout: {
								target: 'overdue',
								context: { issue: { stage: 'acquisition', reason: 'overdue' } }
							}
						},
						overdue: {}
					}
				},
				session: {
					initial: 'waiting',
					states: {
						waiting: {
							timeout: 'session',
							onTimeout: ({ context }) => ({
								target: 'overdue',
								context: { issue: context.issue ?? { stage: 'session', reason: 'overdue' } }
							})
						},
						overdue: {}
					}
				}
			}
		},
		closingAccountStore: {
			invoke: {
				src: 'store',
				input: ({ context }) => required(context.closeAccountStore),
				onDone: ({ context }) => ({ target: context.broker ? 'closingBroker' : 'closed' }),
				onError: {
					target: 'failed',
					context: { issue: { stage: 'account-store', reason: 'failed' } }
				}
			}
		},
		closingBroker: {
			invoke: {
				src: 'broker',
				input: ({ context }) => required(context.broker),
				onDone: ({ context, event }) => {
					const expected = required(context.broker).identity
					return event.output.scope === expected.scope &&
						event.output.requestId === expected.requestId
						? { target: 'closed' }
						: { target: 'failed', context: { issue: { stage: 'broker', reason: 'failed' } } }
				},
				onError: { target: 'failed', context: { issue: { stage: 'broker', reason: 'failed' } } }
			}
		},
		closed: {
			type: 'final',
			entry: ({ context }) => ({ context: { result: { outcome: 'closed', issue: context.issue } } })
		},
		failed: {
			type: 'final',
			entry: ({ context }) => ({
				context: { result: { outcome: 'failed', issue: required(context.issue) } }
			})
		}
	}
})
export function selectRealmCloseIssue(snapshot: SnapshotFrom<typeof realmCloseMachine>) {
	return snapshot.context.issue
}

export function selectRealmCloseStage(snapshot: SnapshotFrom<typeof realmCloseMachine>) {
	if (snapshot.matches({ closingSession: 'acquisition' })) return 'acquisition'
	if (snapshot.matches('closingSession')) return 'session'
	if (snapshot.matches('closingAccountStore')) return 'account-store'
	if (snapshot.matches('closingBroker')) return 'broker'
	if (snapshot.matches('closed')) return 'closed'
	if (snapshot.matches('failed')) return 'failed'
	return 'custody'
}
