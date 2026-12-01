import { expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import {
	createTransferOperationAttachment,
	type TransferAttachmentInput
} from './transfer-operation-attachment.js'
import type {
	TransferMutationRequest,
	TransferMutationResult
} from '../transfers/internal-transfer-mutation-owner.js'

const unexpected = () => {
	throw new Error('The attachment must never perform financial I/O')
}
const db = {
	all: unexpected,
	one: unexpected,
	beginTransaction: unexpected,
	transaction: unexpected,
	delete: unexpected
}
const base = {
	db,
	identityId: 'owner',
	organizationId: 'workspace',
	transferId: 'transfer',
	expenseTransactionId: 'expense',
	incomeTransactionId: 'income'
}
const inputs = [
	{ workspaceId: 'workspace', operation: 'link', input: base },
	{ workspaceId: 'workspace', operation: 'unlink', input: base },
	{ workspaceId: 'workspace', operation: 'delete', input: { ...base, choice: { kind: 'both' } } }
] satisfies TransferAttachmentInput[]
const sequences = [
	{ events: [], intent: 'current', cancellations: 0 },
	{ events: ['SCOPE_CHANGED', 'SCOPE_CHANGED'], intent: 'replaced', cancellations: 1 },
	{ events: ['SCOPE_CHANGED', 'SHUTDOWN'], intent: 'closed', cancellations: 1 },
	{ events: ['SHUTDOWN', 'SCOPE_CHANGED'], intent: 'closed', cancellations: 1 }
] satisfies { events: ('SCOPE_CHANGED' | 'SHUTDOWN')[]; intent: string; cancellations: number }[]

it.each(inputs)(
	'retains one $operation request through replacement and shutdown',
	async (input) => {
		for (const sequence of sequences) {
			const requests: TransferMutationRequest[] = []
			const cancel = vi.fn()
			const actor = createActor(
				createTransferOperationAttachment({
					send: (event) => {
						if (event.type === 'TRANSFER_MUTATION_REQUEST') requests.push(event.request)
						else cancel(event.requestId)
					}
				}),
				{ input }
			).start()
			try {
				const request = requests[0]
				if (!request) throw new Error('Missing admitted request')
				for (const type of sequence.events) actor.send({ type })
				expect(actor.getSnapshot().status).toBe('active')
				expect(requests).toHaveLength(1)
				expect(cancel).toHaveBeenCalledTimes(sequence.cancellations)
				const result: TransferMutationResult =
					input.operation === 'link'
						? {
								operation: 'link',
								result: {
									outcome: 'succeeded',
									transferId: 'transfer',
									settlement: 'locallyPersisted'
								}
							}
						: input.operation === 'unlink'
							? {
									operation: 'unlink',
									result: {
										outcome: 'recoveryRequired',
										transferId: 'transfer',
										settlement: 'unresolved'
									}
								}
							: { operation: 'delete', result: { outcome: 'denied', settlement: 'notStarted' } }
				request.recipient.send({ type: 'TRANSFER_MUTATION_RESULT', requestId: 'obsolete', result })
				expect(actor.getSnapshot().status).toBe('active')
				request.recipient.send({
					type: 'TRANSFER_MUTATION_RESULT',
					requestId: request.requestId,
					result
				})
				expect(await toPromise(actor)).toEqual({ intent: sequence.intent, result })
			} finally {
				actor.stop()
			}
		}
	}
)

it.each(inputs)(
	'returns a failed $operation request without waiting for a dead child',
	async (input) => {
		const error = new Error('Gateway failed')
		const actor = createActor(
			createTransferOperationAttachment({
				send: () => {
					throw error
				}
			}),
			{ input }
		).start()
		try {
			expect(await toPromise(actor)).toEqual({
				intent: 'current',
				result: {
					operation: input.operation,
					result: { outcome: 'unavailable', settlement: 'unresolved', error }
				}
			})
		} finally {
			actor.stop()
		}
	}
)
