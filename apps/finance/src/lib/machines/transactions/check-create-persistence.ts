import type { NativeTransactionCall } from 'delightful-local-first/transactions/contracts'
import { z } from 'zod'
import { app } from '#lib/queries.js'
import { appCheckSchema } from '#lib/validation/checks.js'
import type { FormInterruption, FormSettlement } from '#lib/contracts/form-contract.js'
import { setup, types, createAsyncLogic } from 'xstate'
import {
	createFinancePersistence,
	type FinanceTransactionDb,
	type FinanceTransaction,
	type FinanceDomainInput
} from '../persistence/domain-transaction.js'
export type CheckCreationDb = FinanceTransactionDb
const requestSchema = z.strictObject({
	id: z.uuid(),
	values: appCheckSchema,
	mode: z.enum(['create', 'edit']).optional()
})
export type CheckCreationInput = z.infer<typeof requestSchema>
export type CheckCreationEvent = { type: 'CANCEL' | 'INVALIDATE' | 'SHUTDOWN' }
export type CheckCreationResult = {
	outcome: 'succeeded' | 'failed' | FormInterruption
	checkId: string
	settlement: FormSettlement
}
type Transaction = FinanceTransaction
const stage = createAsyncLogic({
	run: ({
		input
	}: {
		input: { call: NativeTransactionCall; tx: Transaction; request: CheckCreationInput }
	}) =>
		input.call(() => {
			input.tx.insert(
				app.checks,
				{
					...input.request.values,
					payerName: input.request.values.payerName ?? null,
					bankName: input.request.values.bankName ?? null,
					memoOnCheck: input.request.values.memoOnCheck ?? null
				},
				{ id: input.request.id }
			)
			return Promise.resolve()
		})
})
const update = createAsyncLogic({
	run: ({
		input
	}: {
		input: { call: NativeTransactionCall; tx: Transaction; request: CheckCreationInput }
	}) =>
		input.call(() => {
			input.tx.update(app.checks, input.request.id, {
				...input.request.values,
				payerName: input.request.values.payerName ?? null,
				bankName: input.request.values.bankName ?? null,
				memoOnCheck: input.request.values.memoOnCheck ?? null
			})
			return Promise.resolve()
		})
})

type Input = FinanceDomainInput<CheckCreationInput>
const domain = setup({
	schemas: {
		context: types<Input>(),
		input: types<Input>(),
		events: { STAGE: types(), CANCEL: types(), SHUTDOWN: types() },
		output: types<{ id: string }>(),
		children: {
			stage: types<import('xstate').ActorRefFrom<typeof stage>>(),
			update: types<import('xstate').ActorRefFrom<typeof update>>()
		}
	},
	actors: { stage, update }
}).createMachine({
	context: ({ input }) => input,
	on: { CANCEL: {}, SHUTDOWN: {} },
	initial: 'ready',
	output: ({ context }) => ({ id: context.attempt.draft.id }),
	states: {
		ready: {
			entry: ({ context }, enq) => {
				enq.sendTo(context.owner, { type: 'PREPARED', assessment: { outcome: 'eligible' } })
			},
			on: { STAGE: { target: 'selecting' } }
		},
		selecting: {
			type: 'choice',
			choice: ({ context }) =>
				context.attempt.draft.mode === 'edit' ? { target: 'updating' } : { target: 'staging' }
		},
		staging: {
			invoke: {
				src: 'stage',
				input: ({ context }) => ({
					tx: context.resource,
					call: context.call,
					request: context.attempt.draft
				}),
				onDone: { target: 'done' }
			}
		},
		updating: {
			invoke: {
				src: 'update',
				input: ({ context }) => ({
					tx: context.resource,
					call: context.call,
					request: context.attempt.draft
				}),
				onDone: { target: 'done' }
			}
		},
		done: { type: 'final' }
	}
})
export function createCheckCreationMachine(db: CheckCreationDb) {
	return createFinancePersistence(db, {
		parse: (input: CheckCreationInput) => requestSchema.parse(input),
		identity: (input) => ({ operationId: input.id, workspaceId: input.values.organizationId }),
		spawnDomain: (spawn, input) => spawn(domain, { input }),
		finish: (input, completion): CheckCreationResult => ({
			outcome: completion.outcome,
			checkId: input.id,
			settlement: completion.settlement
		})
	})
}
