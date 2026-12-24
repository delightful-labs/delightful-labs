import { CLIPPER_ENVIRONMENT } from '../../contracts/account.js'
import {
	jazzAccountStoreBinding,
	type ScopedJazzAccountStoreConfiguration,
	type JazzAccountStoreConfiguration
} from 'delightful-local-first/backend/jazz/account-store/binding'
import { createIndexedDbAccountStore } from 'delightful-local-first/backend/jazz/account-store/indexeddb'

export type ClipperAccountStoreConfiguration =
	| JazzAccountStoreConfiguration
	| ScopedJazzAccountStoreConfiguration
export function clipperAccountStoreBinding(input: ClipperAccountStoreConfiguration) {
	return jazzAccountStoreBinding(input, {
		databaseName: 'delightful-clipper-account-selection',
		environment: CLIPPER_ENVIRONMENT,
		scope: 'scope' in input ? 'explicit' : 'endpoint',
		error: 'Invalid Clipper account storage binding'
	})
}

/** DLF owns native transactions, bounded admission, settlement, and close.
 * Hosts close their actual SDK session before awaiting this store's receipt. */
export function createClipperAccountStore(
	input: ClipperAccountStoreConfiguration,
	factory?: IDBFactory
) {
	return createIndexedDbAccountStore({
		...clipperAccountStoreBinding(input),
		...(factory === undefined ? {} : { factory })
	})
}
