import { m } from '../../paraglide/messages.js'
import { getLocale } from '../../paraglide/runtime.js'
import { formatSignedMoney, formatMoney } from '../../domain/money.js'
import {
	groupTransactionsByDate,
	paginateTransactionGroups
} from '../../domain/transaction-groups.js'
import {
	filterTransactions,
	type TransactionListFilters
} from '../../filters/transaction-list-filters.js'
import type { TransactionKind } from '../../domain/transaction-kind.js'
import type { WorkerLedgerView } from '../../contracts/worker-application.js'
import type { FinanceQueryFacts } from './worker-queries.js'

export const emptyLedgerFilters: TransactionListFilters = {
	start: '',
	end: '',
	categoryId: '',
	currency: '',
	query: ''
}

/** Pure worker projection. Only a selected page and presentation metadata leave the realm. */
export function selectWorkerLedger(
	facts: FinanceQueryFacts | undefined,
	kind: TransactionKind,
	filters: TransactionListFilters,
	requestedPage: number,
	selectedAccountIds: readonly string[] | null = null
): WorkerLedgerView | null {
	if (!facts || facts.status === 'failed' || !facts.transactions || !facts.categories) return null
	const categories = new Map(facts.categories.map((row) => [row.id, row.name]))
	const rows = facts.transactions.filter(
		(row) =>
			row.kind === kind &&
			(selectedAccountIds === null || selectedAccountIds.includes(row.accountId))
	)
	const tags = new Map(rows.map((row) => [row.id, row.tagNames]))
	const rangeValid = !filters.start || !filters.end || filters.start <= filters.end
	const selected = rangeValid ? filterTransactions(rows, filters, categories, tags) : []
	const page = paginateTransactionGroups(groupTransactionsByDate(selected), requestedPage)
	const visible = page.groups.flatMap((group) => group.transactions)
	return {
		filters,
		noAccountsSelected: selectedAccountIds?.length === 0,
		rangeValid,
		page: page.page,
		requestedPage,
		pageCount: page.pageCount,
		pages: financialPageLabels(page.page, page.pageCount),
		groups: page.groups.map((group) => ({
			bookedOn: group.bookedOn,
			totals: [...group.totals],
			totalLabels: financialTotalLabels(group.totals),
			transactions: group.transactions.map(
				({ id, bookedOn, amountMinor, currency, categoryId, description }) => ({
					id,
					bookedOn,
					amountMinor,
					currency,
					categoryId,
					description
				})
			)
		})),
		rowLabels: Object.fromEntries(
			visible.map((row) => [row.id, transactionRowLabels(row, categories.get(row.categoryId))])
		),
		categories: [...new Set(visible.map((row) => row.categoryId))].flatMap((id) => {
			const name = categories.get(id)
			return name === undefined ? [] : [[id, name] satisfies [string, string]]
		}),
		tags: visible.map((row) => [row.id, row.tagNames]),
		filterCategories: [...new Set(rows.map((row) => row.categoryId))]
			.map<[string, string | null]>((id) => [id, categories.get(id) ?? null])
			.sort((left, right) => (left[1] ?? '').localeCompare(right[1] ?? '')),
		currencies: [...new Set(rows.map((row) => row.currency))].sort()
	}
}

/** One bounded pagination projection shared by all financial lists. */
export function financialPageLabels(page: number, pageCount: number) {
	let numbers: number[]
	if (pageCount <= 5) numbers = Array.from({ length: pageCount }, (_, index) => index + 1)
	else {
		const { start, end } = financialPageWindow(page, pageCount)
		numbers = [
			1,
			...Array.from({ length: end - start + 1 }, (_, index) => start + index),
			pageCount
		]
	}
	return numbers.map((number) => ({ number, label: m['labels.page_number']({ number }) }))
}
export function financialTotalLabels(totals: ReadonlyMap<string, bigint>): [string, string][] {
	return [...totals].map(([currency, amount]) => [
		currency,
		m['transactions.daily_total_amount']({
			amount: formatSignedMoney(amount, currency, getLocale())
		})
	])
}

function financialPageWindow(page: number, pageCount: number) {
	if (page <= 3) return { start: 2, end: 3 }
	if (page >= pageCount - 2) return { start: pageCount - 2, end: pageCount - 1 }
	return { start: page, end: page }
}

/** Complete accessible text shares the same current row/category/amount projection. */
export function transactionRowLabels(
	row: import('../../domain/transaction-groups.js').TransactionListRow,
	categoryName: string | undefined
) {
	const details = m['labels.subject_details']({ subject: m['nouns.transaction']({ count: 1 }) })
	const category =
		categoryName ?? m['status.unavailable_subject']({ subject: m['nouns.category']({ count: 1 }) })
	const description = row.description ? `${row.description}, ` : ''
	return {
		details,
		category,
		accessibleName: `${details}: ${category}, ${description}${formatMoney(row.amountMinor, row.currency, getLocale())}`
	}
}
