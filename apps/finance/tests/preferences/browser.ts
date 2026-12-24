import {
	accountOrderPreference,
	accountFilterPreference,
	lastWorkspacePreference
} from '../../src/lib/contracts/preferences.js'
import { createFinancePreferencesStorage } from '../../src/lib/runtime/worker/preferences-store.js'
import { createFinanceAccountOrderStorage } from '../../src/lib/runtime/worker/account-order-store.js'

export function createStorageWorker() {
	return new Worker(new URL('./storage.worker.ts', import.meta.url), { type: 'module' })
}

/** Raw native access provides an oracle independent of the production codecs. */
export function rawRecord(key: string, write?: { value: unknown }): Promise<unknown> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open('delightful-finance-preferences', 1)
		request.onupgradeneeded = () => request.result.createObjectStore('account-order')
		request.onerror = () => reject(request.error)
		request.onsuccess = () => {
			const db = request.result
			const tx = db.transaction('account-order', write ? 'readwrite' : 'readonly')
			let result: unknown
			tx.oncomplete = () => {
				db.close()
				resolve(result)
			}
			tx.onabort = () => {
				db.close()
				reject(tx.error)
			}
			const store = tx.objectStore('account-order')
			if (write) store.put(write.value, key)
			else {
				const read = store.get(key)
				read.onsuccess = () => {
					result = read.result
				}
			}
		}
	})
}

export function deleteStorage(): Promise<void> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.deleteDatabase('delightful-finance-preferences')
		request.onsuccess = () => resolve()
		request.onerror = () => reject(request.error)
		request.onblocked = () => reject(new Error('Leaked preference connection'))
	})
}

const fixture = {
	accountOrderPreference,
	accountFilterPreference,
	lastWorkspacePreference,
	createFinancePreferencesStorage,
	createFinanceAccountOrderStorage,
	createStorageWorker,
	rawRecord,
	deleteStorage
}
declare global {
	interface Window {
		financePreferences: typeof fixture
	}
}
window.financePreferences = fixture
