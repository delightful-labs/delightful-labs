import { describe, expect, it } from 'vitest'
import {
	amountInputPattern,
	formatMoney,
	formatSignedMoney,
	minorUnitsToInput,
	parseAmountMinor
} from './money.js'

describe('parseAmountMinor', () => {
	it.each([
		['0', 0],
		['12', 1200],
		['12.3', 1230],
		['12.34', 1234],
		['21474836.48', 2_147_483_648],
		['90071992547409.90', 9_007_199_254_740_990],
		['90071992547409.91', Number.MAX_SAFE_INTEGER]
	])('parses %s to integer minor units', (input, expected) => {
		expect(parseAmountMinor(input)).toEqual({ kind: 'valid', amountMinor: expected })
	})

	it.each([
		'',
		'-1',
		'1.234',
		'01.00',
		'1e2',
		'90071992547409.92',
		'90071992547409.93',
		'90071992547410',
		'999999999999999999999999999999999999.99'
	])('rejects invalid amount %s', (input) => {
		expect(parseAmountMinor(input).kind).toBe('invalid')
	})

	it('parses TZS using its two minor-unit digits', () => {
		expect(parseAmountMinor('65000.00', 'TZS')).toEqual({ kind: 'valid', amountMinor: 6500000 })
		expect(parseAmountMinor('65000.001', 'TZS').kind).toBe('invalid')
		expect(amountInputPattern('TZS')).toBe(amountInputPattern('USD'))
		expect(minorUnitsToInput(6500000, 'TZS')).toBe('65000.00')
	})

	it('uses the selected currency precision when parsing USD', () => {
		expect(parseAmountMinor('42.17', 'USD')).toEqual({ kind: 'valid', amountMinor: 4217 })
		expect(parseAmountMinor('42.173', 'USD').kind).toBe('invalid')
	})
})

describe('formatMoney', () => {
	it.each([
		['en-US', 'USD', 123456, 'USD 1,234.56'],
		['de-DE', 'EUR', 123456, '1.234,56\u00a0EUR'],
		['fr-FR', 'USD', 123456, '1\u202f234,56\u00a0USD'],
		['en-US', 'JPY', 1234, 'JPY 1,234'],
		['en-US', 'KWD', 1234, 'KWD\u00a01.234'],
		[
			'ar-EG',
			'USD',
			123456,
			new Intl.NumberFormat('ar-EG', {
				style: 'currency',
				currency: 'USD',
				currencyDisplay: 'code'
			}).format(1234.56)
		]
	])('formats %s / %s using the currency fraction digits', (locale, currency, amount, expected) => {
		expect(formatMoney(amount, currency, locale)).toBe(expected)
	})

	it('formats minor units as locale-aware currency', () => {
		expect(formatMoney(1234, 'USD')).toBe('USD 12.34')
		expect(formatMoney(6500000, 'TZS')).toBe('TZS\u00a065,000.00')
	})

	it('rejects negative or fractional minor units', () => {
		expect(() => formatMoney(-1, 'USD')).toThrow(RangeError)
		expect(() => formatMoney(1.5, 'USD')).toThrow(RangeError)
	})
})

describe('formatSignedMoney', () => {
	it.each([
		[123456n, 'en-US', 'USD', 'USD 1,234.56'],
		[-1234n, 'en-US', 'USD', '-USD 12.34'],
		[-1n, 'en-US', 'USD', '-USD 0.01'],
		[1234n, 'en-US', 'JPY', 'JPY 1,234']
	] as const)('formats %s minor units for %s / %s', (amount, locale, currency, expected) => {
		expect(formatSignedMoney(amount, currency, locale)).toBe(expected)
	})

	it('uses the ISO currency code for account balances', () => {
		expect(formatSignedMoney(6500000n, 'TZS')).toBe('TZS\u00a065,000.00')
	})
})

describe('exact formatting boundaries', () => {
	it('preserves every minor unit of the maximum safe numeric input', () => {
		expect(formatMoney(Number.MAX_SAFE_INTEGER, 'USD')).toBe('USD 90,071,992,547,409.91')
		expect(formatMoney(Number.MAX_SAFE_INTEGER, 'KWD')).toBe('KWD\u00a09,007,199,254,740.991')
	})
	it.each([NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1])(
		'rejects invalid numeric input %s',
		(value) => {
			expect(() => formatMoney(value, 'USD')).toThrow(RangeError)
		}
	)
	it('preserves arbitrary bigint totals and currency precision', () => {
		expect(formatSignedMoney(-123456789012345678901n, 'KWD')).toBe(
			'-KWD\u00a0123,456,789,012,345,678.901'
		)
		expect(formatSignedMoney(123456789012345678901n, 'JPY')).toBe('JPY 123,456,789,012,345,678,901')
	})
	it.each(['en-US', 'de-DE', 'ar-EG', 'fa-IR'])(
		'preserves localized signs and negative subunits in %s',
		(locale) => {
			for (const currency of ['USD', 'KWD']) {
				const value = currency === 'USD' ? -0.01 : -0.001
				expect(formatSignedMoney(-1n, currency, locale)).toBe(
					new Intl.NumberFormat(locale, {
						style: 'currency',
						currency,
						currencyDisplay: 'code'
					}).format(value)
				)
			}
		}
	)
	it('uses the requested locale independently on consecutive calls', () => {
		expect(formatMoney(123456, 'EUR', 'en-US')).toBe('EUR 1,234.56')
		expect(formatMoney(123456, 'EUR', 'de-DE')).toBe('1.234,56\u00a0EUR')
		expect(formatMoney(123456, 'EUR', 'en-US')).toBe('EUR 1,234.56')
	})
})

describe('grouped amount display patterns', () => {
	it.each([
		['USD', '1,234.56', true],
		['USD', '12,345,678.90', true],
		['USD', '1234.56', true],
		['USD', '12,50', false],
		['USD', '1,23,456', false],
		['USD', '01,234.56', false],
		['USD', '1,234.567', false],
		['JPY', '1,234', true],
		['JPY', '1,234.00', false],
		['KWD', '1,234.567', true],
		['KWD', '1,234.5678', false],
		['TZS', '65,000.00', true]
	])('validates %s display %s', (currency, input, valid) => {
		expect(new RegExp(amountInputPattern(String(currency), true)).test(String(input))).toBe(valid)
	})
	it('keeps canonical parsing strict', () => {
		expect(parseAmountMinor('1,234.56').kind).toBe('invalid')
		expect(parseAmountMinor('1234.56')).toEqual({ kind: 'valid', amountMinor: 123456 })
	})
})
