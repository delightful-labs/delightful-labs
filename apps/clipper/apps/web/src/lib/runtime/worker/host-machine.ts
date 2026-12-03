import {
	workspaceLibraryCommands,
	refuseLibraryCommand
} from '../../machines/runtime/workspace-library.js'
import { atprotoMachine } from '../../machines/runtime/atproto.js'
import type { EventPayload } from '../../machines/events.js'
import {
	types,
	createCallbackLogic,
	setup,
	createAsyncLogic,
	type ActorRefFrom,
	matchesState
} from 'xstate'
import { hasDetachedTransactions } from '../../backend/jazz/transaction.js'

import type { WorkerHostClosed } from 'delightful-local-first/worker/channel/contracts'
import {
	sessionCloseMachine,
	selectSessionCloseStage
} from 'delightful-local-first/session/runtime'
import type { AccountInput, RecoveryBinding } from '../../contracts/account.js'
import { createApplicationReadinessMachine } from '../../machines/runtime/application-readiness.js'
import type { RuntimeCommand } from './protocol.js'
import { libraryMachine } from '../../machines/capture/library.js'
import { tagFormMachine } from '../../machines/capture/tag-form.js'
import type { ReaderSurface } from '../../reader/surface.js'
import { createRecoveryOwner } from './recovery-owner.js'
import type { RecoveryOwner } from './recovery-owner.js'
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

function sameRecovery(left: ApplicationBindingFacts, right: ApplicationBindingFacts) {
	return (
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
	return context.recovery ? required(context.recovery.sessionId) : context.scope
}
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Worker binding unavailable')
	return value
}
const application = createApplicationReadinessMachine(observeBrowserConnection)
type Input = AccountInput & {
	scope: string
	callbackAttempt?: string | null | undefined
	authReturned?: () => void
	closeAccountStore?: () => Promise<void>
	closeBroker?: () => Promise<WorkerHostClosed>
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
	pendingScope: string | undefined
	bindingGeneration: number
	facts: ReturnType<typeof libraryBindingFacts> | undefined
	surfaces: SurfaceSlot[]
	surfaceSequence: number
	applicationClosed: boolean
	closeIssue: WorkerCloseIssue | undefined
	renderRevision: number
	oauthScope: string | undefined
	reloadFrom: string | undefined
	redirect: string | undefined
	recovery: RecoveryOwner | undefined
	input: Input
	library: LibraryRef | undefined
	scope: string
	limit: number
	tagArticleId: string
	tagForm: import('xstate').ActorFromLogic<typeof tagFormMachine> | undefined
}
type Event =
	| { type: 'APPLICATION_OBSERVED'; facts: ApplicationBindingFacts }
	| { type: 'LIBRARY_OBSERVED'; facts: ReturnType<typeof libraryBindingFacts>; generation: number }
	| { type: 'BINDING_IDENTIFIED'; scope: string; generation: number }
	| { type: 'SURFACE_CLOSED'; id: string }
	| { type: 'CLOSE_ISSUE'; issue: WorkerCloseIssue }
	| { type: 'RENDER' }
	| { type: 'BINDING_FAILED'; generation: number }
	| RuntimeCommand
	| { type: 'BIND_RECOVERY'; binding: RecoveryBinding | undefined }
	| { type: 'BIND_LIBRARY'; library: LibraryRef | undefined; scope: string }
	| {
			type: 'ATTACH_BOUND'
			scope: string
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
	| { type: 'SESSION_CLOSE_STAGE'; stage: 'acquisition' | 'session' }
	| { type: 'APPLICATION_CLOSED'; clean: boolean }
const bindingIdentity = createCallbackLogic<
	never,
	{ scope: string | undefined; generation: number }
>(({ input, sendBack }) =>
	sendBack({
		type: 'BINDING_IDENTIFIED',
		scope: input.scope ?? crypto.randomUUID(),
		generation: input.generation
	})
)
const actors = {
	bindingIdentity,
	bindingObservation,
	surface: readerSurfaceLeaseMachine,
	oauth: atprotoMachine,
	application,
	tagForm: tagFormMachine,
	close: sessionCloseMachine,
	custody: createAsyncLogic({ run: async () => !hasDetachedTransactions() }),
	closeAccountStore: createAsyncLogic<void, () => Promise<void>>({ run: ({ input }) => input() }),
	closeTransport: createAsyncLogic<WorkerHostClosed, () => Promise<WorkerHostClosed>>({
		run: ({ input }) => input()
	})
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
			RECOVERY: types<EventPayload<Event, 'RECOVERY'>>(),
			ACCOUNT: types<EventPayload<Event, 'ACCOUNT'>>(),
			LIBRARY: types<EventPayload<Event, 'LIBRARY'>>(),
			MORE: types<EventPayload<Event, 'MORE'>>(),
			TAG_EDIT: types<EventPayload<Event, 'TAG_EDIT'>>(),
			ATTACH: types<EventPayload<Event, 'ATTACH'>>(),
			TAG_FORM: types<EventPayload<Event, 'TAG_FORM'>>(),
			BIND_RECOVERY: types<EventPayload<Event, 'BIND_RECOVERY'>>(),
			BIND_LIBRARY: types<EventPayload<Event, 'BIND_LIBRARY'>>(),
			ATTACH_BOUND: types<EventPayload<Event, 'ATTACH_BOUND'>>(),
			SESSION_CLOSE_STAGE: types<EventPayload<Event, 'SESSION_CLOSE_STAGE'>>(),
			LIBRARY_OBSERVED: types<EventPayload<Event, 'LIBRARY_OBSERVED'>>(),
			BINDING_IDENTIFIED: types<EventPayload<Event, 'BINDING_IDENTIFIED'>>(),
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
			custody: types<import('xstate').ActorRefFrom<(typeof actors)['custody']>>(),
			tagForm: types<import('xstate').ActorRefFrom<(typeof actors)['tagForm']>>(),
			closeAccountStore: types<import('xstate').ActorRefFrom<typeof actors.closeAccountStore>>(),
			closeBroker: types<import('xstate').ActorRefFrom<typeof actors.closeTransport>>(),
			bindingIdentity: types<ActorRefFrom<typeof bindingIdentity>>(),
			bindingObservation: types<ActorRefFrom<typeof bindingObservation>>(),
			close: types<import('xstate').ActorRefFrom<(typeof actors)['close']>>()
		}
	},
	actors,
	delays: {
		drainDeadline: ({ context }) =>
			context.input.closePolicy?.drainMs ?? REALM_CLOSE_POLICY.drainMs,
		acquisitionDeadline: ({ context }) =>
			context.input.closePolicy?.acquisitionMs ?? REALM_CLOSE_POLICY.acquisitionMs,
		sessionCloseDeadline: ({ context }) =>
			context.input.closePolicy?.sessionCloseMs ?? REALM_CLOSE_POLICY.sessionCloseMs,
		attachmentDeadline: ({ context }) =>
			context.input.closePolicy?.surfaceMs ?? REALM_CLOSE_POLICY.surfaceMs
	},
	guards: {
		hasBroker: ({ context }: { context: Context }) => context.input.closeBroker !== undefined,
		hasAccountStore: ({ context }: { context: Context }) =>
			context.input.closeAccountStore !== undefined,
		suppliedRecovery: ({ event }: { event: Event }) =>
			event.type === 'BIND_RECOVERY' && !!event.binding,
		currentRecovery: ({ context, event }: { context: Context; event: Event }) =>
			event.type === 'RECOVERY' &&
			event.scope === identityCommandScope(context) &&
			!!context.recovery,
		suppliedLibrary: ({ event }: { event: Event }) =>
			event.type === 'BIND_LIBRARY' && !!event.library,
		resettingTags: ({ context, event }: { context: Context; event: Event }) =>
			event.type === 'TAG_FORM' &&
			event.event.type === 'RESET' &&
			event.scope === context.scope &&
			!!context.tagForm,
		currentAccount: ({ context, event }: { context: Context; event: Event }) =>
			'scope' in event && event.scope === identityCommandScope(context),
		currentReader: ({ context, event }: { context: Context; event: Event }) =>
			event.type === 'ATTACH_BOUND' &&
			event.scope === context.scope &&
			context.facts?.active === true &&
			context.facts.documentId === event.documentId &&
			(event.book
				? event.book.requestId === context.facts.book?.requestId &&
					event.book.generation === context.facts.book.generation &&
					event.book.chapterId === context.facts.book.chapterId
				: context.facts.book === undefined),
		currentLibrary: ({ context, event }: { context: Context; event: Event }) =>
			'scope' in event &&
			event.scope === context.scope &&
			!!context.library &&
			context.facts?.active === true,
		applicationDrained: ({ event }: { event: Event }) =>
			event.type === 'APPLICATION_CLOSED' && event.clean
	}
}).createMachine({
	id: 'worker-host',
	initial: 'running',
	context: ({ input }) => ({
		pending: { library: undefined, recovery: undefined, commands: undefined },
		activeBinding: { library: undefined, recovery: undefined, commands: undefined },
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
		recovery: undefined,
		library: undefined,
		scope: input.scope,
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
								if (!sameRecovery(context.activeBinding, context.pending))
									enq.stop(context.recovery)
								for (const slot of context.surfaces) enq.sendTo(slot.child, { type: 'SHUTDOWN' })
								return {
									context: {
										library: undefined,
										facts: undefined,
										tagForm: undefined,
										recovery: sameRecovery(context.activeBinding, context.pending)
											? context.recovery
											: undefined,
										tagArticleId: ''
									}
								}
							},
							always: ({ context }) =>
								context.surfaces.length === 0 ? { target: 'identifying' } : undefined,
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
						identifying: {
							invoke: {
								id: 'bindingIdentity',
								src: 'bindingIdentity',
								input: ({ context }) => ({
									scope: context.pendingScope,
									generation: context.bindingGeneration
								})
							},
							on: {
								BINDING_IDENTIFIED: ({ context, event }, enq) => {
									if (event.generation !== context.bindingGeneration) return
									const library = context.pending.library
									if (!sameRecovery(context.activeBinding, context.pending))
										enq.stop(context.recovery)
									const recovery =
										sameRecovery(context.activeBinding, context.pending) && context.recovery
											? context.recovery
											: context.pending.recovery
												? enq.spawn(createRecoveryOwner(context.pending.recovery), {
														input: undefined
													})
												: undefined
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
											recovery,
											tagForm,
											scope: event.scope,
											limit: 50,
											facts: undefined
										}
									}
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
									recovery: context.recovery,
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
								matchesState({ running: { accepting: 'retiring' } }, value) ||
								matchesState({ running: { accepting: 'identifying' } }, value)
							)
								return
							enq.sendTo('application', { type: 'SHUTDOWN' })
							return { target: 'draining', context: { redirect: event.url } }
						},

						APPLICATION_OBSERVED: ({ context, event, value }) => {
							if (
								sameApplicationBinding(context.activeBinding, event.facts) &&
								!matchesState({ running: { accepting: 'retiring' } }, value) &&
								!matchesState({ running: { accepting: 'identifying' } }, value)
							)
								return { context: { renderRevision: context.renderRevision + 1 } }
							if (
								matchesState({ running: { accepting: 'retiring' } }, value) ||
								matchesState({ running: { accepting: 'identifying' } }, value)
							)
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
									library: context.library,
									recovery: event.binding,
									commands: context.activeBinding.commands
								},
								pendingScope: undefined,
								bindingGeneration: context.bindingGeneration + 1
							}
						}),
						RECOVERY: (args, enq) => {
							if (!args.guards.currentRecovery(args)) return
							enq.sendTo(
								required(args.context.recovery),
								(({ event }) => {
									if (event.type !== 'RECOVERY') throw new Error('Recovery intent unavailable')
									return event.event
								})(args)
							)
						},
						BIND_LIBRARY: ({ context, event }) => ({
							target: '.retiring',
							context: {
								pending: {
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
						enq.stop(context.recovery)
						enq.stop(context.tagForm)
						for (const slot of context.surfaces) enq.sendTo(slot.child, { type: 'SHUTDOWN' })
						return {
							context: {
								library: undefined,
								facts: undefined,
								recovery: undefined,
								tagForm: undefined
							}
						}
					},
					always: ({ context }) =>
						context.applicationClosed && context.surfaces.length === 0
							? { target: '#worker-host.settlingAcquisition' }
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
		settlingAcquisition: {
			invoke: {
				id: 'custody',
				src: 'custody',
				onDone: ({ event }) =>
					event.output
						? { target: 'closingSession' }
						: {
								target: 'failed',
								context: { closeIssue: { stage: 'application', reason: 'custody' } }
							},
				onError: {
					target: 'failed',
					context: { closeIssue: { stage: 'application', reason: 'custody' } }
				}
			}
		},
		closingSession: {
			initial: 'acquisition',
			states: {
				acquisition: {
					initial: 'waiting',
					states: {
						waiting: { timeout: 'acquisitionDeadline', onTimeout: { target: 'overdue' } },
						overdue: {
							entry: ({ context }) => ({
								context: {
									closeIssue: context.closeIssue ?? { stage: 'acquisition', reason: 'overdue' }
								}
							})
						}
					}
				},
				session: {
					initial: 'waiting',
					states: {
						waiting: { timeout: 'sessionCloseDeadline', onTimeout: { target: 'overdue' } },
						overdue: {
							entry: ({ context }) => ({
								context: {
									closeIssue: context.closeIssue ?? { stage: 'session', reason: 'overdue' }
								}
							})
						}
					}
				}
			},
			on: {
				SESSION_CLOSE_STAGE: ({ event, value }) =>
					event.stage === 'session' && matchesState({ closingSession: 'acquisition' }, value)
						? { target: '.session' }
						: undefined
			},
			invoke: {
				id: 'close',
				src: 'close',
				input: ({ context }) => context.input.session,
				onSnapshot: ({ event }, enq) =>
					enq.raise({
						type: 'SESSION_CLOSE_STAGE',
						stage: selectSessionCloseStage(event.snapshot)
					}),
				onDone: (args) =>
					args.event.output.outcome === 'closed'
						? {
								target: args.guards.hasAccountStore(args)
									? 'closingAccountStore'
									: args.guards.hasBroker(args)
										? 'closingBroker'
										: 'closed'
							}
						: { target: 'failed', context: { closeIssue: { stage: 'session', reason: 'failed' } } },
				onError: {
					target: 'failed',
					context: { closeIssue: { stage: 'session', reason: 'failed' } }
				}
			}
		},

		closingAccountStore: {
			invoke: {
				id: 'closeAccountStore',
				src: 'closeAccountStore',
				input: ({ context }) => required(context.input.closeAccountStore),
				onDone: (args) => ({ target: args.guards.hasBroker(args) ? 'closingBroker' : 'closed' }),
				onError: {
					target: 'failed',
					context: { closeIssue: { stage: 'account-store', reason: 'failed' } }
				}
			}
		},
		closingBroker: {
			invoke: {
				id: 'closeBroker',
				src: 'closeTransport',
				input: ({ context }) => required(context.input.closeBroker),
				onDone: { target: 'closed' },
				onError: {
					target: 'failed',
					context: { closeIssue: { stage: 'broker', reason: 'failed' } }
				}
			}
		},

		closed: { type: 'final' },
		failed: {}
	}
})
export type WorkerHost = ActorRefFrom<typeof workerHostMachine>
