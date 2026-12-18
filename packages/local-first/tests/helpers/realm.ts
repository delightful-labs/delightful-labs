import { beforeEach } from 'vitest'
import type { createDetachedTransactionRetention } from '../../src/lib/transactions/detached.js'

/** Each fixture models a new Worker realm. Use the real retention implementation
 * without adding a reset capability to production custody. */
export function isolatedRealm(original: {
	createDetachedTransactionRetention: typeof createDetachedTransactionRetention
}) {
	let realm = original.createDetachedTransactionRetention()
	beforeEach(() => {
		realm = original.createDetachedTransactionRetention()
	})
	return {
		createDetachedTransactionRetention: original.createDetachedTransactionRetention,
		get retainDetachedTransaction() {
			return realm.retainDetachedTransaction
		},
		get canCloseDetachedTransactions() {
			return realm.canCloseDetachedTransactions
		}
	}
}
