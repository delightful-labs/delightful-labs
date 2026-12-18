import { types, createActor, setup, toPromise } from 'xstate'
import { expect, it, vi } from 'vitest'

import { createDomainTransaction, type TransactionDomainInput } from './domain-transaction.js'
import type { SyncReceipt } from '../../contracts/storage.js'

// DLF tests the lifecycle matrix; this checks Clipper's public wrapper wiring.
it('passes Clipper domain input and local receipts through the shared transaction', async () => {
	const resource = {},
		write = {}
	const receipt: SyncReceipt = { global: vi.fn(async () => {}) }
	const attempt = {
		operationId: 'operation',
		workspaceId: 'workspace',
		membershipId: 'membership',
		draft: { id: 'operation' }
	}
	type Input = TransactionDomainInput<typeof attempt.draft, object>
	const domain = setup({
		schemas: {
			context: types<Input>(),
			input: types<Input>(),
			events: { STAGE: types() },
			output: types<SyncReceipt>()
		}
	}).createMachine({
		context: ({ input }) => input,
		initial: 'prepared',
		output: () => receipt,
		states: {
			prepared: {
				entry: ({ context }, enq) => {
					enq.sendTo(context.owner, { type: 'PREPARED', assessment: { outcome: 'eligible' } })
				},
				on: { STAGE: { target: 'done' } }
			},
			done: { type: 'final' }
		}
	})
	const open = vi.fn(async () => resource)
	const commit = vi.fn(async (_current: object) => write)
	const persistLocal = vi.fn(async (_current: object) => {})
	const rollback = vi.fn(async () => true)
	const logic = createDomainTransaction<typeof attempt.draft, object, object>(
		(spawn, input) => {
			expect(input.resource).toBe(resource)
			expect(input.attempt).toBe(attempt)
			return spawn(domain, { input })
		},
		{ open, commit, persistLocal, rollback, retainDetached: vi.fn() }
	)
	const result = await toPromise(createActor(logic, { input: { attempt } }).start())
	expect(result.attempt).toBe(attempt)
	expect(result.settlement).toEqual({ kind: 'locallyPersisted', workspace: receipt })
	expect(open).toHaveBeenCalledOnce()
	expect(commit).toHaveBeenCalledExactlyOnceWith(resource)
	expect(persistLocal).toHaveBeenCalledExactlyOnceWith(write)
	expect(rollback).not.toHaveBeenCalled()
	expect(receipt.global).not.toHaveBeenCalled()
})
