import { createAsyncLogic, matchesState, setup, types, type SnapshotFrom } from 'xstate'
import { createAuthorityClientOperation } from './authority-client-operation.js'
import type {
	SharingCapability,
	SharingCommand,
	SharingCommandEvent,
	SharingIntent,
	SharingLink,
	SharingMessages,
	SharingReply,
	SharingRequest,
	SharingReview,
	SharingScope,
	SharingTarget,
	SharingView
} from '../../contracts/workspace-sharing.js'

function required<Value>(value: Value | undefined): Value {
	if (value === undefined) throw new Error('Missing sharing resource')
	return value
}
function sameScope(a: SharingScope | null, b: SharingScope | null) {
	return (
		a === b ||
		Boolean(
			a &&
			b &&
			a.binding === b.binding &&
			a.identityId === b.identityId &&
			a.generation === b.generation &&
			a.authenticated === b.authenticated
		)
	)
}
function safeIntent<Role>(command: SharingCommand<Role>): SharingIntent<Role> | undefined {
	if (command.kind === 'review') return
	if (command.kind === 'accept') return { kind: 'accept', invitationId: command.link.invitationId }
	if (command.kind === 'status') return command.original
	return command
}
function releaseReply<Role>(reply: SharingReply<Role>) {
	if (reply.kind === 'issued') reply.link.secret.release()
}
type Observation = { scope: SharingScope | null; online: boolean }

/** One identity-owned interaction. Domain permissions and wire formats stay with the consumer. */
export function createSharingMachine<Role, Message>(configuration: {
	capability: SharingCapability<Role>
	messages: SharingMessages<Message>
}) {
	type Request = SharingRequest<Role>
	type Identity = Pick<Request, 'operationId' | 'scope'>
	type Capability = {
		assess: (identity: Identity) => ReturnType<SharingCapability<Role>['assess']>
		execute: (request: Request) => PromiseLike<SharingReply<Role>>
	}
	type Context = Observation & {
		resources: {
			link: SharingLink | undefined
			selected: SharingCommand<Role> | undefined
			request: Request | undefined
		}
		data: {
			target: SharingTarget | null
			attachment: SharingScope | null
			review: SharingReview<Role> | null
			issued: { invitationId: string; expiresAt: number } | null
			last: { operationId: string; intent: SharingIntent<Role> } | undefined
			accepted: { operationId: string; workspaceId: string; membershipId: string } | null
		}
		ui: { message: Message | null }
	}
	const operation = createAuthorityClientOperation<
		Identity,
		Request,
		SharingReply<Role>,
		Capability
	>({
		capture: (request) => ({ ...request, command: { ...request.command } }),
		identity: ({ operationId, scope }) => ({ operationId, scope }),
		valid: ({ operationId, scope }) => Boolean(operationId.trim() && scope.identityId.trim()),
		execute: (capability, request) => capability.execute(request)
	})
	const capability: Capability = {
		assess: ({ scope }) => configuration.capability.assess(scope),
		execute: (request) => configuration.capability.execute(request)
	}
	const generate = createAsyncLogic({ run: async () => configuration.capability.newOperationId() })
	const copy = createAsyncLogic({
		run: async ({ input }: { input: SharingLink }) => configuration.capability.copy(input)
	})
	const model = setup({
		schemas: {
			input: types<Observation>(),
			context: types<Context>(),
			output: types<{ outcome: 'closed' }>(),
			events: {
				OPEN: types<Omit<Extract<SharingCommandEvent<Role>, { type: 'OPEN' }>, 'type'>>(),
				REVIEW: types<{ link: SharingLink }>(),
				ISSUE: types<{ role: Role }>(),
				ACCEPT: types(),
				REMOVE: types<{ subjectId: string }>(),
				LEAVE: types<{ workspaceId: string }>(),
				CHECK_STATUS: types(),
				COPY: types(),
				CLOSE: types(),
				SHUTDOWN: types(),
				OBSERVE: types<Observation>()
			},
			internalEvents: { SCOPE_CHANGED: types() },
			children: { operation: types<import('xstate').ActorRefFrom<typeof operation>>() }
		},
		actors: { operation, generate, copy }
	})
	type Entry = Extract<
		NonNullable<Parameters<typeof model.createStateConfig>[0]['entry']>,
		(...args: never[]) => unknown
	>
	type Queue = Parameters<Entry>[1]
	const clear = ({ context }: { context: Context }, enq: Queue) => {
		enq(() => context.resources.link?.secret.release())
		return {
			context: {
				resources: { link: undefined, selected: undefined, request: undefined },
				data: {
					attachment: null,
					target: null,
					review: null,
					issued: null,
					last: undefined,
					accepted: null
				},
				ui: { message: null }
			} satisfies Partial<Context>
		}
	}
	const releaseIncoming = (
		{ context, event }: { context: Context; event: { link: SharingLink } },
		enq: Queue
	) => {
		if (event.link.secret !== context.resources.link?.secret) enq(() => event.link.secret.release())
	}
	const messages = configuration.messages
	return model.createMachine({
		id: 'sharing',
		initial: 'idle',
		context: ({ input }) => ({
			...input,
			resources: { link: undefined, selected: undefined, request: undefined },
			data: {
				attachment: null,
				target: null,
				review: null,
				issued: null,
				last: undefined,
				accepted: null
			},
			ui: { message: null }
		}),
		output: () => ({ outcome: 'closed' }),
		on: {
			REVIEW: releaseIncoming,
			OBSERVE: ({ context, event, value }, enq) => {
				if (!sameScope(context.scope, event.scope)) enq.raise({ type: 'SCOPE_CHANGED' })
				return {
					context: {
						scope: event.scope,
						online: event.online,
						ui:
							matchesState('uncertain', value) && event.online && !context.online
								? { message: messages.unknown }
								: context.ui
					}
				}
			},
			CLOSE: { target: '.idle' },
			SCOPE_CHANGED: { target: '.idle' },
			SHUTDOWN: { target: '.closed' }
		},
		states: {
			idle: {
				entry: clear,
				on: {
					OPEN: ({ event, context }) => ({
						target: 'managing',
						context: {
							data: { ...context.data, attachment: context.scope, target: { ...event.target } }
						}
					}),
					REVIEW: ({ context, event }) => ({
						target: 'admitting',
						context: {
							data: { ...context.data, attachment: context.scope },
							resources: {
								...context.resources,
								link: event.link,
								selected: { kind: 'review', link: event.link }
							}
						}
					}),
					LEAVE: ({ context, event }) => ({
						target: 'admitting',
						context: {
							data: { ...context.data, attachment: context.scope },
							resources: {
								...context.resources,
								selected: { kind: 'leave', workspaceId: event.workspaceId }
							}
						}
					})
				}
			},
			managing: {
				on: {
					ISSUE: ({ context, event }) =>
						context.data.target
							? {
									target: 'admitting',
									context: {
										resources: {
											...context.resources,
											selected: { kind: 'issue', target: context.data.target, role: event.role }
										}
									}
								}
							: undefined,
					REMOVE: ({ context, event }) =>
						context.data.target
							? {
									target: 'admitting',
									context: {
										resources: {
											...context.resources,
											selected: {
												kind: 'remove',
												target: context.data.target,
												subjectId: event.subjectId
											}
										}
									}
								}
							: undefined
				}
			},
			admitting: {
				type: 'choice',
				choice: ({ context }) => {
					if (!context.scope?.authenticated)
						return {
							target: 'unavailable',
							context: { ui: { message: messages.sessionUnavailable } }
						}
					if (!context.online)
						return {
							target: context.resources.selected?.kind === 'status' ? 'uncertain' : 'unavailable',
							context: { ui: { message: messages.offline } }
						}
					if (context.resources.selected?.kind === 'status') {
						const last = required(context.data.last)
						return {
							target: 'operating',
							context: {
								resources: {
									...context.resources,
									request: {
										operationId: last.operationId,
										scope: context.scope,
										command: context.resources.selected
									}
								},
								ui: { message: null }
							}
						}
					}
					return { target: 'generating', context: { ui: { message: null } } }
				}
			},
			generating: {
				invoke: {
					src: 'generate',
					input: {},
					onDone: ({ context, event }) => {
						if (!context.scope) return { target: 'idle' }
						const command = required(context.resources.selected),
							intent = safeIntent(command)
						return {
							target: 'operating',
							context: {
								resources: {
									...context.resources,
									request: { operationId: event.output, scope: context.scope, command }
								},
								data: {
									...context.data,
									last: intent ? { operationId: event.output, intent } : undefined
								}
							}
						}
					},
					onError: { target: 'unavailable', context: { ui: { message: messages.failed } } }
				}
			},
			operating: {
				initial: 'waiting',
				states: {
					waiting: {
						on: {
							CLOSE: (_, enq) => {
								enq.sendTo('operation', { type: 'CANCEL' })
								return { target: 'cancelling' }
							},
							SCOPE_CHANGED: (_, enq) => {
								enq.sendTo('operation', { type: 'INVALIDATE' })
								return { target: 'cancelling' }
							},
							SHUTDOWN: (_, enq) => {
								enq.sendTo('operation', { type: 'SHUTDOWN' })
								return { target: 'closing' }
							}
						}
					},
					cancelling: {
						on: {
							CLOSE: {},
							SCOPE_CHANGED: {},
							SHUTDOWN: (_, enq) => {
								enq.sendTo('operation', { type: 'SHUTDOWN' })
								return { target: 'closing' }
							}
						}
					},
					closing: { on: { CLOSE: {}, SCOPE_CHANGED: {}, SHUTDOWN: {} } }
				},
				invoke: {
					id: 'operation',
					src: 'operation',
					input: ({ context }) => ({ request: required(context.resources.request), capability }),
					onDone: ({ context, event, value }, enq) => {
						const completion = event.output.result
						if (
							matchesState({ operating: 'closing' }, value) ||
							matchesState({ operating: 'cancelling' }, value)
						) {
							if (completion.settlement.kind === 'confirmed') {
								const reply = completion.settlement.decision
								enq(() => releaseReply(reply))
							}
							return { target: matchesState({ operating: 'closing' }, value) ? 'closed' : 'idle' }
						}
						if (completion.settlement.kind !== 'confirmed') {
							if (
								context.data.last &&
								(completion.settlement.kind === 'unknown' ||
									context.resources.request?.command.kind === 'status')
							)
								return { target: 'uncertain' }
							return {
								target: 'unavailable',
								context: {
									ui: {
										message:
											completion.outcome === 'blocked' && completion.reason === 'sessionUnavailable'
												? messages.sessionUnavailable
												: messages.unavailable
									}
								}
							}
						}
						const reply = completion.settlement.decision
						if (reply.kind === 'issued')
							return {
								target: 'issued',
								context: {
									resources: { link: reply.link, request: undefined, selected: undefined },
									data: {
										...context.data,
										issued: { invitationId: reply.link.invitationId, expiresAt: reply.expiresAt }
									}
								}
							}
						if (reply.kind === 'reviewed')
							return {
								target: 'reviewed',
								context: {
									resources: { ...context.resources, request: undefined, selected: undefined },
									data: { ...context.data, target: reply.review.target, review: reply.review }
								}
							}
						if (reply.kind === 'unknown')
							return context.data.last
								? { target: 'uncertain' }
								: { target: 'unavailable', context: { ui: { message: messages.unavailable } } }
						if (reply.kind === 'unavailable') {
							const transient =
								reply.reason === 'sessionUnavailable' || reply.reason === 'authorityUnavailable'
							const message =
								reply.reason === 'sessionUnavailable'
									? messages.sessionUnavailable
									: reply.reason === 'invitationUnavailable'
										? messages.unavailable
										: reply.reason === 'authorityUnavailable' && !context.online
											? messages.offline
											: messages.failed
							return {
								target:
									context.resources.request?.command.kind === 'status' && transient
										? 'uncertain'
										: 'unavailable',
								context: { ui: { message } }
							}
						}
						return {
							target: 'succeeded',
							context: {
								data: {
									...context.data,
									accepted:
										reply.kind === 'accepted'
											? {
													operationId: event.output.identity.operationId,
													workspaceId: reply.workspaceId,
													membershipId: reply.membershipId
												}
											: null
								},
								ui: { message: messages.saved }
							}
						}
					},
					onError: ({ context, value }) =>
						matchesState({ operating: 'closing' }, value)
							? { target: 'closed' }
							: matchesState({ operating: 'cancelling' }, value)
								? { target: 'idle' }
								: context.data.last
									? { target: 'uncertain' }
									: { target: 'unavailable', context: { ui: { message: messages.failed } } }
				}
			},
			reviewed: {
				on: {
					ACCEPT: ({ context }) => ({
						target: 'admitting',
						context: {
							resources: {
								...context.resources,
								selected: {
									kind: 'accept',
									link: required(context.resources.link),
									target: required(context.data.review ?? undefined).target
								}
							}
						}
					})
				}
			},
			issued: { on: { COPY: { target: 'copying' } } },
			copying: {
				initial: 'waiting',
				states: {
					waiting: {
						on: {
							CLOSE: { target: 'cancelling' },
							SCOPE_CHANGED: { target: 'cancelling' },
							SHUTDOWN: { target: 'closing' }
						}
					},
					cancelling: { on: { CLOSE: {}, SCOPE_CHANGED: {}, SHUTDOWN: { target: 'closing' } } },
					closing: { on: { CLOSE: {}, SCOPE_CHANGED: {}, SHUTDOWN: {} } }
				},
				invoke: {
					src: 'copy',
					input: ({ context }) => required(context.resources.link),
					onDone: ({ value, event }) =>
						matchesState({ copying: 'closing' }, value)
							? { target: 'closed' }
							: matchesState({ copying: 'cancelling' }, value)
								? { target: 'idle' }
								: {
										target: 'issued',
										context: { ui: { message: event.output === 'manual' ? null : messages.copied } }
									},
					onError: ({ value }) =>
						matchesState({ copying: 'closing' }, value)
							? { target: 'closed' }
							: matchesState({ copying: 'cancelling' }, value)
								? { target: 'idle' }
								: { target: 'issued', context: { ui: { message: messages.failed } } }
				}
			},
			uncertain: {
				entry: ({ context }, enq) => {
					enq(() => context.resources.link?.secret.release())
					return {
						context: {
							resources: { link: undefined, selected: undefined, request: undefined },
							ui: { message: context.ui.message ?? messages.unknown }
						}
					}
				},
				on: {
					CHECK_STATUS: ({ context }) => ({
						target: 'admitting',
						context: {
							resources: {
								...context.resources,
								selected: { kind: 'status', original: required(context.data.last).intent }
							}
						}
					})
				}
			},
			succeeded: {
				entry: ({ context }, enq) => {
					enq(() => context.resources.link?.secret.release())
					return {
						context: { resources: { link: undefined, selected: undefined, request: undefined } }
					}
				}
			},
			unavailable: {
				entry: ({ context }, enq) => {
					enq(() => context.resources.link?.secret.release())
					return {
						context: { resources: { link: undefined, selected: undefined, request: undefined } }
					}
				}
			},
			closed: { type: 'final', entry: clear }
		}
	})
}
export function selectSharingView<Role, Message>(
	snapshot: SnapshotFrom<ReturnType<typeof createSharingMachine<Role, Message>>>,
	messages: SharingMessages<Message>
): SharingView<Role, Message> {
	const c = snapshot.context
	const interrupted =
		snapshot.matches({ operating: 'cancelling' }) ||
		snapshot.matches({ operating: 'closing' }) ||
		snapshot.matches({ copying: 'cancelling' }) ||
		snapshot.matches({ copying: 'closing' })
	const open =
		snapshot.status === 'active' &&
		!snapshot.matches('idle') &&
		!interrupted &&
		sameScope(c.data.attachment, c.scope)
	const busy =
		snapshot.matches('generating') || snapshot.matches('operating') || snapshot.matches('copying')
	const available = open && Boolean(c.scope?.authenticated) && c.online && !busy
	return {
		open,
		scopeGeneration: c.scope?.generation ?? null,
		online: c.online,
		canReview:
			snapshot.status === 'active' &&
			snapshot.matches('idle') &&
			Boolean(c.scope?.authenticated) &&
			c.online,
		canOpen: snapshot.status === 'active' && snapshot.matches('idle'),
		busy,
		target: open ? c.data.target : null,
		review: open ? c.data.review : null,
		issued: open ? c.data.issued : null,
		accepted: open ? c.data.accepted : null,
		canIssue: available && snapshot.matches('managing'),
		canAccept: available && snapshot.matches('reviewed'),
		canCopy: open && Boolean(c.scope) && snapshot.matches('issued'),
		canCheckStatus: available && snapshot.matches('uncertain'),
		message:
			open && busy
				? messages.loading
				: open && !busy && !c.scope?.authenticated
					? messages.sessionUnavailable
					: open && !busy && !c.online
						? messages.offline
						: c.ui.message
	}
}
