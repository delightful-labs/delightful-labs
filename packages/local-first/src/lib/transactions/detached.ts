import { createAsyncLogic } from 'xstate'
import type { DetachedTransaction } from '../contracts/transaction-custody.js'

// Realm-lifetime custody outlives failed/stopped workflows. Receipt settlement
// alone does not establish native cleanup; never replay or automatically release it.
export function createDetachedTransactionRetention() {
	const detached = new Set<DetachedTransaction<unknown, unknown>>()
	return {
		retainDetachedTransaction<Resource, Write>(custody: DetachedTransaction<Resource, Write>) {
			detached.add(custody)
		},
		detachedTransactionCloseAdmission: createAsyncLogic({ run: async () => detached.size === 0 })
	}
}
export const { retainDetachedTransaction, detachedTransactionCloseAdmission } =
	createDetachedTransactionRetention()
