import { afterEach, expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import {
	createTransferOperationAttachment,
	type TransferAttachmentInput
} from './transfer-operation-attachment.js'
import type {
	TransferMutationRequest,
	TransferMutationResult
} from '../transfers/internal-transfer-mutation-owner.js'
const actors = new Set<{ stop(): void }>()
afterEach(() => {
	for (const actor of actors) actor.stop()
	actors.clear()
})
function input(operation: TransferAttachmentInput['operation']): TransferAttachmentInput {
	const common = {
		organizationId: 'a',
		identityId: 'user',
		expenseTransactionId: 'expense',
		incomeTransactionId: 'income'
	}
	const db = {
		beginTransaction() {
			throw new Error('Attachment must not perform SDK I/O')
		},
		one() {
			throw new Error('Attachment must not read SDK')
		},
		all() {
			throw new Error('Attachment must not read SDK')
		},
		delete() {
			throw new Error('Attachment must not delete SDK rows')
		},
		transaction() {
			throw new Error('Attachment must not write SDK')
		}
	}
	if (operation === 'link') return { workspaceId: 'a', operation, input: { ...common, db } }
	if (operation === 'unlink')
		return { workspaceId: 'a', operation, input: { ...common, db, transferId: 'transfer' } }
	return {
		workspaceId: 'a',
		operation,
		input: { ...common, db, transferId: 'transfer', choice: { kind: 'both' } }
	}
}
function fixture(operation: TransferAttachmentInput['operation'], failCancellation = false) {
	const requests: TransferMutationRequest[] = [],
		cancellations: string[] = [],
		error = new Error('Cancellation gateway failed')
	const actor = createActor(
		createTransferOperationAttachment({
			send(event) {
				if (event.type === 'TRANSFER_MUTATION_REQUEST') requests.push(event.request)
				else {
					cancellations.push(event.requestId)
					if (failCancellation) throw error
				}
			}
		}),
		{ input: input(operation) }
	).start()
	actors.add(actor)
	function request() {
		const request = requests[0]
		if (!request) throw new Error('Missing request')
		return request
	}
	return { actor, requests, cancellations, error, request }
}
for (const operation of [
	'link',
	'unlink',
	'delete'
] satisfies TransferAttachmentInput['operation'][]) {
	for (const intent of ['current', 'replaced', 'closed'] satisfies (
		'current' | 'replaced' | 'closed'
	)[]) {
		it(`preserves ${operation} settlement and ${intent} attachment intent`, async () => {
			const f = fixture(operation),
				request = f.request()
			if (intent !== 'current') f.actor.send({ type: 'SCOPE_CHANGED' })
			if (intent === 'closed') f.actor.send({ type: 'SHUTDOWN' })
			if (intent !== 'current') f.actor.send({ type: 'SCOPE_CHANGED' })
			expect(f.actor.getSnapshot().status).toBe('active')
			expect(f.requests).toHaveLength(1)
			expect(f.cancellations).toEqual(intent === 'current' ? [] : [request.requestId])
			const result: TransferMutationResult =
				operation === 'link'
					? { operation, result: { outcome: 'unavailable', settlement: 'unresolved' } }
					: operation === 'unlink'
						? {
								operation,
								result: {
									outcome: 'recoveryRequired',
									transferId: 'transfer',
									settlement: 'locallyPersisted'
								}
							}
						: {
								operation,
								result: {
									outcome: 'recoveryRequired',
									transferId: 'transfer',
									choice: { kind: 'both' },
									settlement: 'locallyPersisted',
									phase: 'deletingRecords'
								}
							}
			request.recipient.send({ type: 'TRANSFER_MUTATION_RESULT', requestId: 'obsolete', result })
			expect(f.actor.getSnapshot().status).toBe('active')
			request.recipient.send({
				type: 'TRANSFER_MUTATION_RESULT',
				requestId: request.requestId,
				result
			})
			expect(await toPromise(f.actor)).toEqual({ intent, result })
		})
	}
	it(`finishes a failed ${operation} request while replacing without stranding its parent`, async () => {
		const f = fixture(operation, true)
		f.actor.send({ type: 'SCOPE_CHANGED' })
		expect(await toPromise(f.actor)).toEqual({
			intent: 'replaced',
			result: {
				operation,
				result: { outcome: 'unavailable', settlement: 'unresolved', error: f.error }
			}
		})
	})
}
it('keeps old A responses isolated from a new A activation', async () => {
	const a = fixture('link'),
		b = fixture('link')
	expect(a.request().requestId).not.toBe(b.request().requestId)
	a.actor.send({ type: 'SCOPE_CHANGED' })
	const result: TransferMutationResult = {
		operation: 'link',
		result: { outcome: 'succeeded', settlement: 'locallyPersisted', transferId: 'old' }
	}
	b.request().recipient.send({
		type: 'TRANSFER_MUTATION_RESULT',
		requestId: a.request().requestId,
		result
	})
	expect(b.actor.getSnapshot().status).toBe('active')
	a.request().recipient.send({
		type: 'TRANSFER_MUTATION_RESULT',
		requestId: a.request().requestId,
		result
	})
	expect(await toPromise(a.actor)).toEqual({ intent: 'replaced', result })
	expect(b.actor.getSnapshot().status).toBe('active')
})
