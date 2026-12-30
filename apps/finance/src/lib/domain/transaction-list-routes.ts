import { transactionKindForPath, INCOME, EXPENSE } from './transaction-kind.js'
import { z } from 'zod'
import type { TransactionListFilters } from '../filters/transaction-list-filters.js'
/** Shared URL semantics for the legacy integration and worker-owned list. */
export function transactionListLocation(search: string) {
	const params = new URLSearchParams(search),
		value = params.get('page') ?? '1',
		number = Number(value)
	return {
		filters: {
			start: params.get('start') ?? '',
			end: params.get('end') ?? '',
			categoryId: params.get('category') ?? '',
			tagId: params.get('tag') ?? '',
			accountId: params.get('account') ?? '',
			currency: params.get('currency') ?? '',
			query: params.get('q') ?? ''
		},
		requestedPage: /^\d+$/.test(value) && Number.isSafeInteger(number) && number > 0 ? number : 1
	}
}

/** List and detail links share the existing URL fields; page one has no page parameter. */
export function transactionListQuery(filters: TransactionListFilters, page: number) {
	return {
		start: filters.start || null,
		end: filters.end || null,
		category: filters.categoryId || null,
		tag: filters.tagId || null,
		account: filters.accountId || null,
		currency: filters.currency || null,
		q: filters.query || null,
		page: page > 1 ? page : null
	}
}

export function transactionIdForPath(pathname: string): string | null {
	const parsed = z.uuid().safeParse(/^\/(?:expenses|income)\/([^/]+)$/.exec(pathname)?.[1])
	return parsed.success ? parsed.data : null
}

export function transferIdForPath(pathname: string): string | null {
	const parsed = z.uuid().safeParse(/^\/transfers\/([^/]+)$/.exec(pathname)?.[1])
	return parsed.success ? parsed.data : null
}

/** Transfer pages may select either endpoint without leaving the paired detail. */
export function transactionEditorLocation(
	pathname: string,
	search: string
): {
	transactionId: string | null
	transactionKind: import('./transaction-kind.js').TransactionKind
} {
	const params = new URLSearchParams(search)
	const endpoint = z.uuid().safeParse(params.get('entry'))
	return transferIdForPath(pathname)
		? {
				transactionId: endpoint.success ? endpoint.data : null,
				transactionKind: params.get('side') === INCOME ? INCOME : EXPENSE
			}
		: {
				transactionId: transactionIdForPath(pathname),
				transactionKind: transactionKindForPath(pathname)
			}
}
