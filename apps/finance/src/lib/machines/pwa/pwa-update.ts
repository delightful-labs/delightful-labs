import { m } from '../../paraglide/messages.js'
import { createCallbackLogic, setup, types, createAsyncLogic } from 'xstate'
import type { SnapshotFrom } from 'xstate'
import type { EventPayload } from '../../contracts/event-payload.js'

type UpdateNotice = { text: string; action: 'ACCEPT' | 'RETRY'; actionLabel: string }
function acceptNotice(text: string): UpdateNotice {
	return { text, action: 'ACCEPT', actionLabel: m['pwa_update.accept']() }
}
function retryNotice(): UpdateNotice {
	return { text: m['pwa_update.failed'](), action: 'RETRY', actionLabel: m['actions.retry']() }
}

type UpdateWorker = { postMessage: (message: { type: 'ACTIVATE_UPDATE' }) => void }
type UpdateRegistration = EventTarget & {
	waiting: UpdateWorker | null
	installing: ServiceWorker | null
	update: () => Promise<unknown>
}

export type UpdateEvent =
	| { type: 'READY'; worker: UpdateWorker }
	| { type: 'INSTALLING'; worker: UpdateWorker }
	| { type: 'INSTALL_FAILED'; worker: UpdateWorker }
	| { type: 'ACTIVATED' | 'ACCEPT' | 'LATER' | 'RETRY' | 'SHUTDOWN' | 'OBSERVER_FAILED' }

export type PwaUpdateView = 'hidden' | 'ready' | 'reload' | 'busy' | 'failed'

export function createPwaUpdateMachine(platform: {
	registration: () => Promise<UpdateRegistration | undefined>
	observe: (registration: UpdateRegistration, send: (event: UpdateEvent) => void) => () => void
	controller: () => UpdateWorker | null
	reload: () => void
}) {
	const actors = {
		registration: createAsyncLogic({ run: () => platform.registration() }),
		observe: createCallbackLogic<UpdateEvent, UpdateRegistration>(({ input, sendBack }) =>
			platform.observe(input, sendBack)
		),
		checkUpdate: createAsyncLogic({
			run: ({ input }: { input: UpdateRegistration }) => input.update()
		}),
		activate: createAsyncLogic<void, UpdateWorker>({
			run: async ({ input }) => {
				input.postMessage({ type: 'ACTIVATE_UPDATE' })
			}
		}),
		reload: createAsyncLogic({ run: async () => platform.reload() })
	}
	const events0 = {
		READY: types<EventPayload<UpdateEvent, 'READY'>>(),
		INSTALLING: types<EventPayload<UpdateEvent, 'INSTALLING'>>(),
		INSTALL_FAILED: types<EventPayload<UpdateEvent, 'INSTALL_FAILED'>>(),
		ACTIVATED: types<EventPayload<UpdateEvent, 'ACTIVATED'>>(),
		ACCEPT: types<EventPayload<UpdateEvent, 'ACCEPT'>>(),
		LATER: types<EventPayload<UpdateEvent, 'LATER'>>(),
		RETRY: types<EventPayload<UpdateEvent, 'RETRY'>>(),
		SHUTDOWN: types<EventPayload<UpdateEvent, 'SHUTDOWN'>>(),
		OBSERVER_FAILED: types<EventPayload<UpdateEvent, 'OBSERVER_FAILED'>>()
	}

	return setup({
		schemas: {
			meta: types<{
				notice?: UpdateNotice
			}>(),
			context: types<{
				registration: UpdateRegistration | undefined
				worker: UpdateWorker | null
				installing: UpdateWorker | null
				originalController: UpdateWorker | null
			}>(),
			events: events0,
			children: {
				registration: types<import('xstate').ActorRefFrom<(typeof actors)['registration']>>(),
				observe: types<import('xstate').ActorRefFrom<(typeof actors)['observe']>>(),
				checkUpdate: types<import('xstate').ActorRefFrom<(typeof actors)['checkUpdate']>>(),
				activate: types<import('xstate').ActorRefFrom<(typeof actors)['activate']>>(),
				reload: types<import('xstate').ActorRefFrom<(typeof actors)['reload']>>()
			}
		},
		actors
	}).createMachine({
		id: 'pwa-update',
		context: () => ({
			registration: undefined,
			worker: null,
			installing: null,
			originalController: platform.controller()
		}),
		initial: 'discovering',
		on: { SHUTDOWN: { target: '.cancelled' } },
		states: {
			discovering: {
				invoke: {
					src: 'registration',
					onDone: (args) => {
						const { event } = args
						if (event.output !== undefined) {
							return { target: 'watching', context: { registration: event.output } }
						}
						return { target: 'unsupported' }
					},
					onError: { target: 'unavailable' }
				}
			},
			watching: {
				invoke: {
					src: 'observe',
					input: ({ context }) => {
						if (!context.registration) throw new Error('Missing service worker registration')
						return context.registration
					},
					onError: { target: '#pwa-update.unavailable' }
				},
				initial: 'idle',
				on: {
					OBSERVER_FAILED: { target: '#pwa-update.unavailable' },
					READY: (args) => {
						const { event } = args
						if (!(args.context.worker !== event.worker)) return
						return { target: '.ready', context: { worker: event.worker, installing: null } }
					},
					INSTALLING: ({ event }) => ({ context: { installing: event.worker } }),
					INSTALL_FAILED: ({ context, event }) =>
						event.worker === context.installing
							? { target: '.downloadFailed', context: { installing: null } }
							: undefined,
					ACTIVATED: { target: '.reloadReady', context: { installing: null } }
				},
				states: {
					idle: {},
					downloadFailed: {
						meta: { notice: retryNotice() },
						on: { RETRY: { target: 'checkingDownload' }, LATER: { target: 'dismissed' } }
					},
					checkingDownload: {
						meta: {
							notice: {
								text: m['status.loading'](),
								action: 'RETRY',
								actionLabel: m['actions.retry']()
							}
						},
						after: { 15000: { target: 'downloadFailed' } },
						invoke: {
							src: 'checkUpdate',
							input: ({ context }) => {
								if (!context.registration) throw new Error('Missing service worker registration')
								return context.registration
							},
							onDone: { target: 'idle' },
							onError: { target: 'downloadFailed' }
						}
					},
					ready: {
						meta: { notice: acceptNotice(m['pwa_update.available']()) },
						on: { ACCEPT: { target: 'checking' }, LATER: { target: 'dismissed' } }
					},
					dismissed: {},
					reloadReady: {
						meta: { notice: acceptNotice(m['pwa_update.activated']()) },
						on: { ACCEPT: { target: 'reloading' }, LATER: { target: 'dismissed' } }
					},
					checking: {
						meta: { notice: acceptNotice(m['pwa_update.busy']()) },
						always: (args) => {
							const { context } = args
							if (context.registration?.waiting != null) {
								return {
									target: 'activating',
									context: { worker: context.registration?.waiting ?? null }
								}
							}
							if (platform.controller() !== context.originalController) {
								return { target: 'reloading' }
							}
							return { target: 'failed' }
						}
					},
					activating: {
						meta: { notice: acceptNotice(m['pwa_update.busy']()) },
						initial: 'requesting',
						after: { 15000: { target: 'failed' } },
						on: { ACTIVATED: { target: 'reloading' }, READY: {} },
						states: {
							requesting: {
								invoke: {
									src: 'activate',
									input: ({ context }) => {
										if (!context.worker) throw new Error('Missing waiting worker')
										return context.worker
									},
									onDone: { target: 'waiting' },
									onError: { target: '#pwa-update.watching.failed' }
								}
							},
							waiting: {}
						}
					},
					reloading: {
						meta: { notice: acceptNotice(m['pwa_update.busy']()) },
						on: { READY: {}, ACTIVATED: {} },
						invoke: { src: 'reload', onError: { target: 'failed' } },
						after: { 15000: { target: 'failed' } }
					},
					failed: {
						meta: { notice: retryNotice() },
						on: { RETRY: { target: 'checking' }, LATER: { target: 'dismissed' } }
					}
				}
			},
			unavailable: {
				meta: { notice: retryNotice() },
				on: { RETRY: { target: 'discovering' }, LATER: { target: 'unsupported' } }
			},
			unsupported: { type: 'final' },
			cancelled: { type: 'final' }
		}
	})
}

export function selectPwaUpdateView(
	snapshot: SnapshotFrom<ReturnType<typeof createPwaUpdateMachine>>
): PwaUpdateView {
	if (snapshot.matches({ watching: 'ready' })) return 'ready'
	if (snapshot.matches({ watching: 'reloadReady' })) return 'reload'
	if (
		snapshot.matches({ watching: 'activating' }) ||
		snapshot.matches({ watching: 'reloading' }) ||
		snapshot.matches({ watching: 'checkingDownload' })
	)
		return 'busy'
	if (
		snapshot.matches({ watching: 'failed' }) ||
		snapshot.matches({ watching: 'downloadFailed' }) ||
		snapshot.matches('unavailable')
	)
		return 'failed'
	return 'hidden'
}

export function selectPwaUpdatePresentation(
	snapshot: SnapshotFrom<ReturnType<typeof createPwaUpdateMachine>>
) {
	const kind = selectPwaUpdateView(snapshot)
	const meta = Object.values(snapshot.getMeta())
	const notice = meta.find((state) => state?.notice)?.notice
	const action = notice?.action ?? 'ACCEPT'
	return {
		visible: kind !== 'hidden',
		busy: kind === 'busy',
		canLater: kind !== 'busy',
		message: notice?.text ?? '',
		action,
		actionLabel: notice?.actionLabel ?? ''
	}
}
export type PwaUpdatePresentation = ReturnType<typeof selectPwaUpdatePresentation>
