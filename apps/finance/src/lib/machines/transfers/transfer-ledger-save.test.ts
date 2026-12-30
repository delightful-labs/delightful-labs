import { describe, expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createTransferLedgerSaveMachine } from './transfer-ledger-save.js'
import { createInternalTransferEditMachine } from './internal-transfer-edit.js'
import type { TransferMutationGateway } from './internal-transfer-mutation-request.js'
import type { TransactionSaveDb } from '../transactions/transaction-save.js'

const organizationId = '22222222-2222-4222-8222-222222222222'
const identityId = '33333333-3333-4333-8333-333333333333'
const transactionId = '44444444-4444-4444-8444-444444444444'
const transferId = '55555555-5555-4555-8555-555555555555'
const values = {
	organizationId,
	accountId: '66666666-6666-4666-8666-666666666666',
	categoryId: '77777777-7777-4777-8777-777777777777',
	kind: 'expense',
	source: { source: 'manual' },
	money: { amountMinor: 123, currency: 'USD' },
	bookedOn: '2026-12-26',
	paymentMethod: null,
	checkId: null
} satisfies import('../../domain/transaction.js').IndependentTransaction
function database(): TransactionSaveDb {
	return {
		beginTransaction: vi.fn(() => {
			throw new Error('Unexpected independent write')
		}),
		all: vi.fn()
	}
}

describe('linked ledger delegation', () => {
	it('sends the full edit and image intent through the scoped transfer owner', async () => {
		const db = database()
		const attachments = [new File(['image'], 'image.png', { type: 'image/png' })]
		const gateway: TransferMutationGateway = {
			send: vi.fn((event) => {
				if (event.type !== 'TRANSFER_MUTATION_REQUEST') throw new Error('Unexpected cancellation')
				expect(event.request).toMatchObject({
					operation: 'edit',
					workspaceId: organizationId,
					input: {
						db,
						identityId,
						organizationId,
						transferId,
						transaction: { transactionId, values },
						attachments
					}
				})
				event.request.recipient.send({
					type: 'TRANSFER_MUTATION_RESULT',
					requestId: event.request.requestId,
					result: {
						operation: 'edit',
						result: { outcome: 'succeeded', settlement: 'locallyPersisted', transferId }
					}
				})
			})
		}
		const result = await toPromise(
			createActor(createTransferLedgerSaveMachine(db, gateway), {
				input: {
					identityId,
					transactionId,
					transferId,
					attachments,
					values,
					mode: 'edit'
				}
			}).start()
		)
		expect(result).toEqual({
			outcome: 'succeeded',
			transactionId,
			settlement: 'locallyPersisted',
			transferId
		})
		expect(db.beginTransaction).not.toHaveBeenCalled()
	})
	it('retains cancellation until the owner settles the issued write', async () => {
		const db = database()
		let pending: import('./internal-transfer-mutation-owner.js').TransferMutationRequest | undefined
		const send = vi.fn((event: Parameters<TransferMutationGateway['send']>[0]) => {
			if (event.type === 'TRANSFER_MUTATION_REQUEST') pending = event.request
		})
		const actor = createActor(createTransferLedgerSaveMachine(db, { send }), {
			input: {
				identityId,
				transactionId,
				transferId,
				attachments: [],
				values,
				mode: 'edit'
			}
		}).start()
		expect(pending?.operation).toBe('edit')
		actor.send({ type: 'SHUTDOWN' })
		expect(send).toHaveBeenLastCalledWith({
			type: 'CANCEL_TRANSFER_MUTATION',
			requestId: pending?.requestId
		})
		expect(actor.getSnapshot().status).toBe('active')
		if (!pending) throw new Error('Missing issued request')
		pending.recipient.send({
			type: 'TRANSFER_MUTATION_RESULT',
			requestId: pending.requestId,
			result: { operation: 'edit', result: { outcome: 'closed', settlement: 'unresolved' } }
		})
		expect(await toPromise(actor)).toEqual({
			outcome: 'closed',
			transactionId,
			settlement: 'unknown'
		})
	})
	it('rejects unreadable images before acquiring a native transaction', async () => {
		const db = database()
		const file = new File(['image'], 'image.png', { type: 'image/png' })
		vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new Error('Unreadable'))
		const result = await toPromise(
			createActor(createInternalTransferEditMachine(), {
				input: {
					db,
					identityId,
					organizationId,
					transferId,
					attachments: [file],
					transaction: { transactionId, values }
				}
			}).start()
		)
		expect(result).toEqual({ outcome: 'unavailable', settlement: 'notStarted' })
		expect(db.beginTransaction).not.toHaveBeenCalled()
	})
})
