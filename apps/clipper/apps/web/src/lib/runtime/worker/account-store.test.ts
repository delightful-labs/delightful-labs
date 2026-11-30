import { expect, it } from 'vitest'
import { clipperAccountStoreBinding, createClipperAccountStore } from './account-store.js'
const configuration = { serverUrl: 'https://clipper.example/jazz' }
const registry = 'https://clipper.example/jazz/apps/b54cd3a7-9ad8-5a96-8df5-756ec042801d/accounts'
it('binds the shared store to the SDK endpoint registry and Clipper environment', () => {
	expect(clipperAccountStoreBinding(configuration)).toEqual({
		databaseName: 'delightful-clipper-account-selection',
		key: JSON.stringify([registry, 'clipper-native-1'])
	})
})
it('converges equivalent endpoint spellings across Window and worker hosts', () => {
	for (const serverUrl of [
		'https://clipper.example/jazz/',
		'HTTPS://CLIPPER.EXAMPLE:443/jazz',
		'wss://clipper.example/jazz'
	])
		expect(clipperAccountStoreBinding({ serverUrl })).toEqual(
			clipperAccountStoreBinding(configuration)
		)
})
it('preserves the native registry distinction for a repeated trailing separator', () => {
	expect(clipperAccountStoreBinding({ serverUrl: 'https://clipper.example/jazz///' }).key).toBe(
		JSON.stringify([
			'https://clipper.example/jazz///apps/b54cd3a7-9ad8-5a96-8df5-756ec042801d/accounts',
			'clipper-native-1'
		])
	)
})
it('isolates other endpoints and explicit environments without changing SDK account contents', () => {
	const values = [
		configuration,
		{ serverUrl: 'https://other.example/jazz' },
		{ serverUrl: 'https://clipper.example/other' },
		{ ...configuration, environment: 'test' },
		{ ...configuration, environment: '' }
	].map(clipperAccountStoreBinding)
	expect(new Set(values.map((value) => value.key)).size).toBe(values.length)
	expect(new Set(values.map((value) => value.databaseName)).size).toBe(1)
})
it.each([
	{ serverUrl: 'file:///private-selection' },
	{ serverUrl: 'https://private-secret@clipper.example/jazz' },
	{ serverUrl: 'https://clipper.example/jazz?private=secret' },
	{ serverUrl: 'https://clipper.example/jazz#private' },
	{ serverUrl: 'not a URL' },
	{ ...configuration, environment: 'x'.repeat(8193) },
	{ ...configuration, extra: 'refused' }
])('rejects invalid binding before native acquisition %#', (input) => {
	expect(() => createClipperAccountStore(input)).toThrow(
		new Error('Invalid Clipper account storage binding')
	)
})
