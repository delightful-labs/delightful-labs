import { m } from '../../paraglide/messages.js'
import { createAsyncLogic, setup, types, matchesState, type SnapshotFrom } from 'xstate'
import { required } from '../../domain/required.js'
import { canDeleteAccount } from '../../domain/organization-permissions.js'
import { transactionDeleteSchema } from '../../validation/transactions.js'
import type {
	TransactionEntryObservation,
	TransactionEntryScope
} from '../../contracts/transaction-entry-contract.js'
import { transactionEntryScope, sameTransactionEntryScope } from './transaction-entry.js'
import type { WorkerSingleDeleteView } from '../../contracts/worker-transfers.js'

export type TransactionDeleteView = WorkerSingleDeleteView
function allowed(facts: TransactionEntryObservation) {
	const row = facts.transaction
	return Boolean(
		facts.sessionReady &&
		facts.binding &&
		facts.identityId &&
		!facts.loading &&
		!facts.failed &&
		row &&
		row.id === facts.transactionId &&
		row.organizationId === facts.organizationId &&
		!row.internalTransferId &&
		transactionDeleteSchema.safeParse({ transactionId: row.id }).success &&
		facts.membership?.userId === facts.identityId &&
		canDeleteAccount(facts.membership, facts.organizationId, row.accountId, facts.grants)
	)
}
/** One selected native delete. Its expected tombstone does not cancel the issued write;
 * scope changes withdraw delivery, while shutdown retains custody until local settlement. */
export function createTransactionDeleteOwner(
	/** Fulfill only after native local durability; this is an issued leaf, never a fire-and-forget write. */
	removeLocally: (transactionId: string) => PromiseLike<unknown>,
	observe: () => TransactionEntryObservation
) {
	type Request = { scope: TransactionEntryScope; transactionId: string; generation: number }
	type Context = {
		facts: TransactionEntryObservation
		generation: number
		request: Request | undefined
		result: { generation: number; feedback: TransactionDeleteView['feedback'] } | undefined
	}
	const remove = createAsyncLogic({
		run: async ({ input }: { input: Request }) => {
			await removeLocally(input.transactionId)
		}
	})
	const logic = setup({
		schemas: {
			input: types<TransactionEntryObservation>(),
			context: types<Context>(),
			meta: types<{ labels?: NonNullable<WorkerSingleDeleteView['labels']> }>(),
			events: {
				OBSERVE: types<{ observation: TransactionEntryObservation }>(),
				DELETE: types(),
				SHUTDOWN: types()
			}
		},
		actors: { remove }
	}).createMachine({
		id: 'transaction-delete',
		meta: {
			labels: {
				delete: m['actions.delete_subject']({ subject: m['nouns.transaction']({ count: 1 }) }),
				cancel: m['actions.cancel']()
			}
		},
		initial: 'idle',
		context: ({ input }) => ({
			facts: input,
			generation: 0,
			request: undefined,
			result: undefined
		}),
		on: {
			OBSERVE: ({ context, event }) => ({
				context: {
					facts: event.observation,
					generation:
						context.generation +
						(sameTransactionEntryScope(
							transactionEntryScope(context.facts),
							transactionEntryScope(event.observation)
						) && context.facts.sessionReady === event.observation.sessionReady
							? 0
							: 1)
				}
			})
		},
		states: {
			idle: {
				on: {
					DELETE: ({ context }) => {
						const row = context.facts.transaction
						if (!row || !allowed(context.facts)) return
						return {
							target: 'assessing',
							context: {
								request: {
									scope: transactionEntryScope(context.facts),
									transactionId: row.id,
									generation: context.generation
								},
								result: undefined
							}
						}
					},
					SHUTDOWN: { target: 'closed' }
				}
			},
			assessing: {
				type: 'choice',
				choice: ({ context }) => {
					const request = required(context.request),
						current = observe()
					if (
						!sameTransactionEntryScope(request.scope, transactionEntryScope(current)) ||
						!allowed(current) ||
						current.transaction?.id !== request.transactionId
					)
						return {
							target: 'idle',
							context: {
								result: {
									generation: request.generation,
									feedback: { text: m['errors.unexpected_title'](), variant: 'error' }
								},
								request: undefined
							}
						}
					return { target: 'operating' }
				}
			},
			operating: {
				initial: 'waiting',
				states: { waiting: {}, closing: {} },
				on: { SHUTDOWN: { target: '.closing' } },
				invoke: {
					src: 'remove',
					input: ({ context }) => required(context.request),
					onDone: ({ context, value }) =>
						matchesState({ operating: 'closing' }, value)
							? { target: 'closed', context: { request: undefined } }
							: {
									target: 'idle',
									context: {
										result: {
											generation: required(context.request).generation,
											feedback: { text: m['status.saved'](), variant: 'success' }
										},
										request: undefined
									}
								},
					onError: ({ context, value }) =>
						matchesState({ operating: 'closing' }, value)
							? { target: 'closed', context: { request: undefined } }
							: {
									target: 'idle',
									context: {
										result: {
											generation: required(context.request).generation,
											feedback: { text: m['forms.unknown'](), variant: 'error' }
										},
										request: undefined
									}
								}
				}
			},
			closed: {
				type: 'final',
				entry: () => ({ context: { request: undefined, result: undefined } })
			}
		}
	})
	function selectReport(snapshot: SnapshotFrom<typeof logic>) {
		const context = snapshot.context
		const view: TransactionDeleteView = {
			labels: required(logic.config.meta?.labels),
			available: snapshot.matches('idle') && allowed(context.facts),
			pending: snapshot.matches('operating'),
			feedback: context.result?.generation === context.generation ? context.result.feedback : null
		}
		return { facts: context.facts, view }
	}
	return { logic, selectReport }
}
