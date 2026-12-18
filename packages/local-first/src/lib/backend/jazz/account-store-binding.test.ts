import { jazzSessionConfiguration } from './account-store-binding.js'
import { expect, it } from 'vitest'
import { jazzAccountStoreBinding } from './account-store-binding.js'

for (const scope of ['explicit', 'endpoint'] satisfies ('explicit' | 'endpoint')[]) {
	const namespace = {
		databaseName: 'existing-selection',
		environment: 'dev',
		scope,
		error: 'Invalid binding'
	}
	const configuration = {
		serverUrl: 'https://example.test/jazz',
		...(scope === 'explicit' ? { scope: '11111111-1111-4111-8111-111111111111' } : {})
	}
	const bind = (input: typeof configuration) => jazzAccountStoreBinding(input, namespace)
	it(`${scope}: canonicalizes equivalent URLs without changing the existing registry`, () => {
		for (const serverUrl of ['HTTPS://EXAMPLE.TEST:443/jazz/', 'wss://example.test/jazz'])
			expect(bind({ ...configuration, serverUrl })).toEqual(bind(configuration))
		const repeated = bind({ ...configuration, serverUrl: 'https://example.test/jazz///' })
		expect(JSON.parse(repeated.key)[0]).toContain('/jazz///apps/')
	})
	it(`${scope}: keeps endpoints, explicit scope and opaque environment values distinct`, () => {
		const inputs = [
			configuration,
			{ ...configuration, serverUrl: 'https://other.test/jazz' },
			...['', ' dev ', 'a:\n"b'].map((environment) => ({ ...configuration, environment }))
		]
		const bindings = inputs.map(bind)
		expect(new Set(bindings.map((binding) => binding.key)).size).toBe(inputs.length)
		expect(new Set(bindings.map((binding) => binding.databaseName))).toEqual(
			new Set(['existing-selection'])
		)
	})
	it.each([
		{ ...configuration, serverUrl: 'not a URL' },
		...[
			'file:///private',
			'https://secret@example.test/jazz',
			'https://example.test/jazz?secret',
			'https://example.test/jazz#secret'
		].map((serverUrl) => ({ ...configuration, serverUrl })),
		{ ...configuration, environment: 'x'.repeat(8193) },
		{ ...configuration, extra: 'refused' },
		...(scope === 'explicit'
			? ['', '  ', 'x'.repeat(8193)].map((scope) => ({ ...configuration, scope }))
			: [{ ...configuration, scope: 'unexpected' }])
	])(`${scope}: refuses invalid configuration without exposing input %#`, (input) => {
		expect(() => bind(input)).toThrow(new Error('Invalid binding'))
	})
}
it('requires explicit scope and preserves trimmed scope identity', () => {
	const namespace = {
		databaseName: 'existing',
		environment: 'dev',
		scope: 'explicit',
		error: 'Invalid binding'
	} satisfies Parameters<typeof jazzAccountStoreBinding>[1]
	expect(() =>
		jazzAccountStoreBinding({ serverUrl: 'https://example.test/jazz' }, namespace)
	).toThrow('Invalid binding')
	const bind = (scope: string) =>
		jazzAccountStoreBinding({ serverUrl: 'https://example.test/jazz', scope }, namespace)
	expect(bind(' 11111111-1111-4111-8111-111111111111 ')).toEqual(
		bind('11111111-1111-4111-8111-111111111111')
	)
	expect(bind('11111111-1111-4111-8111-111111111111')).not.toEqual(
		bind('22222222-2222-4222-8222-222222222222')
	)
})

it('keeps endpoint storage correlation from disabling native founding discovery', () => {
	const configuration = {
		serverUrl: 'https://example.test/jazz',
		scope: 'https://example.test/jazz',
		environment: 'existing'
	}
	expect(jazzSessionConfiguration(configuration)).not.toHaveProperty('scope')
	expect(
		jazzSessionConfiguration({ ...configuration, legacyAccountScope: 'existing-app' }).scope
	).toBe('existing-app')
})
