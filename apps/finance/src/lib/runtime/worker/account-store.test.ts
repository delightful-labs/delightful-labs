import { expect, it } from 'vitest'
import { financeAccountStoreBinding } from './account-store.js'

const configuration = {
	serverUrl: 'https://finance.example/jazz',
	scope: '11111111-1111-4111-8111-111111111111'
}
const registry = 'https://finance.example/jazz/apps/11111111-1111-4111-8111-111111111111/accounts'

it('selects the canonical SDK registry and current Finance environment', () => {
	expect(financeAccountStoreBinding(configuration)).toEqual({
		databaseName: 'delightful-finances-account-selection',
		key: JSON.stringify([registry, 'dev'])
	})
})
