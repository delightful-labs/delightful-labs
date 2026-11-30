export function todayDateOnly(now = new Date()): string {
	const year = String(now.getFullYear()).padStart(4, '0')
	const month = String(now.getMonth() + 1).padStart(2, '0')
	const day = String(now.getDate()).padStart(2, '0')
	return `${year}-${month}-${day}`
}

/** Inclusive local-calendar bounds, including across DST/month/year boundaries. */
export function dateOnlyRange(days: number, now = new Date()): { start: string; end: string } {
	const first = new Date(now)
	first.setDate(first.getDate() - (days - 1))
	return { start: todayDateOnly(first), end: todayDateOnly(now) }
}
