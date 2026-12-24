import {
	jazzAccountStoreBinding,
	type ScopedJazzAccountStoreConfiguration
} from 'delightful-local-first/backend/jazz/account-store/binding'
import { createIndexedDbAccountStore } from 'delightful-local-first/backend/jazz/account-store/indexeddb'

export type FinanceAccountStoreConfiguration = ScopedJazzAccountStoreConfiguration
export function financeAccountStoreBinding(input: FinanceAccountStoreConfiguration) {
	return jazzAccountStoreBinding(input, {
		databaseName: 'delightful-finances-account-selection',
		environment: 'dev',
		scope: 'explicit',
		error: 'Invalid Finance account storage binding'
	})
}

/** One native root at worker-host initialization. Starts no SDK session. The
 * application owner closes the SDK before awaiting this store's close receipt. */
export function createFinanceAccountStore(
	configuration: FinanceAccountStoreConfiguration,
	factory?: IDBFactory
) {
	return createIndexedDbAccountStore({
		...financeAccountStoreBinding(configuration),
		...(factory === undefined ? {} : { factory })
	})
}
