import { describe, expect, it } from 'vitest'
import { importedProviderIdentity } from './reconnect-provenance.js'

describe('imported SimpleFIN account identity', () => {
	it('preserves the full institution-qualified identity', () => {
		const provider = JSON.stringify(['https://bank.example', 'bank.example', 'checking'])
		expect(importedProviderIdentity(JSON.stringify([provider, 'transaction']))).toBe(provider)
	})
	it.each([
		undefined,
		null,
		'',
		'malformed',
		'{}',
		'null',
		'[]',
		'["provider"]',
		'["provider",1]',
		'[1,"transaction"]',
		'["provider","transaction","extra"]'
	])('ignores unusable provenance %s', (value) => {
		expect(importedProviderIdentity(value)).toBeUndefined()
	})
})
