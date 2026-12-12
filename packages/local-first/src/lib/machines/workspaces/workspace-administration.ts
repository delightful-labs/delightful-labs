import { createAsyncLogic, matchesState, setup, types } from 'xstate'
import { createDomainTransaction } from './domain-transaction.js'
import { createAdministrationDomain, type AdministrationDraft } from './administration-domain.js'
import type {
	InvitationAuthorityAdmission,
	WorkspaceAdministrationCapability,
	WorkspaceAdministrationIdentity,
	WorkspaceAdministrationResult
} from '../../contracts/workspace-invitation-authority.js'
import type { WorkspaceCreationResult } from '../../contracts/workspace-creation.js'

function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing administration resource')
	return value
}

/** Shared verified admission plus the existing native transaction lifetime.
 * The host validates domain payloads and owns this root through completion. */
export function createWorkspaceAdministrationMachine<
	Credentials,
	Request extends WorkspaceAdministrationIdentity,
	Transaction,
	Records,
	Receipt,
	Write,
	Plan = Records,
	Preparation = never
>(
	capability: WorkspaceAdministrationCapability<
		Credentials,
		Request,
		Transaction,
		Records,
		Receipt,
		Write,
		Plan,
		Preparation
	>
) {
	type Admission = Extract<
		InvitationAuthorityAdmission<Transaction, Write>,
		{ outcome: 'admitted' }
	>
	type Draft = AdministrationDraft<Request, Transaction, Write, Preparation>
	type Result = WorkspaceAdministrationResult<Receipt>
	type Context = {
		identity: WorkspaceAdministrationIdentity
		resources: {
			credentials: Credentials | undefined
			request: Request | undefined
			admission: Admission | undefined
			preparation: Preparation | undefined
		}
		result: Result | undefined
	}
	const domain = createAdministrationDomain(capability)
	const transaction = createDomainTransaction<Draft, Transaction, { write: Write }, Receipt>(
		(spawn, input) => spawn(domain, { input }),
		{
			open: ({ draft }) => draft.admission.transactions.open(),
			retainDetached: (custody, { draft }) => draft.admission.transactions.retainDetached(custody),
			commit: capability.commit,
			rollback: capability.rollback,
			authority: {
				confirm: ({ write }) => capability.confirm(write),
				isRejected: capability.isRejected
			},
			cleanupAfterIssue: 'retain'
		}
	)

	function completion(output: WorkspaceCreationResult<Draft, Receipt>): Result {
		const identity = {
			operationId: output.attempt.operationId,
			workspaceId: output.attempt.workspaceId
		}
		const settlement =
			output.settlement.kind === 'authorityAccepted'
				? 'confirmed'
				: output.settlement.kind === 'notStarted' && output.rollback?.kind !== 'unconfirmed'
					? 'notStarted'
					: output.settlement.kind === 'rejected'
						? 'rejected'
						: 'unknown'
		if (output.outcome === 'succeeded' && output.settlement.kind === 'authorityAccepted')
			return {
				...identity,
				outcome: 'completed',
				settlement: 'confirmed',
				receipt: output.settlement.workspace
			}
		if (output.outcome === 'cancelled' || output.outcome === 'closed')
			return { ...identity, outcome: output.outcome, settlement }
		if (output.outcome === 'blocked' && settlement === 'notStarted')
			return { ...identity, outcome: 'denied', settlement: 'notStarted' }
		return { ...identity, outcome: 'failed', settlement }
	}
	const admit = createAsyncLogic<InvitationAuthorityAdmission<Transaction, Write>, Credentials>({
		run: async ({ input }) => capability.admit(input)
	})
	const prepare = createAsyncLogic<Preparation, { request: Request; accountId: string }>({
		run: async ({ input }) =>
			required(capability.preparation).generate(input.request, input.accountId)
	})
	return setup({
		schemas: {
			input: types<{ credentials: Credentials; request: Request }>(),
			context: types<Context>(),
			output: types<Result>(),
			events: { CANCEL: types(), SHUTDOWN: types() }
		},
		actors: { admit, prepare, transaction }
	}).createMachine({
		id: 'workspace-administration',
		context: ({ input }) => ({
			identity: { operationId: input.request.operationId, workspaceId: input.request.workspaceId },
			resources: {
				credentials: input.credentials,
				request: input.request,
				admission: undefined,
				preparation: undefined
			},
			result: undefined
		}),
		initial: 'validating',
		output: ({ context }) => required(context.result),
		states: {
			validating: {
				type: 'choice',
				choice: ({ context }) =>
					context.identity.operationId.trim() && context.identity.workspaceId.trim()
						? { target: 'admitting' }
						: {
								target: 'done',
								context: {
									result: {
										...context.identity,
										outcome: 'invalidRequest',
										settlement: 'notStarted'
									}
								}
							}
			},
			admitting: {
				initial: 'waiting',
				invoke: {
					src: 'admit',
					input: ({ context }) => required(context.resources.credentials),
					onDone: ({ context, event, value }) => {
						if (matchesState({ admitting: 'closing' }, value))
							return {
								target: 'done',
								context: {
									result: { ...context.identity, outcome: 'closed', settlement: 'notStarted' }
								}
							}
						if (matchesState({ admitting: 'cancelling' }, value))
							return {
								target: 'done',
								context: {
									result: { ...context.identity, outcome: 'cancelled', settlement: 'notStarted' }
								}
							}
						if (event.output.outcome !== 'admitted')
							return {
								target: 'done',
								context: {
									result: {
										...context.identity,
										outcome: event.output.outcome,
										settlement: 'notStarted'
									}
								}
							}
						return {
							target: 'choosingPreparation',
							context: {
								resources: { ...context.resources, admission: event.output, credentials: undefined }
							}
						}
					},
					onError: ({ context, value }) => ({
						target: 'done',
						context: {
							result: {
								...context.identity,
								outcome: matchesState({ admitting: 'closing' }, value)
									? 'closed'
									: matchesState({ admitting: 'cancelling' }, value)
										? 'cancelled'
										: 'unavailable',
								settlement: 'notStarted'
							}
						}
					})
				},
				on: { CANCEL: { target: '.cancelling' }, SHUTDOWN: { target: '.closing' } },
				states: {
					waiting: {},
					cancelling: { on: { CANCEL: {} } },
					closing: { on: { CANCEL: {}, SHUTDOWN: {} } }
				}
			},
			choosingPreparation: {
				type: 'choice',
				choice: ({ context }) =>
					capability.preparation?.required(required(context.resources.request))
						? { target: 'preparing' }
						: { target: 'transacting' }
			},
			preparing: {
				initial: 'waiting',
				invoke: {
					src: 'prepare',
					input: ({ context }) => ({
						request: required(context.resources.request),
						accountId: required(context.resources.admission).accountId
					}),
					onDone: ({ context, event, value }) => {
						if (matchesState({ preparing: 'closing' }, value))
							return {
								target: 'done',
								context: {
									result: { ...context.identity, outcome: 'closed', settlement: 'notStarted' }
								}
							}
						if (matchesState({ preparing: 'cancelling' }, value))
							return {
								target: 'done',
								context: {
									result: { ...context.identity, outcome: 'cancelled', settlement: 'notStarted' }
								}
							}
						return {
							target: 'transacting',
							context: { resources: { ...context.resources, preparation: event.output } }
						}
					},
					onError: ({ context, value }) => ({
						target: 'done',
						context: {
							result: {
								...context.identity,
								outcome: matchesState({ preparing: 'closing' }, value)
									? 'closed'
									: matchesState({ preparing: 'cancelling' }, value)
										? 'cancelled'
										: 'unavailable',
								settlement: 'notStarted'
							}
						}
					})
				},
				on: { CANCEL: { target: '.cancelling' }, SHUTDOWN: { target: '.closing' } },
				states: {
					waiting: {},
					cancelling: { on: { CANCEL: {} } },
					closing: { on: { CANCEL: {}, SHUTDOWN: {} } }
				}
			},
			transacting: {
				invoke: {
					id: 'transaction',
					src: 'transaction',
					input: ({ context }) => ({
						attempt: {
							...context.identity,
							// Compatibility identity of the existing general transaction owner.
							membershipId: context.identity.operationId,
							draft: {
								request: required(context.resources.request),
								admission: required(context.resources.admission),
								preparation: context.resources.preparation
							}
						}
					}),
					onDone: ({ event }) => ({
						target: 'done',
						context: { result: completion(event.output) }
					}),
					onError: ({ context }) => ({
						target: 'done',
						context: { result: { ...context.identity, outcome: 'failed', settlement: 'unknown' } }
					})
				},
				on: {
					CANCEL: (_, enq) => {
						enq.sendTo('transaction', { type: 'CANCEL' })
					},
					SHUTDOWN: (_, enq) => {
						enq.sendTo('transaction', { type: 'SHUTDOWN' })
					}
				}
			},
			done: {
				type: 'final',
				entry: () => ({
					context: {
						resources: {
							credentials: undefined,
							request: undefined,
							admission: undefined,
							preparation: undefined
						}
					}
				})
			}
		}
	})
}
