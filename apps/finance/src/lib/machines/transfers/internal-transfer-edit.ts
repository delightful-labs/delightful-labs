import { setup, types, createAsyncLogic, matchesState } from 'xstate'
import type { DomainTransactionResult } from 'delightful-local-first/transactions/contracts'
import type { TransferEditStepInput } from './transfer-edit-plan.js'
import type { ActorRefFrom } from 'xstate'
import type { Db } from 'jazz-tools'
import { z } from 'zod'
import { independentTransactionSchema } from '../../validation/transactions.js'
import { transactionAttachmentSelectionSchema } from '../../domain/transaction-attachments.js'
import type { IndependentTransactionInput } from '../transactions/independent-transaction-persistence.js'
import {
	createTransferEditPhase,
	type TransferEditPhase,
	type TransferEditPlan,
	type TransferEditImage,
	type TransferEditRecovery
} from './transfer-edit-plan.js'
export type { TransferEditRecovery } from './transfer-edit-plan.js'
export type InternalTransferEditInput = {
	db: Pick<Db, 'beginTransaction'>
	identityId: string
	organizationId: string
	transferId: string
	transaction: IndependentTransactionInput
	attachments: readonly File[]
	recovery?: TransferEditRecovery | undefined
}
export type InternalTransferEditResult =
	| { outcome: 'succeeded'; settlement: 'locallyPersisted'; transferId: string }
	| {
			outcome: 'recoveryRequired'
			settlement: 'locallyPersisted' | 'unresolved'
			recovery: TransferEditRecovery
	  }
	| {
			outcome: 'cancelled' | 'closed' | 'scopeChanged' | 'unavailable'
			settlement: 'notStarted' | 'unresolved'
	  }
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing transfer edit resource')
	return value
}
const validate = createAsyncLogic({
	run: ({ input }: { input: InternalTransferEditInput }) => {
		z.uuid().parse(input.identityId)
		z.uuid().parse(input.organizationId)
		z.uuid().parse(input.transferId)
		z.uuid().parse(input.transaction.transactionId)
		const values = independentTransactionSchema.parse(input.transaction.values)
		transactionAttachmentSelectionSchema.parse(input.attachments)
		if (
			values.organizationId !== input.organizationId ||
			(input.recovery &&
				(input.recovery.plan.original.id !== input.transferId ||
					input.recovery.plan.selectedId !== input.transaction.transactionId ||
					input.recovery.plan.valuesKey !== JSON.stringify(values)))
		)
			throw new Error('Incompatible transfer edit scope')
		return Promise.resolve({ ...input, transaction: { ...input.transaction, values } })
	}
})
const prepare = createAsyncLogic({
	run: ({ input }: { input: readonly File[] }): Promise<TransferEditImage[]> =>
		Promise.all(
			input.map(async (file) => ({
				fileName: file.name,
				mimeType: file.type,
				sizeBytes: file.size,
				bytes: new Uint8Array(await file.arrayBuffer())
			}))
		)
})
const allocate = createAsyncLogic({ run: () => Promise.resolve(crypto.randomUUID()) })
type Context = {
	request: InternalTransferEditInput | undefined
	images: readonly TransferEditImage[]
	replacementId: string | undefined
	plan: TransferEditPlan | undefined
	result: InternalTransferEditResult | undefined
}
type StepTransition = {
	target: '#internal-transfer-edit.done' | 'removing' | 'editing' | 'linking'
	context: Partial<Context>
}
function phaseFailure(
	phase: TransferEditPhase,
	context: Context,
	uncertain: boolean,
	outcome: 'closed' | 'cancelled' | 'unavailable'
): StepTransition {
	if (context.plan && phase !== 'start')
		return {
			target: '#internal-transfer-edit.done',
			context: {
				result: {
					outcome: 'recoveryRequired',
					settlement: uncertain ? 'unresolved' : 'locallyPersisted',
					recovery: {
						phase,
						phaseSettlement: uncertain ? 'unknown' : 'notStarted',
						plan: context.plan
					}
				}
			}
		}
	return {
		target: '#internal-transfer-edit.done',
		context: { result: { outcome, settlement: uncertain ? 'unresolved' : 'notStarted' } }
	}
}
function phaseCompletion(
	phase: TransferEditPhase,
	context: Context,
	result: DomainTransactionResult<TransferEditStepInput, TransferEditPlan>
): StepTransition {
	if (
		result.settlement.kind === 'locallyPersisted' ||
		result.settlement.kind === 'authorityAccepted'
	) {
		const plan = result.settlement.workspace
		if (phase === 'link' || (phase === 'start' && !plan.rebuild))
			return {
				target: '#internal-transfer-edit.done',
				context: {
					result: {
						outcome: 'succeeded',
						settlement: 'locallyPersisted',
						transferId: plan.replacementId
					}
				}
			}
		return {
			target: phase === 'start' ? 'removing' : phase === 'remove' ? 'editing' : 'linking',
			context: { plan }
		}
	}
	return phaseFailure(
		phase,
		context,
		result.settlement.kind === 'unresolved' || result.rollback?.kind === 'unconfirmed',
		result.outcome === 'closed' || result.outcome === 'cancelled' ? result.outcome : 'unavailable'
	)
}
/** One scoped operation owns all ordered writes and retains a precise recovery checkpoint after partial completion. */
export function createInternalTransferEditMachine() {
	const model = setup({
		schemas: {
			input: types<InternalTransferEditInput>(),
			context: types<Context>(),
			output: types<InternalTransferEditResult>(),
			events: { SHUTDOWN: types() },
			children: {
				validate: types<ActorRefFrom<typeof validate>>(),
				prepare: types<ActorRefFrom<typeof prepare>>(),
				allocate: types<ActorRefFrom<typeof allocate>>(),
				step: types<ActorRefFrom<ReturnType<typeof createTransferEditPhase>>>()
			}
		},
		actors: { validate, prepare, allocate }
	})

	return model.createMachine({
		id: 'internal-transfer-edit',
		initial: 'running',
		context: ({ input }) => ({
			request: input,
			images: [],
			replacementId: undefined,
			plan: undefined,
			result: undefined
		}),
		output: ({ context }) => required(context.result),
		states: {
			running: {
				type: 'parallel',
				states: {
					control: {
						initial: 'active',
						on: { SHUTDOWN: { target: '.closing' } },
						states: { active: {}, closing: { on: { SHUTDOWN: {} } } }
					},
					work: {
						initial: 'validating',
						states: {
							validating: {
								invoke: {
									src: 'validate',
									input: ({ context }) => required(context.request),
									onDone: ({ event, value }) =>
										matchesState({ running: { control: 'closing' } }, value)
											? {
													target: '#internal-transfer-edit.done',
													context: { result: { outcome: 'closed', settlement: 'notStarted' } }
												}
											: { target: 'selectingPreparation', context: { request: event.output } },
									onError: {
										target: '#internal-transfer-edit.done',
										context: { result: { outcome: 'unavailable', settlement: 'notStarted' } }
									}
								}
							},
							selectingPreparation: {
								type: 'choice',
								choice: ({ context }) => {
									const recovery = context.request?.recovery
									if (recovery?.phaseSettlement === 'unknown')
										return {
											target: '#internal-transfer-edit.done',
											context: {
												result: { outcome: 'recoveryRequired', settlement: 'unresolved', recovery }
											}
										}
									return recovery
										? {
												target:
													recovery.phase === 'remove'
														? 'removing'
														: recovery.phase === 'edit'
															? 'editing'
															: 'linking',
												context: {
													plan: recovery.plan,
													images: recovery.plan.images,
													replacementId: recovery.plan.replacementId
												}
											}
										: { target: 'preparing' }
								}
							},
							preparing: {
								invoke: {
									src: 'prepare',
									input: ({ context }) => required(context.request).attachments,
									onDone: ({ event, value }) =>
										matchesState({ running: { control: 'closing' } }, value)
											? {
													target: '#internal-transfer-edit.done',
													context: { result: { outcome: 'closed', settlement: 'notStarted' } }
												}
											: { target: 'allocating', context: { images: event.output } },
									onError: {
										target: '#internal-transfer-edit.done',
										context: { result: { outcome: 'unavailable', settlement: 'notStarted' } }
									}
								}
							},
							allocating: {
								invoke: {
									src: 'allocate',
									onDone: ({ event, value }) =>
										matchesState({ running: { control: 'closing' } }, value)
											? {
													target: '#internal-transfer-edit.done',
													context: { result: { outcome: 'closed', settlement: 'notStarted' } }
												}
											: { target: 'starting', context: { replacementId: event.output } },
									onError: {
										target: '#internal-transfer-edit.done',
										context: { result: { outcome: 'unavailable', settlement: 'notStarted' } }
									}
								}
							},
							starting: {
								entry: ({ context }, enq) => {
									const request = required(context.request)
									enq.spawn(createTransferEditPhase(request.db, 'start'), {
										id: 'step',
										input: {
											attempt: {
												operationId: `${request.transferId}:start`,
												draft: {
													request,
													images: context.images,
													replacementId: required(context.replacementId),
													plan: context.plan
												}
											}
										}
									})
								},
								exit: ({ children }, enq) => {
									if (children.step) enq.stop(children.step)
								},
								on: {
									SHUTDOWN: ({ context }, enq) => {
										if (!context.plan) enq.sendTo('step', { type: 'SHUTDOWN' })
									},
									'xstate.done.actor': ({ context, event }) =>
										event.actorId === 'step'
											? phaseCompletion('start', context, event.output)
											: undefined,
									'xstate.error.actor': ({ context, event }) =>
										event.actorId === 'step'
											? phaseFailure('start', context, true, 'unavailable')
											: undefined
								}
							},
							removing: {
								entry: ({ context }, enq) => {
									const request = required(context.request)
									enq.spawn(createTransferEditPhase(request.db, 'remove'), {
										id: 'step',
										input: {
											attempt: {
												operationId: `${request.transferId}:remove`,
												draft: {
													request,
													images: context.images,
													replacementId: required(context.replacementId),
													plan: context.plan
												}
											}
										}
									})
								},
								exit: ({ children }, enq) => {
									if (children.step) enq.stop(children.step)
								},
								on: {
									SHUTDOWN: ({ context }, enq) => {
										if (!context.plan) enq.sendTo('step', { type: 'SHUTDOWN' })
									},
									'xstate.done.actor': ({ context, event }) =>
										event.actorId === 'step'
											? phaseCompletion('remove', context, event.output)
											: undefined,
									'xstate.error.actor': ({ context, event }) =>
										event.actorId === 'step'
											? phaseFailure('remove', context, true, 'unavailable')
											: undefined
								}
							},
							editing: {
								entry: ({ context }, enq) => {
									const request = required(context.request)
									enq.spawn(createTransferEditPhase(request.db, 'edit'), {
										id: 'step',
										input: {
											attempt: {
												operationId: `${request.transferId}:edit`,
												draft: {
													request,
													images: context.images,
													replacementId: required(context.replacementId),
													plan: context.plan
												}
											}
										}
									})
								},
								exit: ({ children }, enq) => {
									if (children.step) enq.stop(children.step)
								},
								on: {
									SHUTDOWN: ({ context }, enq) => {
										if (!context.plan) enq.sendTo('step', { type: 'SHUTDOWN' })
									},
									'xstate.done.actor': ({ context, event }) =>
										event.actorId === 'step'
											? phaseCompletion('edit', context, event.output)
											: undefined,
									'xstate.error.actor': ({ context, event }) =>
										event.actorId === 'step'
											? phaseFailure('edit', context, true, 'unavailable')
											: undefined
								}
							},
							linking: {
								entry: ({ context }, enq) => {
									const request = required(context.request)
									enq.spawn(createTransferEditPhase(request.db, 'link'), {
										id: 'step',
										input: {
											attempt: {
												operationId: `${request.transferId}:link`,
												draft: {
													request,
													images: context.images,
													replacementId: required(context.replacementId),
													plan: context.plan
												}
											}
										}
									})
								},
								exit: ({ children }, enq) => {
									if (children.step) enq.stop(children.step)
								},
								on: {
									SHUTDOWN: ({ context }, enq) => {
										if (!context.plan) enq.sendTo('step', { type: 'SHUTDOWN' })
									},
									'xstate.done.actor': ({ context, event }) =>
										event.actorId === 'step'
											? phaseCompletion('link', context, event.output)
											: undefined,
									'xstate.error.actor': ({ context, event }) =>
										event.actorId === 'step'
											? phaseFailure('link', context, true, 'unavailable')
											: undefined
								}
							}
						}
					}
				}
			},
			done: {
				type: 'final',
				entry: () => ({ context: { request: undefined, images: [], plan: undefined } })
			}
		}
	})
}
