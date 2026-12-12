import { writable } from 'svelte/store'
import {
	openBrowserWorkerHost,
	reloadWindowForJazzBuild
} from 'delightful-local-first/backend/jazz/worker-broker'
import { readingProgressSchema } from '../../reader/schema.js'
import { REALM_CLOSE_POLICY } from './close-policy.js'
import type { WorkerCloseIssue } from './close-policy.js'
import type { SimulatedClock } from 'xstate'
import type { EventPayload } from '../../machines/events.js'
import { types, createActor, createCallbackLogic, setup } from 'xstate'

import { serveReaderSurface } from '../../reader/surface-host.js'
import type { RuntimeCommand, LibraryIntent } from './protocol.js'
import type { RuntimeView, LibraryRender } from './views.js'
import type { RecoveryPhraseView } from 'delightful-local-first/recovery/contracts'
import type { ViewportElements } from '../../reader/viewport.js'

export type WorkerReply =
	| { type: 'RELOAD'; build: string }
	| { type: 'NAVIGATE'; url: string }
	| { type: 'AUTH_RETURNED' }
	| { type: 'RECEIVED'; requestId: string; scope: string }
	| RuntimeView
	| { type: 'CLOSED' }
	| { type: 'FAILED'; issue?: WorkerCloseIssue }
	| { type: 'RECOVERY'; scope: string; view: RecoveryPhraseView; available: boolean }
export type Input = {
	createWorker?: () => { worker: Worker; release: () => void }
	appId: string
	serverUrl: string
	publish: (view: RuntimeView) => void
	recovery: (view: RecoveryPhraseView, available: boolean, scope: string) => void
	failed: (issue?: WorkerCloseIssue) => void
	closeTimeoutMs?: number
	clock?: Pick<SimulatedClock, 'setTimeout' | 'clearTimeout'>
}
type Event =
	| { type: 'SEND'; message: RuntimeCommand; transfers?: Transferable[] }
	| { type: 'RECEIVED'; requestId: string }
	| { type: 'VIEW'; view: RuntimeView }
	| { type: 'UI_DETACHED' }
	| { type: 'SHUTDOWN' | 'CLOSED' }
	| { type: 'FAILED'; issue?: WorkerCloseIssue }
const resource = createCallbackLogic<Event, Input>(({ input, receive, sendBack }) => {
	let recoveryAttached = true
	const host = openBrowserWorkerHost({
		open: () =>
			input.createWorker?.() ?? {
				worker: new Worker(new URL('./application.worker.ts', import.meta.url), { type: 'module' })
			},
		failed: () => sendBack({ type: 'FAILED' }),
		network: (online) => worker.postMessage({ type: 'CONNECTIVITY', online }),
		message: ({ data }: MessageEvent<WorkerReply>) => {
			if (data.type === 'RELOAD') {
				if (reloadWindowForJazzBuild(data.build)) sendBack({ type: 'CLOSED' })
				else sendBack({ type: 'FAILED' })
				return
			}
			if (data.type === 'RECEIVED') sendBack({ type: 'RECEIVED', requestId: data.requestId })
			else if (data.type === 'VIEW') sendBack({ type: 'VIEW', view: data })
			else if (data.type === 'RECOVERY') {
				if (recoveryAttached) input.recovery(data.view, data.available, data.scope)
			} else if (data.type === 'AUTH_RETURNED') {
				const url = new URL(window.location.href)
				url.searchParams.delete('atproto_attempt')
				window.history.replaceState(window.history.state, '', url)
			} else if (data.type === 'NAVIGATE') {
				window.location.assign(data.url)
				sendBack({ type: 'CLOSED' })
			} else if (data.type === 'CLOSED') sendBack({ type: 'CLOSED' })
			else if (data.type === 'FAILED')
				sendBack({ type: 'FAILED', ...(data.issue ? { issue: data.issue } : {}) })
		}
	})
	const { worker } = host

	receive((event) => {
		if (event.type === 'SEND') worker.postMessage(event.message, event.transfers ?? [])
		if (event.type === 'UI_DETACHED') recoveryAttached = false
		if (event.type === 'SHUTDOWN') {
			recoveryAttached = false
			worker.postMessage({ type: 'SHUTDOWN' })
		}
	})
	worker.postMessage(
		{
			type: 'INITIALIZE',
			callbackAttempt: new URL(window.location.href).searchParams.get('atproto_attempt'),
			online: navigator.onLine,
			appId: input.appId,
			serverUrl: input.serverUrl,
			broker: host.data,
			brokerControl: host.control,
			brokerScope: host.hostId
		},
		[host.data, host.control]
	)
	return host.release
})
/** UI-native transport lifetime only. It never retries commands or terminates a
 * worker before the domain owner acknowledges that all issued work has drained. */
type ClientContext = Input & {
	pending: string[]
	annotationPending: { id: string; scope: string }[]
}
const clientMachine = setup({
	schemas: {
		context: types<ClientContext>(),
		events: {
			SEND: types<EventPayload<Event, 'SEND'>>(),
			RECEIVED: types<EventPayload<Event, 'RECEIVED'>>(),
			VIEW: types<EventPayload<Event, 'VIEW'>>(),
			UI_DETACHED: types<EventPayload<Event, 'UI_DETACHED'>>(),
			SHUTDOWN: types<EventPayload<Event, 'SHUTDOWN'>>(),
			CLOSED: types<EventPayload<Event, 'CLOSED'>>(),
			FAILED: types<EventPayload<Event, 'FAILED'>>()
		},
		input: types<Input>(),
		tags: types<string>(),
		children: { resource: types<import('xstate').ActorRefFrom<typeof resource>>() }
	},
	actors: { resource }
}).createMachine({
	id: 'application-ui-port',
	initial: 'attached',
	context: ({ input }) => ({ ...input, pending: [], annotationPending: [] }),
	invoke: {
		id: 'resource',
		src: 'resource',
		input: ({ context }: { context: ClientContext }) => context
	},
	states: {
		attached: {
			on: {
				CLOSED: { target: 'closed' },
				VIEW: (args, enq) => {
					enq(() => args.context.publish(args.event.view))
				},
				SEND: (args, enq) => {
					const { event } = args
					enq.sendTo('resource', event)
					return {
						context: (({ context, event }) => {
							const message = event.message
							const waiting =
								(message.type === 'LIBRARY' &&
									(message.event.type === 'ORGANIZE' ||
										message.event.type === 'IMPORT_EPUB' ||
										message.event.type === 'CANCEL_IMPORT')) ||
								(message.type === 'TAG_FORM' && message.event.type === 'SELECT')
							return {
								annotationPending:
									message.type === 'LIBRARY' &&
									message.event.type === 'ANNOTATION' &&
									message.event.command.type !== 'OPEN' &&
									message.event.command.type !== 'CLOSE' &&
									message.event.command.type !== 'PREVIEW_NOTE' &&
									message.event.command.type !== 'PREVIEW_HIGHLIGHT' &&
									message.event.command.type !== 'CLOSE_PREVIEW'
										? [
												...context.annotationPending,
												{ id: message.requestId, scope: message.scope }
											]
										: context.annotationPending,
								pending:
									waiting && 'requestId' in message
										? [...context.pending, message.requestId]
										: context.pending
							}
						})(args)
					}
				},
				RECEIVED: (args) => {
					return {
						context: {
							pending: args.context.pending.filter((id) => id !== args.event.requestId),
							annotationPending: args.context.annotationPending.filter(
								(request) => request.id !== args.event.requestId
							)
						}
					}
				},
				SHUTDOWN: (args, enq) => {
					enq.sendTo('resource', { type: 'SHUTDOWN' })
					return { target: 'draining' }
				},
				FAILED: (args, enq) => {
					enq(() => args.context.failed(args.event.issue))
					return { target: 'failed' }
				}
			}
		},
		draining: {
			timeout: ({ context }) => context.closeTimeoutMs ?? REALM_CLOSE_POLICY.clientMs,
			onTimeout: ({ context }, enq) => {
				enq(() => context.failed({ stage: 'realm', reason: 'overdue' }))
				return { target: 'failed' }
			},
			on: {
				CLOSED: { target: 'closed' },
				FAILED: (args, enq) => {
					enq(() => args.context.failed(args.event.issue))
					return { target: 'failed' }
				}
			}
		},
		failed: {
			entry: (args, enq) => {
				enq.sendTo('resource', { type: 'UI_DETACHED' })
			},
			on: {
				CLOSED: { target: 'closed' },
				SHUTDOWN: (args, enq) => {
					enq.sendTo('resource', { type: 'SHUTDOWN' })
					return { target: 'draining' }
				}
			}
		},
		closed: { type: 'final' }
	}
})
export type LibraryClient = {
	getView: () => LibraryRender
	subscribe: (changed: (view: LibraryRender) => void) => { unsubscribe: () => void }
	send: (intent: LibraryIntent) => void
	authorizePublication: (did: string) => void
	more: () => void
	editTags: (id: string | undefined) => void
	tags: (
		event:
			| { type: 'RESET' }
			| { type: 'SELECT'; id: string; ids: string[]; newTag?: import('delightful-tags').NewTag }
	) => void
	attach: (
		elements: ViewportElements,
		documentId: string,
		book?: import('../../epub/reader-contracts.js').BookAttachmentIdentity
	) => () => void
}
export function openApplicationClient(input: Input) {
	const actor = createActor(clientMachine, {
		input,
		...(input.clock ? { clock: input.clock } : {})
	}).start()
	const post = (message: RuntimeCommand, transfers?: Transferable[]) => {
		if (actor.getSnapshot().status === 'active')
			actor.send({ type: 'SEND', message, ...(transfers ? { transfers } : {}) })
	}
	return {
		post,
		library: (initial: LibraryRender) => {
			let view = initial
			const scope = initial.scope
			const presentation = () => {
				const context = actor.getSnapshot().context
				const awaitingAnnotation = context.annotationPending.some(
					(request) => request.scope === scope
				)
				if (!context.pending.length && !awaitingAnnotation) return view
				return {
					...view,
					view: {
						...view.view,
						canOrganize: context.pending.length ? false : view.view.canOrganize,
						canManageTags: context.pending.length ? false : view.view.canManageTags,
						epubImport: view.view.epubImport
							? {
									...view.view.epubImport,
									canImport: context.pending.length ? false : view.view.epubImport.canImport,
									canCancel: context.pending.length ? false : view.view.epubImport.canCancel
								}
							: undefined,
						annotations: awaitingAnnotation
							? { ...view.view.annotations, pending: true, message: undefined }
							: view.view.annotations
					}
				}
			}
			const rendering = writable(presentation(), (set) => {
				set(presentation())
				const observation = actor.subscribe(() => set(presentation()))
				return () => observation.unsubscribe()
			})
			const client: LibraryClient = {
				getView: () => presentation(),
				subscribe: (changed) => ({ unsubscribe: rendering.subscribe(changed) }),
				send: (event) => post({ type: 'LIBRARY', scope, requestId: crypto.randomUUID(), event }),
				authorizePublication: (did) =>
					post({
						type: 'ATPROTO',
						scope: initial.accountScope,
						handle: did,
						authorizationScope: 'atproto repo:at.margin.note'
					}),
				more: () => post({ type: 'MORE', scope }),
				editTags: (id) => post({ type: 'TAG_EDIT', scope, ...(id ? { id } : {}) }),
				tags: (event) => post({ type: 'TAG_FORM', scope, requestId: crypto.randomUUID(), event }),
				attach: (elements, documentId, book) => {
					if (!actor.getSnapshot().matches('attached')) return () => {}
					const channel = new MessageChannel()
					const surface = serveReaderSurface(channel.port1, elements)
					post(
						{
							type: 'ATTACH',
							scope,
							documentId,
							...(book ? { book } : {}),
							images: Array.from(
								elements.root.querySelectorAll('img[data-clipper-image]'),
								(image) => image.getAttribute('data-clipper-image') ?? ''
							),
							port: channel.port2,
							fullscreen: surface.fullscreen
						},
						[channel.port2]
					)
					return surface.detach
				}
			}
			return {
				client,
				update: (next: LibraryRender) => {
					const reader = next.readerRevision === view.readerRevision ? view.reader : next.reader
					const bookReader =
						next.bookRevision === view.bookRevision &&
						next.bookReader.kind === 'available' &&
						view.bookReader.kind === 'available'
							? { ...next.bookReader, content: view.bookReader.content }
							: next.bookReader
					view = {
						...next,
						bookReader,
						reader:
							reader?.kind === 'available'
								? { ...reader, progress: readingProgressSchema.parse(next.readerProgress) }
								: reader
					}
					rendering.set(presentation())
				}
			}
		},
		close: () => actor.send({ type: 'SHUTDOWN' })
	}
}
