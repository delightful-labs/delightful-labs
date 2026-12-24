import { accountOrderPreference } from '../../contracts/preferences.js'
import type { AccountOrderStorage } from '../../contracts/worker-forms.js'
import { createFinancePreferencesStorage } from './preferences-store.js'

/** Existing order API delegates to the common preference adapter. */
export function createFinanceAccountOrderStorage(namespace: string): AccountOrderStorage {
	const storage = createFinancePreferencesStorage(namespace)
	return {
		read: async (key) => {
			const result = await storage.bind(accountOrderPreference(key)).read()
			return result.status === 'found' ? result.value : []
		},
		write: (key, ids) => storage.bind(accountOrderPreference(key)).write(ids)
	}
}
