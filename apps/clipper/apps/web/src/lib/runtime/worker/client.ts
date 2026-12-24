import {
	sameWorkerAttachmentScope,
	type WorkerCommandScope
} from 'delightful-local-first/worker/scope'
import { jazzAccountConfiguration } from 'delightful-local-first/backend/jazz/account-store/binding'
import { CLIPPER_ENVIRONMENT } from '../../contracts/account.js'
import { workerOpenConfiguration } from 'delightful-local-first/worker/application-protocol'
import { writable, get } from 'svelte/store'
import { createWorkerRecoveryBinding } from 'delightful-local-first/recovery/worker-port'
import {
	openBrowserWorkerHost,
	reloadWindowForJazzBuild
} from 'delightful-local-first/backend/jazz/worker-broker'
import { readingProgressSchema } from '../../reader/schema.js'
import type { WorkerCloseIssue } from './close-policy.js'
import type { SimulatedClock } from 'xstate'
import { createActor } from 'xstate'
import {
	createWindowClientMachine,
	type WindowClientReport
} from 'delightful-local-first/worker/window-client'

import { serveReaderSurface } from '../../reader/surface-host.js'
import type { RuntimeCommand, LibraryIntent } from './protocol.js'
import type { RuntimeView, LibraryRender } from './views.js'
import type { ViewportElements } from '../../reader/viewport.js'

export type WorkerReply =
	| { type: 'RELOAD_PAGE'; build: string }
	| { type: 'NAVIGATE'; url: string }
	| { type: 'AUTH_RETURNED' }
	| { type: 'RECEIVED'; requestId: string; scope: WorkerCommandScope }
	| RuntimeView
	| { type: 'CLOSED' }
	| { type: 'FAILED'; issue?: WorkerCloseIssue }
	| {
			type: 'RECOVERY_SCOPE'
			recovery:
				| import('delightful-local-first/recovery/worker-port').WorkerRecoveryScope
				| undefined
	  }
export type Input = {
	createWorker?: () => { worker: Worker; release: () => void }
	serverUrl: string
	publish: (view: RuntimeView) => void
	failed: (issue?: WorkerCloseIssue) => void
	closeTimeoutMs?: number
	clock?: Pick<SimulatedClock, 'setTimeout' | 'clearTimeout'>
}
function openTransport(
	input: Input,
	sendBack: (event: WindowClientReport<RuntimeView, WorkerCloseIssue>) => void,
	setRecovery: (scope: RecoveryMetadata | undefined) => void
) {
	let recoveryAttached = true
	const host = openBrowserWorkerHost({
		open: () =>
			input.createWorker?.() ?? {
				worker: new Worker(new URL('./application.worker.ts', import.meta.url), { type: 'module' })
			},
		failed: () => sendBack({ type: 'FAILED' }),
		network: (online) => worker.postMessage({ type: 'CONNECTIVITY', online }),
		message: ({ data }: MessageEvent<WorkerReply>) => {
			if (data.type === 'RELOAD_PAGE') {
				if (reloadWindowForJazzBuild(data.build)) sendBack({ type: 'CLOSED' })
				else sendBack({ type: 'FAILED' })
				return
			}
			if (data.type === 'RECEIVED') sendBack({ type: 'RECEIVED', operationId: data.requestId })
			else if (data.type === 'VIEW') sendBack({ type: 'VIEW', view: data })
			else if (data.type === 'RECOVERY_SCOPE') {
				if (recoveryAttached) setRecovery(data.recovery)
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

	return {
		initialize: () =>
			worker.postMessage(
				workerOpenConfiguration.parse({
					type: 'OPEN',
					hostId: host.hostId,
					online: navigator.onLine,
					callbackAttempt: new URL(window.location.href).searchParams.get('atproto_attempt'),
					...jazzAccountConfiguration(
						{ serverUrl: input.serverUrl },
						{
							scope: 'endpoint',
							environment: CLIPPER_ENVIRONMENT,
							error: 'Invalid Clipper runtime configuration'
						}
					)
				}),
				[host.data, host.control]
			),
		send: (message: ClientCommand, transfers: Transferable[]) =>
			worker.postMessage(message, transfers),
		detach: () => {
			recoveryAttached = false
			setRecovery(undefined)
		},
		shutdown: () => {
			recoveryAttached = false
			setRecovery(undefined)
			worker.postMessage({ type: 'CLOSE' })
		},
		release: host.release
	}
}
type Pending = { operationId: string; scope: WorkerCommandScope; kind: 'library' | 'annotation' }
function pendingCommand(message: RuntimeCommand): Pending | undefined {
	if (
		message.type === 'LIBRARY' &&
		message.event.type === 'ANNOTATION' &&
		!['OPEN', 'CLOSE', 'PREVIEW_NOTE', 'PREVIEW_HIGHLIGHT', 'CLOSE_PREVIEW'].includes(
			message.event.command.type
		)
	)
		return { operationId: message.requestId, scope: message.scope, kind: 'annotation' }
	if (
		(message.type === 'LIBRARY' &&
			['ORGANIZE', 'IMPORT_EPUB', 'CANCEL_IMPORT'].includes(message.event.type)) ||
		(message.type === 'TAG_FORM' && message.event.type === 'SELECT')
	)
		return { operationId: message.requestId, scope: message.scope, kind: 'library' }
	return undefined
}
type RecoveryMetadata = Extract<WorkerReply, { type: 'RECOVERY_SCOPE' }>['recovery']
type ClientCommand = RuntimeCommand | { type: 'READ_RECOVERY_PHRASE'; sessionRevision: number }
const clientMachine = createWindowClientMachine<
	ClientCommand,
	RuntimeView,
	WorkerCloseIssue,
	Pending
>()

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
	const recoveryState = writable<RecoveryMetadata>(undefined)
	const actor = createActor(clientMachine, {
		input: {
			open: (report) => openTransport(input, report, recoveryState.set),
			publish: input.publish,
			failed: input.failed,
			overdue: { stage: 'realm', reason: 'overdue' },
			track: (message) =>
				message.type === 'READ_RECOVERY_PHRASE' ? undefined : pendingCommand(message),
			...(input.closeTimeoutMs === undefined ? {} : { closeTimeoutMs: input.closeTimeoutMs })
		},
		...(input.clock ? { clock: input.clock } : {})
	})
	actor.start()
	const post = (message: RuntimeCommand, transfers?: Transferable[]) => {
		if (actor.getSnapshot().status === 'active')
			actor.send({ type: 'SEND', message, ...(transfers ? { transfers } : {}) })
	}
	const recovery = createWorkerRecoveryBinding<RecoveryMetadata>({
		observe: recoveryState.subscribe,
		current: () => get(recoveryState),
		select: (current) =>
			actor.getSnapshot().matches('attached') && current
				? { identityId: current.identityId, generation: current.generation }
				: undefined,
		send: (_, port) => {
			const current = get(recoveryState)
			if (!current) throw new Error('Recovery unavailable')
			actor.send({
				type: 'SEND',
				message: { type: 'READ_RECOVERY_PHRASE', sessionRevision: current.generation },
				transfers: [port]
			})
		}
	})
	return {
		recovery,
		post,
		library: (initial: LibraryRender) => {
			let view = initial
			const scope = initial.scope
			const presentation = () => {
				const context = actor.getSnapshot().context.record
				const awaitingAnnotation = context.pending.some(
					(request) =>
						request.kind === 'annotation' && sameWorkerAttachmentScope(request.scope, scope)
				)
				const pending = context.pending.some((request) => request.kind === 'library')
				if (!pending && !awaitingAnnotation) return view
				return {
					...view,
					view: {
						...view.view,
						canOrganize: pending ? false : view.view.canOrganize,
						canManageTags: pending ? false : view.view.canManageTags,
						epubImport: view.view.epubImport
							? {
									...view.view.epubImport,
									canImport: pending ? false : view.view.epubImport.canImport,
									canCancel: pending ? false : view.view.epubImport.canCancel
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
