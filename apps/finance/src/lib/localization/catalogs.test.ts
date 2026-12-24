import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { m } from '../paraglide/messages.js'

function compareCatalogs(english: unknown, swahili: unknown, path: string) {
	if (typeof english === 'string') {
		expect(typeof swahili, path).toBe('string')
		if (typeof swahili !== 'string') return
		expect(swahili.trim().length, path).toBeGreaterThan(0)
		const placeholders = (value: string) =>
			[...value.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]).sort()
		expect(placeholders(swahili), path).toEqual(placeholders(english))
		return
	}
	if (Array.isArray(english)) {
		const variants = z.array(z.unknown()).parse(swahili)
		expect(variants.length, path).toBe(english.length)
		english.forEach((variant: unknown, index) =>
			compareCatalogs(variant, variants[index], `${path}[${index}]`)
		)
		return
	}
	const record = z.record(z.string(), z.unknown())
	const source = record.parse(english)
	const translated = record.parse(swahili)
	expect(Object.keys(translated).sort(), path).toEqual(Object.keys(source).sort())
	for (const [key, value] of Object.entries(source))
		compareCatalogs(value, translated[key], `${path}.${key}`)
}

describe('Kiswahili catalogs', () => {
	for (const directory of [
		new URL('../../../messages/', import.meta.url),
		new URL('../../../messages/photo-cropper/', import.meta.url),
		new URL('../../../messages/image-editor/', import.meta.url),
		new URL('../../../../../packages/local-first/messages/recovery/', import.meta.url),
		new URL('../../../../../packages/local-first/messages/sharing/', import.meta.url)
	]) {
		it(`preserves every message, plural branch and placeholder in ${directory.pathname}`, () => {
			const english: unknown = JSON.parse(readFileSync(new URL('en.json', directory), 'utf8'))
			const swahili: unknown = JSON.parse(readFileSync(new URL('sw.json', directory), 'utf8'))
			compareCatalogs(english, swahili, directory.pathname)
		})
	}

	it('generates Swahili plural forms, substituted messages and editor controls', () => {
		expect(m['nouns.transaction']({ count: 1 }, { locale: 'sw' })).toBe('Muamala')
		expect(m['nouns.transaction']({ count: 2 }, { locale: 'sw' })).toBe('Miamala')
		expect(m['nouns.category']({ count: 2 }, { locale: 'sw' })).toBe('Makundi')
		expect(m['transactions.daily_total_amount']({ amount: 'TZS 100' }, { locale: 'sw' })).toBe(
			'Jumla ya siku: TZS 100'
		)
		expect(m['profile.crop_apply']({}, { locale: 'sw' })).toBe('Tumia upunguzaji huu')
		expect(m['image_editor.apply_changes']({}, { locale: 'sw' })).toBe('Tumia mabadiliko')
		expect(m['labels.language']({}, { locale: 'sw' })).toBe('Lugha')
		expect(m['labels.language']({}, { locale: 'en' })).toBe('Language')
	})
})
