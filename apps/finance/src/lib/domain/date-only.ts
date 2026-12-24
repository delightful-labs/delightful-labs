export function todayDateOnly(now = new Date()): string {
	const year = String(now.getFullYear()).padStart(4, '0')
	const month = String(now.getMonth() + 1).padStart(2, '0')
	const day = String(now.getDate()).padStart(2, '0')
	return `${year}-${month}-${day}`
}

export function dateOnlyRange(days: number, now = new Date()) {
	const start = new Date(now)
	start.setDate(start.getDate() - (days - 1))
	return { start: todayDateOnly(start), end: todayDateOnly(now) }
}
