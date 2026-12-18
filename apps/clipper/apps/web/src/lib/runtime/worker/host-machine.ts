import {
	sameWorkerAttachmentScope,
	type WorkerCommandScope
} from 'delightful-local-first/worker/scope'
import { readRecoveryPhraseBinding } from 'delightful-local-first/recovery/worker-port'
import {
	workspaceLibraryCommands,
	refuseLibraryCommand
} from '../../machines/runtime/workspace-library.js'
import { atprotoMachine } from '../../machines/runtime/atproto.js'
import type { EventPayload } from '../../machines/events.js'
import { types, setup, type ActorRefFrom, matchesState } from 'xstate'

import type { WorkerHostClosed } from 'delightful-local-first/worker/channel/contracts'
import {
	realmCloseMachine,
	selectRealmCloseIssue,
	selectRealmCloseStage
} from 'delightful-local-first/worker/realm-close'
import type { AccountInput, RecoveryBinding } from '../../contracts/account.js'
import { createApplicationReadinessMachine } from '../../machines/runtime/application-readiness.js'
import type { RuntimeCommand } from './protocol.js'
import { libraryMachine } from '../../machines/capture/library.js'
import { tagFormMachine } from '../../machines/capture/tag-form.js'
import type { ReaderSurface } from '../../reader/surface.js'
import { readerSurfaceLeaseMachine } from './surface-lease.js'
import {
	applicationBindingFacts,
	sameApplicationBinding,
	bindingObservation
} from './host-observation.js'
import type { ApplicationBindingFacts, libraryBindingFacts } from './host-observation.js'
import { REALM_CLOSE_POLICY } from './close-policy.js'
import type { WorkerCloseIssue } from './close-policy.js'
import { observeBrowserConnection } from '../../offline/browser.js'

function sameIdentity(left: ApplicationBindingFacts, right: ApplicationBindingFacts) {
	return (
		left.identity === right.identity &&
		left.recovery?.capability === right.recovery?.capability &&
		left.recovery?.source === right.recovery?.source
	)
}
export function selectIdentityCommandScope(
	snapshot: import('xstate').SnapshotFrom<typeof workerHostMachine>
) {
	return identityCommandScope(snapshot.context)
}
function identityCommandScope(context: Context) {
	return context.identityGeneration
}
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Worker binding unavailable')
	return value
}
const application = createApplicationReadinessMachine(observeBrowserConnection)
type Input = AccountInput & {
	callbackAttempt?: string | null | undefined
	authReturned?: () => void
	closeAccountStore?: () => Promise<void>
	closeBroker?: () => Promise<WorkerHostClosed>
	brokerIdentity?: WorkerHostClosed
	closePolicy?: Partial<typeof REALM_CLOSE_POLICY>
}
type LibraryRef = ActorRefFrom<typeof libraryMachine>
type SurfaceSlot = {
	id: string
	child: ActorRefFrom<typeof readerSurfaceLeaseMachine>
	subscription: import('xstate').ActorRef<import('xstate').Snapshot<unknown>, never>
}
type Context = {
	pending: ApplicationBindingFacts
	activeBinding: ApplicationBindingFacts
	pendingScope: WorkerCommandScope | undefined
	bindingGeneration: number
	facts: ReturnType<typeof libraryBindingFacts> | undefined
	surfaces: SurfaceSlot[]
	surfaceSequence: number
	applicationClosed: boolean
	closeIssue: WorkerCloseIssue | undefined
	renderRevision: number
	oauthScope: number | undefined
	reloadFrom: string | undefined
	redirect: string | undefined
	identityGeneration: number
	input: Input
	library: LibraryRef | undefined
	scope: WorkerCommandScope
	limit: number
	tagArticleId: string
	tagForm: import('xstate').ActorFromLogic<typeof tagFormMachine> | undefined
}
type Event =
	| { type: 'APPLICATION_OBSERVED'; facts: ApplicationBindingFacts }
	| { type: 'LIBRARY_OBSERVED'; facts: ReturnType<typeof libraryBindingFacts>; generation: number }
	| { type: 'SURFACE_CLOSED'; id: string }
	| { type: 'CLOSE_ISSUE'; issue: WorkerCloseIssue }
	| { type: 'RENDER' }
	| { type: 'BINDING_FAILED'; generation: number }
	| Exclude<RuntimeCommand, { type: 'CLOSE' }>
	| { type: 'BIND_RECOVERY'; binding: RecoveryBinding | undefined }
	| { type: 'BIND_LIBRARY'; library: LibraryRef | undefined; scope: WorkerCommandScope }
	| {
			type: 'ATTACH_BOUND'
			scope: WorkerCommandScope
			documentId: string
			book?: import('../../epub/reader-contracts.js').BookAttachmentIdentity
			sources: string[]
			surface?: ReaderSurface
			port?: MessagePort
			fullscreen?: { supported: boolean; active: boolean }
	  }
	| { type: 'OAUTH_REDIRECT'; url: string }
	| { type: 'OAUTH_RETURNED' }
	| { type: 'NEWER_BUILD'; build: string }
	| { type: 'SHUTDOWN' }
	| { type: 'APPLICATION_CLOSED'; clean: boolean }
const actors = {
	bindingObservation,
	surface: readerSurfaceLeaseMachine,
	oauth: atprotoMachine,
	application,
	tagForm: tagFormMachine,
	realmClose: realmCloseMachine
}

/** Realm owner. Application detach drains domain work first; then wait for a
 * pending DLF acquisition and close its actual SDK session before releasing ports.
 * A failed drain never acknowledges safe worker termination. */
export const workerHostMachine = setup({
	schemas: {
		context: types<Context>(),
		output: types<{ outcome: 'closed'; redirect: string | undefined; reloadFrom?: string }>(),
		events: {
			NEWER_BUILD: types<EventPayload<Event, 'NEWER_BUILD'>>(),
			SHUTDOWN: types<EventPayload<Event, 'SHUTDOWN'>>(),
			ATPROTO: types<EventPayload<Event, 'ATPROTO'>>(),
			OAUTH_REDIRECT: types<EventPayload<Event, 'OAUTH_REDIRECT'>>(),
			OAUTH_RETURNED: types<EventPayload<Event, 'OAUTH_RETURNED'>>(),
			CONNECTIVITY: types<EventPayload<Event, 'CONNECTIVITY'>>(),
			ACCOUNT: types<EventPayload<Event, 'ACCOUNT'>>(),
			LIBRARY: types<EventPayload<Event, 'LIBRARY'>>(),
			MORE: types<EventPayload<Event, 'MORE'>>(),
			TAG_EDIT: types<EventPayload<Event, 'TAG_EDIT'>>(),
			ATTACH: types<EventPayload<Event, 'ATTACH'>>(),
			TAG_FORM: types<EventPayload<Event, 'TAG_FORM'>>(),
			BIND_RECOVERY: types<EventPayload<Event, 'BIND_RECOVERY'>>(),
			BIND_LIBRARY: types<EventPayload<Event, 'BIND_LIBRARY'>>(),
			ATTACH_BOUND: types<EventPayload<Event, 'ATTACH_BOUND'>>(),
			LIBRARY_OBSERVED: types<EventPayload<Event, 'LIBRARY_OBSERVED'>>(),
			SURFACE_CLOSED: types<EventPayload<Event, 'SURFACE_CLOSED'>>(),
			CLOSE_ISSUE: types<EventPayload<Event, 'CLOSE_ISSUE'>>(),
			RENDER: types(),
			BINDING_FAILED: types<EventPayload<Event, 'BINDING_FAILED'>>()
		},
		internalEvents: {
			APPLICATION_CLOSED: types<EventPayload<Event, 'APPLICATION_CLOSED'>>(),
			APPLICATION_OBSERVED: types<EventPayload<Event, 'APPLICATION_OBSERVED'>>()
		},
		input: types<Input>(),
		tags: types<string>(),
		children: {
			oauth: types<ActorRefFrom<typeof atprotoMachine>>(),
			application: types<import('xstate').ActorRefFrom<(typeof actors)['application']>>(),
			tagForm: types<import('xstate').ActorRefFrom<(typeof actors)['tagForm']>>(),
			bindingObservation: types<ActorRefFrom<typeof bindingObservation>>(),
			realmClose: types<import('xstate').ActorRefFrom<typeof realmCloseMachine>>()
		}
	},
	actors,
	delays: {
		drainDeadline: ({ context }) =>
			context.input.closePolicy?.drainMs ?? REALM_CLOSE_POLICY.drainMs,
		attachmentDeadline: ({ context }) =>
			context.input.closePolicy?.surfaceMs ?? REALM_CLOSE_POLICY.surfaceMs
	},
	guards: {
		resettingTags: ({ context, event }: { context: Context; event: Event }) =>
			event.type === 'TAG_FORM' &&
			event.event.type === 'RESET' &&
			sameWorkerAttachmentScope(context.scope, event.scope) &&
			!!context.tagForm,
		currentAccount: ({ context, event }: { context: Context; event: Event }) =>
			'scope' in event && event.scope === identityCommandScope(context),
		currentReader: ({ context, event }: { context: Context; event: Event }) =>
			event.type === 'ATTACH_BOUND' &&
			sameWorkerAttachmentScope(context.scope, event.scope) &&
			context.facts?.active === true &&
			context.facts.documentId === event.documentId &&
			(event.book
				? event.book.requestId === context.facts.book?.requestId &&
					event.book.generation === context.facts.book.generation &&
					event.book.chapterId === context.facts.book.chapterId
				: context.facts.book === undefined),
		currentLibrary: ({ context, event }: { context: Context; event: Event }) =>
			'scope' in event &&
			typeof event.scope === 'object' &&
			sameWorkerAttachmentScope(context.scope, event.scope) &&
			!!context.library &&
			context.facts?.active === true,
		applicationDrained: ({ event }: { event: Event }) =>
			event.type === 'APPLICATION_CLOSED' && event.clean
	}
}).createMachine({
	id: 'worker-host',
	initial: 'running',
	context: ({ input }) => ({
		pending: { identity: undefined, library: undefined, recovery: undefined, commands: undefined },
		activeBinding: {
			identity: undefined,
			library: undefined,
			recovery: undefined,
			commands: undefined
		},
		pendingScope: undefined,
		bindingGeneration: 0,
		facts: undefined,
		surfaces: [],
		surfaceSequence: 0,
		applicationClosed: false,
		closeIssue: undefined,
		renderRevision: 0,
		oauthScope: undefined,
		reloadFrom: undefined,
		redirect: undefined,
		input,
		identityGeneration: 0,
		library: undefined,
		scope: { sessionRevision: 0, selection: { workspaceId: null, revision: 0 } },
		limit: 50,
		tagForm: undefined,
		tagArticleId: ''
	}),
	output: ({ context }) =>
		context.reloadFrom
			? { outcome: 'closed', redirect: undefined, reloadFrom: context.reloadFrom }
			: { outcome: 'closed', redirect: context.redirect },
	on: {
		NEWER_BUILD: ({ context, event, value }, enq) => {
			if (!matchesState({ running: 'accepting' }, value) || context.reloadFrom) return
			enq.raise({ type: 'SHUTDOWN' })
			return { context: { reloadFrom: event.build, redirect: undefined } }
		},
		RENDER: ({ context }) => ({ context: { renderRevision: context.renderRevision + 1 } }),
		CLOSE_ISSUE: ({ context, event }) => ({
			context: {
				closeIssue: context.closeIssue?.reason === 'failed' ? context.closeIssue : event.issue
			}
		}),
		SURFACE_CLOSED: ({ context, event }, enq) => {
			const slot = context.surfaces.find((slot) => slot.id === event.id)
			if (!slot) return
			enq.stop(slot.subscription)
			enq.stop(slot.child)
			return { context: { surfaces: context.surfaces.filter((candidate) => candidate !== slot) } }
		}
	},
	states: {
		running: {
			initial: 'accepting',
			on: {
				APPLICATION_CLOSED: (args) => {
					if (args.guards.applicationDrained(args)) {
						return { target: '.draining', context: { applicationClosed: true } }
					}
					return {
						target: 'failed',
						context: { closeIssue: { stage: 'application', reason: 'failed' } }
					}
				}
			},
			invoke: [
				{
					id: 'oauth',
					src: 'oauth',
					onSnapshot: ({ context }) => ({
						context: { renderRevision: context.renderRevision + 1 }
					}),
					input: ({ context }) => ({ callbackAttempt: context.input.callbackAttempt })
				},
				{
					id: 'application',
					src: 'application',
					onSnapshot: ({ event }, enq) =>
						enq.raise({
							type: 'APPLICATION_OBSERVED',
							facts: applicationBindingFacts(event.snapshot)
						}),
					input: ({ context }: { context: Context }) => context.input,
					onDone: (args, enq) => {
						enq.raise({
							type: 'APPLICATION_CLOSED',
							clean: args.event.output.clean
						})
					},
					onError: {
						target: 'failed',
						context: { closeIssue: { stage: 'application', reason: 'failed' } }
					}
				}
			],
			states: {
				accepting: {
					initial: 'unbound',
					states: {
						unbound: {},
						retiring: {
							initial: 'waiting',
							entry: ({ context }, enq) => {
								enq.stop(context.tagForm)
								for (const slot of context.surfaces) enq.sendTo(slot.child, { type: 'SHUTDOWN' })
								return {
									context: {
										library: undefined,
										facts: undefined,
										tagForm: undefined,
										tagArticleId: ''
									}
								}
							},
							always: ({ context }, enq) => {
								if (context.surfaces.length) return
								const library = context.pending.library
								const identityGeneration = sameIdentity(context.activeBinding, context.pending)
									? context.identityGeneration
									: context.identityGeneration + 1
								const lease = context.pending.commands?.lease
								const tagForm = library
									? enq.spawn('tagForm', {
											input: {
												library: context.pending.commands
													? workspaceLibraryCommands(context.pending.commands)
													: { send: refuseLibraryCommand }
											}
										})
									: undefined
								return {
									target: 'bound',
									context: {
										activeBinding: context.pending,
										library,
										identityGeneration,
										tagForm,
										scope: context.pendingScope ?? {
											sessionRevision: identityGeneration,
											selection: {
												workspaceId:
													lease?.request.workspaceId ??
													library?.getSnapshot().context.capability?.libraryId ??
													null,
												revision: context.bindingGeneration,
												...(lease
													? {
															activation: {
																attachment: context.bindingGeneration + 1,
																epoch: lease.epoch
															}
														}
													: {})
											}
										},
										limit: 50,
										facts: undefined
									}
								}
							},
							states: {
								waiting: { timeout: 'attachmentDeadline', onTimeout: { target: 'overdue' } },
								overdue: {
									entry: ({ context }) => ({
										context: {
											closeIssue: context.closeIssue ?? { stage: 'attachments', reason: 'overdue' }
										}
									})
								}
							}
						},
						bound: {
							invoke: {
								id: 'bindingObservation',
								src: 'bindingObservation',
								input: ({ context }) => ({
									library: context.library,
									tagForm: context.tagForm,
									generation: context.bindingGeneration
								})
							}
						}
					},
					on: {
						ATPROTO: (args, enq) => {
							if (!args.guards.currentAccount(args)) return
							enq.sendTo('oauth', {
								type: 'BEGIN',
								handle: args.event.handle,
								authorizationScope: args.event.authorizationScope
							})
							return { context: { oauthScope: identityCommandScope(args.context) } }
						},
						OAUTH_RETURNED: ({ context }, enq) => {
							enq(() => context.input.authReturned?.())
						},
						OAUTH_REDIRECT: ({ context, event, value }, enq) => {
							if (
								context.oauthScope !== identityCommandScope(context) ||
								matchesState({ running: { accepting: 'retiring' } }, value)
							)
								return
							enq.sendTo('application', { type: 'SHUTDOWN' })
							return { target: 'draining', context: { redirect: event.url } }
						},

						APPLICATION_OBSERVED: ({ context, event, value }) => {
							if (
								sameApplicationBinding(context.activeBinding, event.facts) &&
								!matchesState({ running: { accepting: 'retiring' } }, value)
							)
								return { context: { renderRevision: context.renderRevision + 1 } }
							if (matchesState({ running: { accepting: 'retiring' } }, value))
								return { context: { pending: event.facts } }
							return {
								target: '.retiring',
								context: {
									pending: event.facts,
									pendingScope: undefined,
									bindingGeneration: context.bindingGeneration + 1
								}
							}
						},
						BIND_RECOVERY: ({ context, event }) => ({
							target: '.retiring',
							context: {
								pending: {
									identity: context.activeBinding.identity,
									library: context.library,
									recovery: event.binding,
									commands: context.activeBinding.commands
								},
								pendingScope: undefined,
								bindingGeneration: context.bindingGeneration + 1
							}
						}),
						BIND_LIBRARY: ({ context, event }) => ({
							target: '.retiring',
							context: {
								pending: {
									identity: context.activeBinding.identity,
									library: event.library,
									recovery: context.activeBinding.recovery,
									commands: undefined
								},
								pendingScope: event.scope,
								bindingGeneration: context.bindingGeneration + 1
							}
						}),
						LIBRARY_OBSERVED: ({ context, event }) =>
							event.generation === context.bindingGeneration &&
							event.facts.library === context.library
								? { context: { facts: event.facts, renderRevision: context.renderRevision + 1 } }
								: undefined,
						BINDING_FAILED: ({ context, event }) =>
							event.generation === context.bindingGeneration
								? { target: '#worker-host.failed' }
								: undefined,
						LIBRARY: (args, enq) => {
							if (!args.guards.currentLibrary(args)) return
							const { context, event } = args
							if (!context.activeBinding.commands) {
								enq(refuseLibraryCommand, event.event)
								return
							}
							enq(workspaceLibraryCommands(context.activeBinding.commands).send, event.event)
							return {
								context: ['QUERY', 'FILTER', 'TAG_FILTER'].includes(event.event.type)
									? { limit: 50 }
									: { limit: context.limit }
							}
						},
						TAG_EDIT: (args) => {
							if (!args.guards.currentLibrary(args)) return
							return { context: { tagArticleId: args.event.id ?? '' } }
						},
						MORE: (args) => {
							if (!args.guards.currentLibrary(args)) return
							return { context: { limit: args.context.limit + 50 } }
						},
						ATTACH_BOUND: (args, enq) => {
							const { context, event, self } = args
							if (!event.port || !event.fullscreen) return
							const child = enq.spawn('surface', {
								input: {
									id: `${context.bindingGeneration}:${context.surfaceSequence + 1}`,
									port: event.port,
									fullscreen: event.fullscreen,
									library:
										args.guards.currentReader(args) && context.activeBinding.commands
											? workspaceLibraryCommands(context.activeBinding.commands)
											: undefined,
									documentId: event.documentId,
									...(event.book ? { book: event.book } : {}),
									sources: event.sources,
									deadlineMs: context.input.closePolicy?.surfaceMs ?? REALM_CLOSE_POLICY.surfaceMs,
									onBlocked: () =>
										self.send({
											type: 'CLOSE_ISSUE',
											issue: { stage: 'reader', reason: 'failed' }
										}),
									onOverdue: () =>
										self.send({
											type: 'CLOSE_ISSUE',
											issue: { stage: 'reader', reason: 'overdue' }
										})
								}
							})
							const id = `${context.bindingGeneration}:${context.surfaceSequence + 1}`
							const subscription = enq.subscribeTo(child, {
								done: (): Event => ({ type: 'SURFACE_CLOSED', id }),
								error: (): Event => ({
									type: 'CLOSE_ISSUE',
									issue: { stage: 'reader', reason: 'failed' }
								})
							})
							return {
								context: {
									surfaceSequence: context.surfaceSequence + 1,
									surfaces: [...context.surfaces, { id, child, subscription }]
								}
							}
						},
						TAG_FORM: (args, enq) => {
							const { context } = args
							if (args.guards.resettingTags(args)) {
								enq.sendTo(required(context.tagForm), { type: 'RESET' })
								return {}
							}
							if (args.guards.currentLibrary(args)) {
								enq.sendTo(
									required(context.tagForm),
									(({ context, event }) => {
										if (event.type !== 'TAG_FORM' || event.event.type !== 'SELECT')
											throw new Error('Tag selection unavailable')
										const intent = event.event
										const tags = context.facts?.tags[intent.id]
										return {
											...intent,
											previous: tags ?? [],
											enabled: tags !== undefined && context.facts?.active === true
										}
									})(args)
								)
								return {}
							}
						},
						ACCOUNT: (args, enq) => {
							if (!args.guards.currentAccount(args)) return
							enq.sendTo('application', args.event.event)
						},
						SHUTDOWN: (args, enq) => {
							enq.sendTo('application', { type: 'SHUTDOWN' })
							return { target: 'draining' }
						}
					}
				},
				draining: {
					initial: 'waiting',
					entry: ({ context }, enq) => {
						enq.stop(context.tagForm)
						for (const slot of context.surfaces) enq.sendTo(slot.child, { type: 'SHUTDOWN' })
						return {
							context: {
								library: undefined,
								facts: undefined,

								tagForm: undefined
							}
						}
					},
					always: ({ context }) =>
						context.applicationClosed && context.surfaces.length === 0
							? { target: '#worker-host.closingRealm' }
							: undefined,
					states: {
						waiting: { timeout: 'drainDeadline', onTimeout: { target: 'overdue' } },
						overdue: {
							entry: ({ context }) => ({
								context: {
									closeIssue: context.closeIssue ?? { stage: 'application', reason: 'overdue' }
								}
							})
						}
					}
				}
			}
		},
		closingRealm: {
			invoke: {
				id: 'realmClose',
				src: 'realmClose',
				input: ({ context }) => ({
					session: context.input.session,
					...(context.input.closeAccountStore
						? { closeAccountStore: context.input.closeAccountStore }
						: {}),
					...(context.input.closeBroker
						? {
								broker: {
									identity: required(context.input.brokerIdentity),
									close: context.input.closeBroker
								}
							}
						: {}),
					...(context.input.closePolicy ? { closePolicy: context.input.closePolicy } : {})
				}),
				onSnapshot: ({ context, event }) => ({
					context: { closeIssue: selectRealmCloseIssue(event.snapshot) ?? context.closeIssue }
				}),
				onDone: ({ event }) =>
					event.output.outcome === 'closed'
						? { target: 'closed' }
						: { target: 'failed', context: { closeIssue: event.output.issue } },
				onError: {
					target: 'failed',
					context: { closeIssue: { stage: 'session', reason: 'failed' } }
				}
			}
		},
		closed: { type: 'final' },
		failed: {}
	}
})
export type WorkerHost = ActorRefFrom<typeof workerHostMachine>

export function selectWorkerHostCloseStage(
	snapshot: import('xstate').SnapshotFrom<typeof workerHostMachine>
) {
	const closing = snapshot.children.realmClose?.getSnapshot()
	return closing ? selectRealmCloseStage(closing) : undefined
}

export function selectWorkerRecoveryScope(
	snapshot: import('xstate').SnapshotFrom<typeof workerHostMachine>
) {
	const current = snapshot.context.input.session.view.get().observation
	return snapshot.matches({ running: { accepting: 'bound' } }) &&
		snapshot.context.activeBinding.recovery &&
		current?.status === 'ready' &&
		current.binding === snapshot.context.activeBinding.identity
		? {
				identityId: current.identityId,
				generation: snapshot.context.identityGeneration
			}
		: undefined
}
export function selectWorkerRecoveryReader(host: WorkerHost, scope: number) {
	const binding = host.getSnapshot().context.activeBinding.recovery
	if (!binding || selectWorkerRecoveryScope(host.getSnapshot())?.generation !== scope)
		return undefined
	return async () => {
		if (selectWorkerRecoveryScope(host.getSnapshot())?.generation !== scope)
			throw new Error('Recovery unavailable')
		const phrase = await readRecoveryPhraseBinding(binding)
		if (selectWorkerRecoveryScope(host.getSnapshot())?.generation !== scope)
			throw new Error('Recovery unavailable')
		return phrase
	}
}
