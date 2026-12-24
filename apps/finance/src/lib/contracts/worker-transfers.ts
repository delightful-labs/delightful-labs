import { workflowMessage } from 'delightful-local-first/feedback'
import { z } from 'zod'
import {
	transactionLedgerRecordSchema,
	amountMinorValue,
	currencyText
} from '../validation/transactions.js'

export const workerSingleDeleteView = z.strictObject({
	available: z.boolean(),
	pending: z.boolean(),
	feedback: workflowMessage
		.extend({ variant: workflowMessage.shape.variant.extract(['success', 'error']) })
		.nullable()
})
export type WorkerSingleDeleteView = z.output<typeof workerSingleDeleteView>

export const workerTransferRecord = z.strictObject({
	id: z.uuid(),
	organizationId: z.uuid(),
	expenseTransactionId: z.uuid(),
	incomeTransactionId: z.uuid(),
	expenseAccountId: z.uuid().nullable(),
	incomeAccountId: z.uuid().nullable(),
	expenseAmountMinor: amountMinorValue.nullable(),
	incomeAmountMinor: amountMinorValue.nullable(),
	expenseCurrency: currencyText.nullable(),
	incomeCurrency: currencyText.nullable(),
	amountMinor: amountMinorValue.nullable(),
	currency: currencyText.nullable()
})
export type WorkerTransferRecord = z.output<typeof workerTransferRecord>
export const workerTransferPair = z.strictObject({
	id: z.uuid(),
	expense: transactionLedgerRecordSchema,
	income: transactionLedgerRecordSchema
})

/** Ready-to-render status selected by the workflow. */
export const transferStatusMessage = z.string()
export type TransferStatusLabel = z.output<typeof transferStatusMessage>
export const transferDeleteFeedback = workflowMessage.extend({
	variant: workflowMessage.shape.variant.exclude(['info'])
})
export type TransferDeleteFeedback = z.output<typeof transferDeleteFeedback>
export type TransactionEditTransferState =
	'unselected' | 'searching' | 'matches' | 'empty' | 'failed' | 'linked' | 'conflicted'

export type WorkerTransferFacts = {
	rows: readonly WorkerTransferRecord[]
	transactions: readonly z.output<typeof transactionLedgerRecordSchema>[]
	loading: boolean
	failed: boolean
}
export const workerTransferEditCommand = z.discriminatedUnion('type', [
	z.strictObject({
		type: z.enum(['ENABLE_SEARCH', 'DISABLE_SEARCH', 'UNLINK_TRANSFER', 'DELETE_TRANSACTION'])
	}),
	z.strictObject({
		type: z.enum(['SELECT_COUNTERPART', 'LINK_COUNTERPART']),
		candidateId: z.uuid()
	}),
	z.strictObject({
		type: z.literal('DELETE_LINKED_TRANSFER'),
		choice: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('both') }),
			z.strictObject({ kind: z.literal('selected'), transactionId: z.uuid() })
		])
	})
])
export type WorkerTransferEditCommand = z.output<typeof workerTransferEditCommand>
export const workerTransferEditView = z.strictObject({
	singleDelete: workerSingleDeleteView.optional(),
	state: z.enum(['unselected', 'searching', 'matches', 'empty', 'failed', 'linked', 'conflicted']),
	searchEnabled: z.boolean(),
	conflict: z.boolean(),
	suggestions: z.array(
		transactionLedgerRecordSchema.extend({ accountName: z.string().optional() })
	),
	writableCandidateIds: z.array(z.uuid()),
	selectedCandidateId: z.uuid().nullable(),
	linkPending: z.boolean(),
	unlinkPending: z.boolean(),
	deletePending: z.boolean(),
	status: transferStatusMessage.nullable(),
	deleteFeedback: transferDeleteFeedback.nullable(),
	unlinkAvailable: z.boolean(),
	unlinkWritable: z.boolean(),
	deleteAvailable: z.boolean(),
	linkedCounterpartHref: z.string().nullable()
})
export type WorkerTransferEditView = z.output<typeof workerTransferEditView>
