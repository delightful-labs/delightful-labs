import { z } from 'zod'
import { dateOnlyRange } from '../domain/date-only.js'
import type { TransactionListFilters } from './transaction-list-filters.js'

const storedFilters = z.object({
	start: z.string(),
	end: z.string(),
	categoryId: z.string().nullable(),
	currency: z.string()
})

export function loadOverviewFilters(key: string) {
	const stored = sessionStorage.getItem(key)
	if (!stored) return null
	try {
		return storedFilters.safeParse(JSON.parse(stored)).data ?? null
	} catch {
		sessionStorage.removeItem(key)
		return null
	}
}

export function initialOverviewFilters(
	stored: z.output<typeof storedFilters> | null,
	now = new Date()
): TransactionListFilters {
	return {
		...(stored ?? { ...dateOnlyRange(30, now), categoryId: null, currency: 'USD' }),
		categoryId: stored?.categoryId ?? '',
		query: ''
	}
}

/** Persist explicit preference edits, merging bursts before the Worker view returns. */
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
	const previous = loadOverviewFilters(key) ?? accepted
	sessionStorage.setItem(
		key,
		JSON.stringify({
			start: change.start ?? previous.start,
			end: change.end ?? previous.end,
			categoryId: (change.categoryId ?? previous.categoryId) || null,
			currency: change.currency ?? previous.currency
		})
	)
}
