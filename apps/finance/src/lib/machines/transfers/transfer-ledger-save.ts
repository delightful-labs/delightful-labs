import type { TransferEditRecovery } from './transfer-edit-plan.js'
import type { InternalTransferEditResult } from './internal-transfer-edit.js'
import { setup, types } from 'xstate'
import type { ActorRefFrom } from 'xstate'
import type { TransactionSaveDb } from '../transactions/transaction-save.js'
import {
	createIndependentTransactionPersistenceMachine,
	type IndependentTransactionInput,
	type IndependentTransactionResult
} from '../transactions/independent-transaction-persistence.js'
import {
	createTransferMutationRequestMachine,
	type TransferMutationGateway
} from './internal-transfer-mutation-request.js'

type Input = IndependentTransactionInput & {
	identityId: string
	transferId?: string | undefined
	attachments: readonly File[]
	recovery?: TransferEditRecovery | undefined
}
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing transfer ledger save result')
	return value
}
export type TransferLedgerSaveResult = IndependentTransactionResult & {
	transferRecovery?: TransferEditRecovery
	transferId?: string
}
/** One admission point for independent saves and owner-serialized linked saves. */
export function createTransferLedgerSaveMachine(
	db: TransactionSaveDb,
	gateway?: TransferMutationGateway
) {
	const independent = createIndependentTransactionPersistenceMachine(db)
	const linked = createTransferMutationRequestMachine(
		gateway ?? {
			send: () => {
				throw new Error('Missing transfer mutation owner')
			}
		}
	)
	return setup({
		schemas: {
			input: types<Input>(),
			context: types<{ input: Input; result: TransferLedgerSaveResult | undefined }>(),
			events: { CANCEL: types(), INVALIDATE: types(), SHUTDOWN: types() },
			output: types<TransferLedgerSaveResult>(),
			children: {
				independent: types<ActorRefFrom<typeof independent>>(),
				linked: types<ActorRefFrom<typeof linked>>()
			}
		},
		actors: { independent, linked }
	}).createMachine({
		id: 'transfer-ledger-save',
		context: ({ input }) => ({ input, result: undefined }),
		initial: 'selecting',
		output: ({ context }) => required(context.result),
		on: {
			CANCEL: ({ children }, enq) => {
				for (const child of [children.linked, children.independent])
					if (child?.getSnapshot().status === 'active') enq.sendTo(child, { type: 'CANCEL' })
			},
			INVALIDATE: ({ children }, enq) => {
				for (const child of [children.linked, children.independent])
					if (child?.getSnapshot().status === 'active') enq.sendTo(child, { type: 'INVALIDATE' })
			},
			SHUTDOWN: ({ children }, enq) => {
				for (const child of [children.linked, children.independent])
					if (child?.getSnapshot().status === 'active') enq.sendTo(child, { type: 'SHUTDOWN' })
			}
		},
		states: {
			selecting: {
				type: 'choice',
				choice: ({ context }) =>
					context.input.transferId && gateway ? { target: 'linked' } : { target: 'independent' }
			},
			independent: {
				invoke: {
					id: 'independent',
					src: 'independent',
					input: ({ context }) => {
						const { identityId, transferId, attachments, recovery, ...input } = context.input
						return input
					},
					onDone: ({ event }) => ({ target: 'done', context: { result: event.output } }),
					onError: ({ context }) => ({
						target: 'done',
						context: {
							result: {
								outcome: 'failed',
								transactionId: context.input.transactionId,
								settlement: 'unknown'
							}
						}
					})
				}
			},
			linked: {
				invoke: {
					id: 'linked',
					src: 'linked',
					input: ({ context }) => {
						const { identityId, transferId, attachments, recovery, ...transaction } = context.input
						return {
							workspaceId: transaction.values.organizationId,
							operation: 'edit',
							input: {
								db,
								identityId,
								organizationId: transaction.values.organizationId,
								transferId: required(transferId),
								transaction,
								attachments,
								recovery
							}
						}
					},
					onDone: ({ context, event }) => {
						const result: InternalTransferEditResult =
							event.output.operation === 'edit'
								? event.output.result
								: { outcome: 'unavailable', settlement: 'unresolved' }
						return {
							target: 'done',
							context: {
								result: {
									transactionId: context.input.transactionId,
									outcome:
										result.outcome === 'unavailable' || result.outcome === 'recoveryRequired'
											? 'failed'
											: result.outcome,
									...(result.outcome === 'recoveryRequired'
										? { transferRecovery: result.recovery }
										: {}),
									...(result.outcome === 'succeeded' ? { transferId: result.transferId } : {}),
									settlement:
										result.settlement === 'unresolved'
											? 'unknown'
											: result.outcome === 'recoveryRequired'
												? 'rejected'
												: result.settlement
								}
							}
						}
					},
					onError: ({ context }) => ({
						target: 'done',
						context: {
							result: {
								outcome: 'failed',
								transactionId: context.input.transactionId,
								settlement: 'unknown'
							}
						}
					})
				}
			},
			done: {
				type: 'final',
				entry: ({ context }) => ({ context: { input: { ...context.input, attachments: [] } } })
			}
		}
	})
}
