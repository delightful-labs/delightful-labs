import { m } from '../paraglide/messages.js'
import { getLocale } from '../paraglide/runtime.js'
import { formatSignedMoney, formatMoney } from '../domain/money.js'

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
	row: import('../domain/transaction-groups.js').TransactionListRow,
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

export function expenseTotalLabel(total: bigint, currency: string) {
	return m['labels.total_subject_amount']({
		subject: m['nouns.expense']({ count: 2 }),
		amount: formatSignedMoney(total, currency, getLocale())
	})
}
