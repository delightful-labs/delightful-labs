import type { OwnedOperationSpawner } from '../../contracts/owned-operation.js'
import { setup, types, type ActorRefFrom } from 'xstate'
import { createWorkspaceTransaction } from './transaction.js'
import type {
	WorkspaceTransactionCapability,
	WorkspaceTransactionResult,
	WorkspaceTransactionOutcome
} from '../../contracts/workspace-transaction.js'

export type WorkspaceDeletionRequest<Scope> = Readonly<{
	operationId: string
	workspaceId: string
	scope: Scope
}>
export type WorkspaceDeletionResult<Scope> = Readonly<{
	request: WorkspaceDeletionRequest<Scope>
	intent: 'notStarted' | 'confirmed' | 'unresolved'
	result: WorkspaceTransactionOutcome<string, 'confirmed'>
}>
export type WorkspaceDeletionSpawner<Scope> = OwnedOperationSpawner<
	WorkspaceDeletionRequest<Scope>,
	WorkspaceDeletionResult<Scope>,
	{ type: 'CANCEL' | 'SHUTDOWN' }
>
function transactionAttempt<Scope>(request: WorkspaceDeletionRequest<Scope>) {
	return {
		operationId: request.operationId,
		workspaceId: request.workspaceId,
		membershipId: '',
		draft: request.scope
	}
}
function transactionOutcome<Scope>(result: WorkspaceTransactionResult<Scope, string, 'confirmed'>) {
	const { attempt, ...outcome } = result
	void attempt
	return outcome
}
/** The host confirms intent and drains its domain resources before invocation.
 * Authority confirmation is required; a local commit is not a successful deletion.
 * Each capability is a leaf; the shared transaction owns sequencing and custody. */
export function createWorkspaceDeletionTransaction<Scope, Transaction, Records, Write>(
	capability: Omit<
		WorkspaceTransactionCapability<Scope, Transaction, Records, string, Write, 'confirmed'>,
		'durability' | 'authority' | 'persist'
	> & {
		persist: NonNullable<
			WorkspaceTransactionCapability<
				Scope,
				Transaction,
				Records,
				string,
				Write,
				'confirmed'
			>['persist']
		>
		mark: WorkspaceTransactionCapability<
			Scope,
			Transaction,
			Records,
			string,
			Write,
			'confirmed'
		>['stage']
	}
) {
	const marker = createWorkspaceTransaction<
		Scope,
		Transaction,
		Records,
		string,
		Write,
		'confirmed'
	>({ ...capability, stage: capability.mark, durability: 'confirmed', cleanupAfterIssue: 'retain' })
	const transaction = createWorkspaceTransaction<
		Scope,
		Transaction,
		Records,
		string,
		Write,
		'confirmed'
	>({ ...capability, durability: 'confirmed', cleanupAfterIssue: 'retain' })
	type Request = WorkspaceDeletionRequest<Scope>
	type Result = WorkspaceDeletionResult<Scope>
	return setup({
		schemas: {
			input: types<{ request: Request }>(),
			context: types<{ request: Request; intent: Result['intent']; result: Result | undefined }>(),
			events: { CANCEL: types(), SHUTDOWN: types() },
			children: { transaction: types<ActorRefFrom<typeof transaction>>() },
			output: types<Result>()
		},
		actors: { transaction, marker }
	}).createMachine({
		id: 'workspace-deletion',
		context: ({ input }) => ({ request: input.request, intent: 'notStarted', result: undefined }),
		initial: 'marking',
		output: ({ context }) => {
			if (!context.result) throw new Error('Missing workspace deletion result')
			return context.result
		},
		states: {
			marking: {
				invoke: {
					id: 'transaction',
					src: 'marker',
					input: ({ context }) => ({ attempt: transactionAttempt(context.request) }),
					onDone: ({ context, event }) => {
						const result = transactionOutcome(event.output)
						if (result.outcome === 'succeeded')
							return { target: 'running', context: { intent: 'confirmed' } }
						const intent =
							result.settlement.kind === 'confirmed'
								? 'confirmed'
								: result.settlement.kind === 'unresolved'
									? 'unresolved'
									: 'notStarted'
						return {
							target: 'done',
							context: {
								result: {
									request: context.request,
									intent,
									result: { ...result, settlement: { kind: 'notStarted' } }
								}
							}
						}
					},
					onError: ({ context, event }) => ({
						target: 'done',
						context: {
							result: {
								request: context.request,
								intent: context.intent,
								result: {
									outcome: 'failed',
									error: event.error,
									settlement: { kind: 'unresolved', error: event.error }
								}
							}
						}
					})
				},
				on: {
					CANCEL: (_args, enq) => enq.sendTo('transaction', { type: 'CANCEL' }),
					SHUTDOWN: (_args, enq) => enq.sendTo('transaction', { type: 'SHUTDOWN' })
				}
			},
			running: {
				invoke: {
					id: 'transaction',
					src: 'transaction',
					input: ({ context }) => ({ attempt: transactionAttempt(context.request) }),
					onDone: ({ context, event }) => ({
						target: 'done',
						context: {
							result: {
								request: context.request,
								intent: context.intent,
								result: transactionOutcome(event.output)
							}
						}
					}),
					onError: ({ context, event }) => ({
						target: 'done',
						context: {
							result: {
								request: context.request,
								intent: context.intent,
								result: {
									outcome: 'failed',
									error: event.error,
									settlement: { kind: 'unresolved', error: event.error }
								}
							}
						}
					})
				},
				on: {
					CANCEL: (_args, enq) => enq.sendTo('transaction', { type: 'CANCEL' }),
					SHUTDOWN: (_args, enq) => enq.sendTo('transaction', { type: 'SHUTDOWN' })
				}
			},
			done: { type: 'final' }
		}
	})
}
