import { expect, test } from 'vitest'
import {
	groupCurrencyDraft,
	ungroupCurrencyDraft
} from './lib/Components/Inputs/currency-grouping.js'

test.each([
	['', ''],
	['0', '0'],
	['123', '123'],
	['1234', '1,234'],
	['12345.60', '12,345.60'],
	['1234.', '1,234.'],
	['-1234.00', '-1,234.00'],
	['900719925474099199999.01', '900,719,925,474,099,199,999.01'],
	['01.00', '01.00'],
	['1e3', '1e3'],
	['12,50', '12,50']
])('formats draft %s exactly', (raw, display) => {
	expect(groupCurrencyDraft(raw)).toBe(display)
})

test.each([
	['1,234.60', '1234.60'],
	['1,234.', '1234.'],
	['-1,234', '-1234'],
	['12,50', '12,50'],
	['1,23,456', '1,23,456'],
	['01,234', '01,234'],
	['1,234,', '1,234,'],
	['1.234,56', '1.234,56']
])('ungroups only valid thousands in %s', (display, raw) => {
	expect(ungroupCurrencyDraft(display)).toBe(raw)
})
