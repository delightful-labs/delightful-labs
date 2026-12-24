import { expect, it } from 'vitest'
import { clipperAccountStoreBinding } from './account-store.js'
const configuration = { serverUrl: 'https://clipper.example/jazz' }
const registry = 'https://clipper.example/jazz/apps/b54cd3a7-9ad8-5a96-8df5-756ec042801d/accounts'
it('binds the shared store to the SDK endpoint registry and Clipper environment', () => {
	expect(clipperAccountStoreBinding(configuration)).toEqual({
		databaseName: 'delightful-clipper-account-selection',
		key: JSON.stringify([registry, 'clipper-native-1'])
	})
})
