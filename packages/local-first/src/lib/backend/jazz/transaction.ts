import type { DomainTransactionLifecycle } from '../../contracts/domain-transaction.js'
import {
	PersistedWriteRejectedError,
	type Db,
	type Transaction,
	type WriteHandle
} from 'jazz-tools'
import { retainDetachedTransaction } from '../../transactions/detached.js'

/** Native leaves only; the shared transaction chart owns admission, issue,
 * settlement, interruption and custody. Consumer staging stays domain-owned. */
export function createJazzTransactionLifecycle<
	Resource extends { commit(): Write; rollback(): boolean | PromiseLike<boolean> },
	Write
>(
	db: { beginTransaction(): Resource },
	persistLocal: (write: Write) => void | PromiseLike<void>,
	options?: { isCurrent?: () => boolean }
): Pick<DomainTransactionLifecycle<Resource, Write>, 'commit' | 'rollback'> & {
	open: () => Resource
	persistLocal: (write: Write) => void | PromiseLike<void>
	isRejected: (error: unknown) => boolean
	retainDetached: typeof retainDetachedTransaction<Resource, Write>
} {
	function assertCurrent() {
		if (options?.isCurrent && !options.isCurrent()) throw new Error('Transaction scope expired')
	}
	return {
		open: () => {
			assertCurrent()
			return db.beginTransaction()
		},
		commit: (resource: Resource) => {
			assertCurrent()
			return resource.commit()
		},
		rollback: (resource: Resource) => resource.rollback(),
		persistLocal,
		isRejected: (error: unknown) => error instanceof PersistedWriteRejectedError,
		retainDetached: retainDetachedTransaction<Resource, Write>
	}
}
export type JazzSyncReceipt = { global: () => Promise<void> }
export type JazzReceiptTransaction = {
	readonly tx: Transaction<'mergeable'>
	readonly commit: () => WriteHandle
	readonly rollback: () => Promise<boolean>
	readonly global: () => Promise<void>
}
/** Deferred receipt projection for domains that publish a local result before
 * observing global acceptance. It retains the actual native write, never intent. */
export function jazzReceiptTransactionLifecycle(
	db: Pick<Db, 'beginTransaction'>,
	isCurrent: () => boolean
) {
	return createJazzTransactionLifecycle(
		{
			beginTransaction: (): JazzReceiptTransaction => {
				const tx = db.beginTransaction()
				let committed: WriteHandle | undefined
				return {
					tx,
					commit: () => {
						const write = tx.commit()
						committed = write
						return write
					},
					rollback: () => tx.rollback(),
					global: () => {
						if (!committed) throw new Error('Missing committed receipt')
						return committed.wait({ tier: 'global' })
					}
				}
			}
		},
		(write: WriteHandle) => write.wait({ tier: 'local' }),
		{ isCurrent }
	)
}
export function jazzTransactionReceipt(resource: JazzReceiptTransaction): JazzSyncReceipt {
	return { global: resource.global }
}
