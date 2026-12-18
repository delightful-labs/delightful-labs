import type { DetachedTransaction } from '../contracts/transaction-custody.js'

// Realm-lifetime custody outlives failed/stopped workflows. Receipt settlement
// alone does not establish native cleanup; never replay or automatically release it.
export function createDetachedTransactionRetention() {
	const detached = new Set<DetachedTransaction<unknown, unknown>>()
	return {
		retainDetachedTransaction<Resource, Write>(custody: DetachedTransaction<Resource, Write>) {
			detached.add(custody)
		},
		canCloseDetachedTransactions: () => detached.size === 0
	}
}
export const { retainDetachedTransaction, canCloseDetachedTransactions } =
	createDetachedTransactionRetention()
