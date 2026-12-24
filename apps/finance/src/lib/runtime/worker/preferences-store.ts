import type {
	FinancePreferencesStorage,
	PreferenceRead,
	PreferenceRecord
} from '../../contracts/preferences.js'

/** One native transaction per operation. The calling actor owns admission,
 * ordering and drain; receipts acknowledge transaction completion. */
export function createFinancePreferencesStorage(
	namespace: string,
	factory: IDBFactory = indexedDB
): FinancePreferencesStorage {
	function perform<Value>(
		record: PreferenceRecord<Value>,
		write?: { value: Value }
	): Promise<PreferenceRead<Value>> {
		const encoded = write === undefined ? undefined : record.encode(write.value)
		const slot = JSON.stringify([namespace, ...record.key])
		return new Promise((resolve, reject) => {
			const request = factory.open('delightful-finance-preferences', 1)
			// A blocked open may succeed later; release its connection after refusal.
			let refused = false
			request.onblocked = () => {
				refused = true
				reject(new Error('Preference storage blocked'))
			}
			request.onupgradeneeded = () => {
				try {
					if (refused) {
						request.transaction?.abort()
						return
					}
					request.result.createObjectStore('account-order')
				} catch {
					request.transaction?.abort()
				}
			}
			request.onerror = () => reject(new Error('Preference storage unavailable'))
			request.onsuccess = () => {
				const db = request.result
				if (refused) {
					db.close()
					return
				}
				db.onversionchange = () => db.close()
				try {
					const transaction = db.transaction(
						'account-order',
						write === undefined ? 'readonly' : 'readwrite'
					)
					let selected: PreferenceRead<Value> = { status: 'missing' }
					transaction.oncomplete = () => {
						db.close()
						resolve(selected)
					}
					transaction.onabort = () => {
						db.close()
						reject(new Error('Preference transaction failed'))
					}
					try {
						const store = transaction.objectStore('account-order')
						if (write !== undefined) store.put(encoded, slot)
						else {
							const read = store.get(slot)
							read.onsuccess = () => {
								try {
									selected = record.decode(read.result)
								} catch {
									transaction.abort()
								}
							}
						}
					} catch {
						transaction.abort()
					}
				} catch (error) {
					db.close()
					reject(error)
				}
			}
		})
	}
	return {
		bind: (record) => ({
			read: () => perform(record),
			write: (value) => perform(record, { value }).then(() => {})
		})
	}
}
