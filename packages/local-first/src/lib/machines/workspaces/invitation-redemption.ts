import { setup, types } from 'xstate'
import type {
	InvitationCapability,
	InvitationDecision,
	InvitationEvent,
	InvitationIdentity,
	InvitationRequest,
	InvitationResult
} from '../../contracts/workspace-invitation.js'
import { createAuthorityClientOperation } from './authority-client-operation.js'

/** Invitation binding of the common finite owner, also usable by a private host composition. */
export function invitationClientOperation<Scope>() {
	return createAuthorityClientOperation<
		InvitationIdentity<Scope>,
		InvitationRequest<Scope>,
		InvitationDecision,
		InvitationCapability<Scope>
	>({
		capture: (request) => ({ ...request }),
		identity: (request) => ({
			operationId: request.operationId,
			invitationId: request.invitationId,
			scope: request.scope
		}),
		valid: (request) =>
			Boolean(request.operationId.trim() && request.invitationId.trim() && request.code.trim()),
		execute: (capability, request) => capability.redeem(request)
	})
}

/** Preserve the invitation protocol while delegating the complete lifetime to its shared owner. */
export function createInvitationRedemptionMachine<Scope>() {
	const operation = invitationClientOperation<Scope>()
	type Input = { request: InvitationRequest<Scope>; capability: InvitationCapability<Scope> }
	type Context = { input: Input | undefined; result: InvitationResult<Scope> | undefined }
	return setup({
		schemas: {
			input: types<Input>(),
			context: types<Context>(),
			output: types<InvitationResult<Scope>>(),
			events: { CANCEL: types(), INVALIDATE: types(), SHUTDOWN: types() },
			children: { operation: types<import('xstate').ActorRefFrom<typeof operation>>() }
		},
		actors: { operation }
	}).createMachine({
		id: 'invitation-redemption',
		initial: 'active',
		context: ({ input }) => ({
			input: { request: { ...input.request }, capability: input.capability },
			result: undefined
		}),
		output: ({ context }) => {
			if (!context.result) throw new Error('Missing invitation result')
			return context.result
		},
		states: {
			active: {
				on: {
					CANCEL: ({ event }, enq) => enq.sendTo('operation', event satisfies InvitationEvent),
					INVALIDATE: ({ event }, enq) => enq.sendTo('operation', event satisfies InvitationEvent),
					SHUTDOWN: ({ event }, enq) => enq.sendTo('operation', event satisfies InvitationEvent)
				},
				invoke: {
					id: 'operation',
					src: 'operation',
					input: ({ context }) => {
						if (!context.input) throw new Error('Missing invitation input')
						return context.input
					},
					onDone: ({ event }) => ({
						target: 'done',
						context: {
							input: undefined,
							result: { ...event.output.identity, ...event.output.result }
						}
					}),
					onError: ({ context }) => {
						if (!context.input) throw new Error('Missing invitation input')
						const { operationId, invitationId, scope } = context.input.request
						return {
							target: 'done',
							context: {
								input: undefined,
								result: {
									operationId,
									invitationId,
									scope,
									outcome: 'failed',
									settlement: { kind: 'unknown' }
								}
							}
						}
					}
				}
			},
			done: { type: 'final' }
		}
	})
}
