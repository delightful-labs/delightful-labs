/** Only remove commas when they are unambiguous thousands separators. */
export function ungroupCurrencyDraft(value: string): string {
	return /^-?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d*)?$/.test(value)
		? value.replaceAll(',', '')
		: value
}

/** Format strings without rounding, padding, or converting to floating point. */
export function groupCurrencyDraft(value: string): string {
	const match = /^(-?)(0|[1-9]\d*)(\.\d*)?$/.exec(value)
	if (!match) return value
	return `${match[1]}${match[2].replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${match[3] ?? ''}`
}

export function groupedSelectionOffset(
	source: string,
	target: string,
	offset: number
): number {
	const characters = source.slice(0, offset).replaceAll(',', '').length
	let position = 0
	let seen = 0
	while (position < target.length && seen < characters) {
		if (target[position] !== ',') seen += 1
		position += 1
	}
	return position
}
