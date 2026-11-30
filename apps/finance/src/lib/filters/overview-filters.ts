import { dateOnlyRange } from '../domain/date-only.js'
import type { TransactionListFilters } from './transaction-list-filters.js'
export type OverviewFilters = {
	start: string
	end: string
	categoryId: string | null
	currency: string
}

export function loadOverviewFilters(key: string): OverviewFilters | null {
	const stored = sessionStorage.getItem(key)
	if (!stored) return null
	try {
		const value: unknown = JSON.parse(stored)
		if (
			typeof value === 'object' &&
			value !== null &&
			typeof Reflect.get(value, 'start') === 'string' &&
			typeof Reflect.get(value, 'end') === 'string' &&
			(Reflect.get(value, 'categoryId') === null ||
				typeof Reflect.get(value, 'categoryId') === 'string') &&
			typeof Reflect.get(value, 'currency') === 'string'
		) {
			return {
				start: Reflect.get(value, 'start'),
				end: Reflect.get(value, 'end'),
				categoryId: Reflect.get(value, 'categoryId'),
				currency: Reflect.get(value, 'currency')
			}
		}
	} catch {
		sessionStorage.removeItem(key)
	}
	return null
}

export function saveOverviewFilters(key: string, value: OverviewFilters | null) {
	if (value) sessionStorage.setItem(key, JSON.stringify(value))
}

export function initialOverviewFilters(
	stored: OverviewFilters | null,
	now = new Date()
): TransactionListFilters {
	return {
		...(stored ?? { ...dateOnlyRange(30, now), categoryId: null, currency: 'USD' }),
		categoryId: stored?.categoryId ?? '',
		query: ''
	}
}

/** Only explicit user changes persist; initialization and query edits do not. */
export function saveOverviewFilterChange(
	key: string,
	change: Partial<TransactionListFilters>,
	accepted: TransactionListFilters
) {
	if (
		change.start === undefined &&
		change.end === undefined &&
		change.categoryId === undefined &&
		change.currency === undefined
	)
		return
	const previous = loadOverviewFilters(key) ?? {
		start: accepted.start,
		end: accepted.end,
		categoryId: accepted.categoryId || null,
		currency: accepted.currency
	}
	saveOverviewFilters(key, {
		start: change.start ?? previous.start,
		end: change.end ?? previous.end,
		categoryId: change.categoryId === undefined ? previous.categoryId : change.categoryId || null,
		currency: change.currency ?? previous.currency
	})
}
