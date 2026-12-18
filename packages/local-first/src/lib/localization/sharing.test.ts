import { afterEach, expect, it, vi } from 'vitest'
import * as runtime from '../paraglide/runtime.js'
import { createSharingLabels, formatSharingAction } from './sharing.js'

const subjects = {
	resource: 'Akaunti',
	status: 'Hali',
	workspace: 'Mazingira ya kazi',
	settings: 'Mipangilio'
}
afterEach(() => vi.restoreAllMocks())

it('renders Swahili sharing controls and preserves per-call English and overrides', () => {
	const labels = createSharingLabels('sw', subjects, { close: 'Funga sasa' })
	expect(labels.share).toBe('Shiriki Akaunti')
	expect(labels.copy).toBe('Nakili Kiungo')
	expect(labels.accept).toBe('Kubali Akaunti')
	expect(labels.check).toBe('Kagua Hali')
	expect(labels.leave).toBe('Ondoka kwenye Mazingira ya kazi')
	expect(labels.allowChanges).toBe('Ruhusu mabadiliko: Mipangilio')
	expect(labels.linkInstructions).toBe('Kiungo hiki kitaisha muda baada ya siku 7.')
	expect(labels.close).toBe('Funga sasa')
	expect(createSharingLabels('sw', subjects).close).toBe('Funga')
	expect(createSharingLabels('en', subjects).copy).toBe('Copy Link')
})

it('formats explicit locales without reading or changing ambient locale', () => {
	const ambient = vi.spyOn(runtime, 'getLocale').mockImplementation(() => {
		throw new Error('Host must supply the locale')
	})
	const setLocale = vi.spyOn(runtime, 'setLocale')
	expect(formatSharingAction('sw', 'share', 'Wallet')).toBe('Shiriki Wallet')
	expect(formatSharingAction('en', 'share', 'Wallet')).toBe('Share Wallet')
	expect(createSharingLabels('sw', subjects).link).toBe('Kiungo')
	expect(ambient).not.toHaveBeenCalled()
	expect(setLocale).not.toHaveBeenCalled()
})

it('rejects unsupported JavaScript locales at both public entry points', () => {
	expect(() => Reflect.apply(formatSharingAction, undefined, ['de', 'share', 'Wallet'])).toThrow(
		RangeError
	)
	expect(() => Reflect.apply(createSharingLabels, undefined, ['de', subjects])).toThrow(RangeError)
})
