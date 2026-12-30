import { prepareTagSelection } from 'delightful-tags'
import { createTransaction } from 'delightful-local-first/transactions/workflow'
import type { Db } from 'jazz-tools'
import { app, type InternalTransfer, type TransactionRow } from '../../queries.js'
import { readAccountAccess } from '../../data/accounts.js'
import { canWriteAccounts } from '../../domain/organization-permissions.js'
import { missingAccountAvailability } from '../../domain/account-availability.js'
import { MAX_TRANSACTION_ATTACHMENTS } from '../../domain/transaction-attachments.js'
import { settledReads, relatedRead } from '../persistence/related-snapshot.js'
import { createFinanceTransactionLifecycle } from '../persistence/domain-transaction.js'
import {
	planTransaction,
	stageTransactionTags
} from '../transactions/independent-transaction-persistence.js'
import type { InternalTransferEditInput } from './internal-transfer-edit.js'

export type TransferEditImage = {
	fileName: string
	mimeType: string
	sizeBytes: number
	bytes: Uint8Array
}
export type TransferEditPhase = 'start' | 'remove' | 'edit' | 'link'
export type TransferEditPlan = {
	original: InternalTransfer
	expense: TransactionRow
	income: TransactionRow
	selectedId: string
	counterpartId: string
	write: ReturnType<typeof planTransaction>
	counterpart: { amountMinor: number; description: string | null }
	replacement: {
		organizationId: string
		expenseTransactionId: string
		incomeTransactionId: string
		expenseAccountId: string
		incomeAccountId: string
		expenseAmountMinor: number
		incomeAmountMinor: number
		expenseCurrency: string
		incomeCurrency: string
	}
	replacementId: string
	rebuild: boolean
	images: readonly TransferEditImage[]
	valuesKey: string
	tagKey: string
	removeAssignments: readonly string[]
}
export type TransferEditRecovery = {
	phase: Exclude<TransferEditPhase, 'start'>
	phaseSettlement: 'notStarted' | 'unknown'
	plan: TransferEditPlan
}
export type TransferEditStepInput = {
	request: InternalTransferEditInput
	images: readonly TransferEditImage[]
	replacementId: string
	plan?: TransferEditPlan | undefined
}
type Transaction = ReturnType<Db['beginTransaction']>
const endpointQuery = (id: string) =>
	app.transactions.where({ id }).include({ tags: true, attachments: true })
async function read(tx: Transaction, input: TransferEditStepInput) {
	const { request, plan } = input
	const values = request.transaction.values
	const [
		transfer,
		selected,
		other,
		accounts,
		access,
		category,
		tags,
		accountCategories,
		accountTags,
		check,
		outgoing,
		incoming
	] = await settledReads([
		relatedRead(() =>
			tx.one(
				app.internalTransfers.where({ id: request.transferId }).include({
					expenseTransaction: { tags: true, attachments: true },
					incomeTransaction: { tags: true, attachments: true }
				})
			)
		),
		relatedRead(() => tx.one(endpointQuery(request.transaction.transactionId))),
		relatedRead(() =>
			tx.one(endpointQuery(plan?.counterpartId ?? request.transaction.transactionId))
		),
		relatedRead(() => tx.all(app.accounts.where({ organizationId: request.organizationId }))),
		readAccountAccess(tx, request),
		relatedRead(() => tx.one(app.categories.where({ id: values.categoryId }))),
		relatedRead(() =>
			tx.all(app.tags.where({ organizationId: request.organizationId, kind: values.kind }))
		),
		relatedRead(() =>
			tx.all(
				app.accountCategories.where({
					organizationId: request.organizationId,
					accountId: values.accountId
				})
			)
		),
		relatedRead(() =>
			tx.all(
				app.accountTags.where({
					organizationId: request.organizationId,
					accountId: values.accountId
				})
			)
		),
		relatedRead(() =>
			tx.one(app.checks.where({ id: values.checkId ?? request.transaction.transactionId }))
		),
		relatedRead(() =>
			tx.all(
				app.internalTransfers.where({ expenseTransactionId: request.transaction.transactionId })
			)
		),
		relatedRead(() =>
			tx.all(
				app.internalTransfers.where({ incomeTransactionId: request.transaction.transactionId })
			)
		)
	])
	return {
		transfer,
		selected,
		other,
		accounts,
		access,
		category,
		tags,
		accountCategories,
		accountTags,
		check,
		relations: [...outgoing, ...incoming]
	}
}
type Records = Awaited<ReturnType<typeof read>>
function tagKey(tags: readonly { id: string; tagId: string; assigned: boolean }[]) {
	return JSON.stringify(
		tags
			.map((row) => [row.id, row.tagId, row.assigned])
			.sort((a, b) => String(a[0]).localeCompare(String(b[0])))
	)
}
function rowKey(row: TransactionRow) {
	return JSON.stringify([
		row.id,
		row.organizationId,
		row.accountId,
		row.categoryId,
		row.kind,
		row.amountMinor,
		row.currency,
		row.bookedOn,
		row.description,
		row.memo,
		row.source,
		row.externalId,
		row.paymentMethod,
		row.checkId
	])
}
function initialPlan(input: TransferEditStepInput, facts: Records): TransferEditPlan | undefined {
	const { request } = input
	const v = request.transaction.values
	const original = facts.transfer
	const selected = facts.selected
	const expense = original?.expenseTransaction
	const income = original?.incomeTransaction
	if (
		!original ||
		!selected ||
		!expense ||
		!income ||
		facts.relations.length !== 1 ||
		original.organizationId !== request.organizationId ||
		selected.organizationId !== request.organizationId ||
		expense.organizationId !== request.organizationId ||
		income.organizationId !== request.organizationId ||
		expense.kind !== 'expense' ||
		income.kind !== 'income' ||
		selected.kind !== v.kind ||
		selected.source !== v.source.source ||
		(v.source.source === 'simplefin' && selected.externalId !== v.source.externalId) ||
		selected.internalTransferId !== original.id ||
		expense.internalTransferId !== original.id ||
		income.internalTransferId !== original.id ||
		expense.accountId !== original.expenseAccountId ||
		income.accountId !== original.incomeAccountId ||
		expense.accountId === income.accountId ||
		(original.expenseCurrency ? original.expenseAmountMinor : original.amountMinor) !==
			expense.amountMinor ||
		(original.incomeCurrency ? original.incomeAmountMinor : original.amountMinor) !==
			income.amountMinor ||
		(original.expenseCurrency ?? original.currency) !== expense.currency ||
		(original.incomeCurrency ?? original.currency) !== income.currency ||
		(expense.currency === income.currency && expense.amountMinor !== income.amountMinor)
	)
		return
	const counterpart = selected.id === expense.id ? income : expense
	if (selected.id !== expense.id && selected.id !== income.id) return
	if (
		[selected, counterpart].some(
			(row) => row.attachments.length + input.images.length > MAX_TRANSACTION_ATTACHMENTS
		)
	)
		return
	const moved = selected.accountId !== v.accountId
	if (
		prepareTagSelection(facts.tags, selected.tags, v.tags ?? [], v.newTags ?? []).outcome !==
		'eligible'
	)
		return
	const write = planTransaction(v, facts.tags, moved ? [] : selected.tags)
	write.availability = missingAccountAvailability(facts, {
		organizationId: v.organizationId,
		accountId: v.accountId,
		categoryIds: [v.categoryId],
		tagIds: (v.tags ?? []).filter(
			(tagId) => !write.selection.creations.some((tag) => tag.id === tagId)
		)
	})
	if (request.transaction.moveCheckFromAccountId) {
		if (
			!facts.check ||
			facts.check.id !== selected.checkId ||
			facts.check.id !== v.checkId ||
			facts.check.organizationId !== v.organizationId ||
			facts.check.accountId !== selected.accountId ||
			facts.check.accountId !== request.transaction.moveCheckFromAccountId
		)
			return
		write.moveCheck = { id: facts.check.id, accountId: v.accountId }
	}
	const otherAmount =
		v.money.currency === counterpart.currency ? v.money.amountMinor : counterpart.amountMinor
	const rebuild =
		selected.accountId !== v.accountId ||
		selected.amountMinor !== v.money.amountMinor ||
		selected.currency !== v.money.currency
	return {
		original,
		expense,
		income,
		selectedId: selected.id,
		counterpartId: counterpart.id,
		write,
		counterpart: {
			amountMinor: otherAmount,
			description:
				(v.description ?? null) === selected.description
					? counterpart.description
					: (v.description ?? null)
		},
		replacement: {
			organizationId: request.organizationId,
			expenseTransactionId: expense.id,
			incomeTransactionId: income.id,
			expenseAccountId: selected.kind === 'expense' ? v.accountId : expense.accountId,
			incomeAccountId: selected.kind === 'income' ? v.accountId : income.accountId,
			expenseAmountMinor: selected.kind === 'expense' ? v.money.amountMinor : otherAmount,
			incomeAmountMinor: selected.kind === 'income' ? v.money.amountMinor : otherAmount,
			expenseCurrency: selected.kind === 'expense' ? v.money.currency : expense.currency,
			incomeCurrency: selected.kind === 'income' ? v.money.currency : income.currency
		},
		replacementId: rebuild ? input.replacementId : original.id,
		rebuild,
		images: input.images,
		valuesKey: JSON.stringify(v),
		tagKey: tagKey(selected.tags),
		removeAssignments: moved ? selected.tags.map((row) => row.id) : []
	}
}
function planFor(phase: TransferEditPhase, input: TransferEditStepInput, facts: Records) {
	const plan = input.plan ?? initialPlan(input, facts)
	if (!plan || plan.valuesKey !== JSON.stringify(input.request.transaction.values)) return
	const v = input.request.transaction.values
	const selected = facts.selected
	const other = input.plan
		? facts.other
		: selected?.kind === 'expense'
			? facts.transfer?.incomeTransaction
			: facts.transfer?.expenseTransaction
	if (
		!selected ||
		!other ||
		selected.id !== plan.selectedId ||
		other.id !== plan.counterpartId ||
		facts.access.membership?.userId !== input.request.identityId ||
		!canWriteAccounts(
			facts.access.membership,
			input.request.organizationId,
			[plan.expense.accountId, plan.income.accountId, v.accountId],
			facts.access.grants
		)
	)
		return
	const account = facts.accounts.find((row) => row.id === v.accountId)
	const otherAccount = facts.accounts.find((row) => row.id === other.accountId)
	if (
		!account ||
		!otherAccount ||
		account.id === otherAccount.id ||
		account.archivedAt !== null ||
		otherAccount.archivedAt !== null ||
		account.currency !== v.money.currency ||
		otherAccount.currency !== other.currency
	)
		return
	if (
		!facts.category ||
		facts.category.organizationId !== v.organizationId ||
		facts.category.kind !== v.kind ||
		facts.category.deleted ||
		facts.category.archivedAt !== null
	)
		return
	if (phase === 'start') return plan
	if (phase !== 'link' && tagKey(selected.tags) !== plan.tagKey) return
	if (selected.internalTransferId !== null || other.internalTransferId !== null) return
	if (
		phase === 'remove' &&
		(facts.transfer?.id !== plan.original.id || facts.relations.length !== 1)
	)
		return
	if (phase !== 'remove' && (facts.transfer || facts.relations.length !== 0)) return
	const originalSelected = plan.selectedId === plan.expense.id ? plan.expense : plan.income
	const originalOther = plan.counterpartId === plan.expense.id ? plan.expense : plan.income
	const expectedSelected =
		phase === 'link' ? { ...originalSelected, ...plan.write.row } : originalSelected
	const expectedOther = phase === 'link' ? { ...originalOther, ...plan.counterpart } : originalOther
	if (rowKey(selected) !== rowKey(expectedSelected) || rowKey(other) !== rowKey(expectedOther))
		return
	return plan
}
function applyEdit(tx: Transaction, plan: TransferEditPlan) {
	if (plan.write.moveCheck)
		tx.update(app.checks, plan.write.moveCheck.id, { accountId: plan.write.moveCheck.accountId })
	tx.update(app.transactions, plan.selectedId, plan.write.row)
	tx.update(app.transactions, plan.counterpartId, plan.counterpart)
	for (const id of plan.removeAssignments) tx.delete(app.transactionTags, id)
	stageTransactionTags({ tx, plan: plan.write, transactionId: plan.selectedId })
	for (const transactionId of [plan.selectedId, plan.counterpartId])
		for (const image of plan.images) {
			const file = tx.insert(app.files, {
				transactionId,
				fileName: image.fileName,
				mimeType: image.mimeType,
				sizeBytes: image.sizeBytes,
				data: image.bytes
			})
			tx.insert(app.transactionAttachments, { transactionId, fileId: file.id })
		}
}

/** Each phase uses the shared native read/assess/stage/settlement owner. The parent orders phases. */
export function createTransferEditPhase(
	db: InternalTransferEditInput['db'],
	phase: TransferEditPhase
) {
	type Write = ReturnType<Transaction['commit']>
	const lifecycle = createFinanceTransactionLifecycle(db, (write: Write) =>
		write.wait({ tier: 'local' })
	)
	return createTransaction<TransferEditStepInput, Transaction, Records, TransferEditPlan, Write>({
		...lifecycle,
		readLocal: (tx, attempt) => read(tx, attempt.draft),
		assess: (facts, attempt) =>
			planFor(phase, attempt.draft, facts)
				? { outcome: 'eligible' }
				: { outcome: 'blocked', reason: 'unavailable' },
		stage: (tx, attempt, facts) => {
			const plan = planFor(phase, attempt.draft, facts)
			if (!plan) throw new Error('Transfer edit assessment changed')
			if (phase === 'start' && plan.rebuild) {
				tx.update(app.transactions, plan.expense.id, { internalTransferId: null })
				tx.update(app.transactions, plan.income.id, { internalTransferId: null })
			}
			if ((phase === 'start' && !plan.rebuild) || phase === 'edit') applyEdit(tx, plan)
			if (phase === 'remove') tx.delete(app.internalTransfers, plan.original.id)
			if (phase === 'link') {
				tx.insert(app.internalTransfers, plan.replacement, { id: plan.replacementId })
				tx.update(app.transactions, plan.expense.id, { internalTransferId: plan.replacementId })
				tx.update(app.transactions, plan.income.id, { internalTransferId: plan.replacementId })
			}
			return plan
		}
	})
}
