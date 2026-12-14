import type { EventPayload } from '@delightful-clipper/web/workflow/events'
import { types, setup, createAsyncLogic } from 'xstate'

import type { WorkflowMessage } from '@delightful-clipper/web/contracts/feedback'
import type { ApplicationSnapshot } from '@delightful-clipper/web/workflow/application'
import {
	selectApplicationView,
	selectLibraryActor
} from '@delightful-clipper/web/workflow/application'
import { action, t } from '@delightful-clipper/web/localization'
export type ConnectionObservation =
	| { kind: 'restoring' | 'waiting' | 'signed-out' }
	| { kind: 'ready'; accountId: string }
	| { kind: 'failed' }
/** Projection of the existing account owner; it carries no credentials or account objects. */
export function connectionObservation(snapshot: ApplicationSnapshot): ConnectionObservation {
	if (snapshot.matches({ active: { flow: { running: 'restoring' } } })) return { kind: 'restoring' }
	if (
		snapshot.matches({ active: { feedback: 'restoreFailed' } }) ||
		snapshot.matches({ active: { feedback: 'restoreInvalid' } })
	)
		return { kind: 'failed' }
	const library = selectLibraryActor(snapshot)
	const accountId = library?.getSnapshot().context.capability?.libraryId
	if (accountId) return { kind: 'ready', accountId }
	if (snapshot.context.observation.status === 'signed-out') return { kind: 'signed-out' }
	return { kind: 'waiting' }
}
type SignInLabels = {
	title: string
	restore: string
	phrase: string
	retry: string
	openLibrary: string
}
type Context = {
	observation: ConnectionObservation
	accountId: string | undefined
	message: WorkflowMessage | undefined
}
type Event =
	| { type: 'OBSERVED'; observation: ConnectionObservation }
	| { type: 'RESTORE'; phrase: string }
	| { type: 'RETRY' | 'SHUTDOWN' }
export function createSignInMachine(cap: {
	connect: (accountId: string) => Promise<void>
	connected: () => void
	restore?: { can: () => boolean; send: (phrase: string) => void }
}) {
	const actors = {
		connect: createAsyncLogic({ run: ({ input }: { input: string }) => cap.connect(input) })
	}
	const model = setup({
		schemas: {
			context: types<Context>(),
			meta: types<{ labels?: SignInLabels }>(),
			events: {
				OBSERVED: types<EventPayload<Event, 'OBSERVED'>>(),
				RESTORE: types<EventPayload<Event, 'RESTORE'>>(),
				RETRY: types<EventPayload<Event, 'RETRY'>>(),
				SHUTDOWN: types<EventPayload<Event, 'SHUTDOWN'>>()
			},
			tags: types<string>(),
			children: { connect: types<import('xstate').ActorRefFrom<(typeof actors)['connect']>>() }
		},
		states: {
			idle: { id: 'extension-sign-in.idle' },
			restoring: { id: 'extension-sign-in.restoring' },
			confirming: {
				id: 'extension-sign-in.confirming',
				schemas: { input: types<{ accountId: string }>() }
			},
			connected: { id: 'extension-sign-in.connected' },
			failed: { id: 'extension-sign-in.failed' },
			closed: { id: 'extension-sign-in.closed' }
		},
		actors,
		guards: { restorable: () => cap.restore?.can() ?? false }
	})
	const restore = (
		{
			event,
			guards
		}: { event: Extract<Event, { type: 'RESTORE' }>; guards: { restorable: () => boolean } },
		enqueue: (effect: () => void) => void
	) => {
		if (!guards.restorable()) return
		enqueue(() => cap.restore?.send(event.phrase))
	}

	return model.createMachine({
		id: 'extension-sign-in',
		meta: {
			labels: {
				title: t('app.title'),
				restore: action('restore', 'account'),
				phrase: t('account.recovery.phrase_label'),
				retry: t('actions.retry'),
				openLibrary: action('open', 'library')
			}
		},
		initial: 'idle',
		context: {
			observation: { kind: 'waiting' },
			accountId: undefined,
			message: undefined
		},
		on: {
			OBSERVED: (args) => {
				return { context: { observation: args.event.observation } }
			},
			SHUTDOWN: { target: '.closed' }
		},
		states: {
			idle: {
				always: (args) => {
					if (!(args.context.observation.kind === 'restoring')) return
					return { target: 'restoring' }
				},
				on: { RESTORE: restore }
			},
			restoring: {
				entry: () => {
					return { context: { message: undefined } }
				},
				always: (args) => {
					const { context } = args
					if (context.observation.kind === 'failed') {
						return { target: 'idle' }
					}
					if (context.observation.kind === 'ready') {
						return {
							target: 'confirming',
							input: { accountId: context.observation.accountId },
							context: {
								accountId: context.observation.accountId
							}
						}
					}
				}
			},
			confirming: {
				tags: ['confirming'],
				entry: () => {
					return {
						context: { message: { text: t('account.status.working'), variant: 'info' } }
					}
				},
				invoke: {
					id: 'connect',
					src: 'connect',
					input: ({ input }) => input.accountId,
					onDone: (args) => {
						const { context } = args
						if (
							context.observation.kind === 'ready' &&
							context.observation.accountId === context.accountId
						) {
							return { target: 'connected' }
						}
						return { target: 'idle' }
					},
					onError: { target: 'failed' }
				}
			},
			connected: {
				entry: (args, enq) => {
					enq(() => cap.connected())
					return { context: { message: undefined } }
				},
				always: (args) => {
					if (!(args.context.observation.kind === 'restoring')) return
					return { target: 'restoring' }
				},
				on: { RESTORE: restore }
			},
			failed: {
				entry: () => {
					return {
						context: {
							message: { text: t('account.feedback.identityFailed'), variant: 'error' }
						}
					}
				},
				on: {
					RESTORE: restore,
					RETRY: (args) => {
						const { context } = args
						if (
							!(
								context.observation.kind === 'ready' &&
								context.observation.accountId === context.accountId
							)
						)
							return
						return { target: 'confirming', input: { accountId: context.observation.accountId } }
					}
				},
				always: (args) => {
					if (!(args.context.observation.kind === 'restoring')) return
					return { target: 'restoring' }
				}
			},
			closed: {
				type: 'final',
				entry: () => {
					return {
						context: {
							observation: { kind: 'waiting' },
							accountId: undefined,
							message: undefined
						}
					}
				}
			}
		}
	})
}
export function signInView(
	account: ApplicationSnapshot | undefined,
	confirmation: {
		context: Context
		hasTag: (tag: 'confirming') => boolean
		getMeta: () => Record<string, { labels?: SignInLabels } | undefined>
	}
) {
	const view = selectApplicationView(account, true)
	return {
		labels: Object.values(confirmation.getMeta()).find((meta) => meta?.labels)?.labels,
		message:
			confirmation.context.message ??
			view.feedbackMessage ??
			(view.canRestore ? undefined : view.message)
	}
}
