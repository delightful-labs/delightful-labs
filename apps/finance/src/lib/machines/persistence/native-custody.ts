import type { DetachedTransaction } from 'delightful-local-first/workspace/creation/contracts'

export type IssuedLocalWrite = {
	txId: Promise<string>
	wait(options: { tier: 'local' }): Promise<unknown>
}
export type DetachedIssuedWrite = {
	write: IssuedLocalWrite
	identification: Promise<string> | undefined
	local: Promise<unknown> | undefined
}
type NativeReceipt =
	| { kind: 'transaction'; receipt: DetachedTransaction<unknown, unknown> }
	| { kind: 'issuedWrite'; receipt: DetachedIssuedWrite }
/** Exact native resources share the admitted database lifetime; no mutation is replayed. */
const detached = new WeakMap<object, Set<NativeReceipt>>()
function retain(owner: object, receipt: NativeReceipt) {
	const retained = detached.get(owner) ?? new Set()
	retained.add(receipt)
	detached.set(owner, retained)
}
export function retainFinanceTransaction<Transaction, Write>(
	owner: object,
	receipt: DetachedTransaction<Transaction, Write>
) {
	retain(owner, { kind: 'transaction', receipt })
}
export function retainFinanceIssuedWrite(owner: object, receipt: DetachedIssuedWrite) {
	retain(owner, { kind: 'issuedWrite', receipt })
}
