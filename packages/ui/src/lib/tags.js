import { caseFold } from 'unicode-case-folding'

/** Preserve display spelling while comparing labels independently of locale.
 * The pinned folding table is part of persisted Clipper key version cf-1.1.2.
 * @param {string} name
 */
export function normalizeTagName(name) {
	return name.trim().normalize('NFC')
}

/** @param {string} name */
export function tagComparisonKey(name) {
	return caseFold(normalizeTagName(name)).normalize('NFC')
}
