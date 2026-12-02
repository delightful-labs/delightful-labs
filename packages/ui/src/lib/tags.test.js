import { expect, it } from 'vitest'
import { normalizeTagName, tagComparisonKey } from './tags.js'
it.each([
	[' Straße ', 'STRASSE'],
	['e\u0301', 'É'],
	['Σ', 'ς'],
	['Work', ' work ']
])('compares equivalent labels %s and %s', (left, right) => {
	expect(tagComparisonKey(left)).toBe(tagComparisonKey(right))
})
it('preserves display case and meaningful accents/punctuation', () => {
	expect(normalizeTagName('  Straße  ')).toBe('Straße')
	expect(tagComparisonKey('café')).not.toBe(tagComparisonKey('cafe'))
	expect(tagComparisonKey('a-b')).not.toBe(tagComparisonKey('ab'))
})
