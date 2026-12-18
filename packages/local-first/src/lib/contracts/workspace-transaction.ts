import type { RetainDetachedTransaction } from './transaction-custody.js'
export type TransactionRollbackEvidence =
	| Readonly<{ kind: 'confirmed' }>
	| Readonly<{ kind: 'unconfirmed'; error: unknown }>
export type { DetachedTransaction } from './transaction-custody.js'
/** Prepared explicit intent. Preserve this identity in the host's durable recovery journal. */
export type WorkspaceTransactionAttempt<Draft> = Readonly<{
	operationId: string
	workspaceId: string
	membershipId: string
	draft: Draft
}>
export type WorkspaceTransactionAssessment =
	| Readonly<{ outcome: 'eligible' }>
	| Readonly<{ outcome: 'blocked'; reason: string }>
export type WorkspaceTransactionSettlement<Workspace, Durability extends string> =
	| Readonly<{ kind: 'notStarted' }>
	| Readonly<{ kind: Durability; workspace: Workspace }>
	| Readonly<{ kind: 'unresolved' | 'rejected'; error: unknown }>
export type WorkspaceTransactionOutcome<Workspace, Durability extends string> =
	| Readonly<{
			outcome: 'succeeded'
			settlement: { kind: Durability; workspace: Workspace }
	  }>
	| Readonly<{ outcome: 'blocked'; reason: string; settlement: { kind: 'notStarted' } }>
	| Readonly<{
			outcome: 'failed'
			error: unknown
			reason?: string
			settlement: { kind: 'notStarted' } | { kind: 'unresolved' | 'rejected'; error: unknown }
	  }>
	| Readonly<{
			outcome: 'cancelled' | 'closed'
			settlement: WorkspaceTransactionSettlement<Workspace, Durability>
	  }>
export type WorkspaceTransactionResult<
	Draft,
	Workspace,
	Durability extends string
> = WorkspaceTransactionOutcome<Workspace, Durability> &
	Readonly<{ attempt: WorkspaceTransactionAttempt<Draft>; rollback?: TransactionRollbackEvidence }>
export type WorkspaceTransactionEvent = Readonly<{ type: 'CANCEL' | 'SHUTDOWN' }>
type Leaf<Value> = Value | PromiseLike<Value>
/** Each operation is one leaf; business decisions belong in the owning statechart. */
export type WorkspaceTransactionCapability<
	Draft,
	Transaction,
	Records,
	Workspace,
	Write,
	Durability extends string
> = Readonly<{
	durability: Durability
	/** Optional host-selected bound for a read that must be rolled back before staging. */
	readTimeoutMs?: number
	/** Load required authority scopes before acquiring a transaction; never mutates data. */
	prepare?: (attempt: WorkspaceTransactionAttempt<Draft>) => Leaf<void>
	open: (attempt: WorkspaceTransactionAttempt<Draft>) => Leaf<Transaction>
	/** Retain uncertain native receipts after abrupt teardown or unresolved completion. */
	retainDetached: (
		receipt: Parameters<RetainDetachedTransaction<Transaction, Write>>[0],
		attempt: WorkspaceTransactionAttempt<Draft>
	) => void
	read: (transaction: Transaction, attempt: WorkspaceTransactionAttempt<Draft>) => Leaf<Records>
	assess: (
		records: Records,
		attempt: WorkspaceTransactionAttempt<Draft>
	) => WorkspaceTransactionAssessment
	stage: (
		transaction: Transaction,
		attempt: WorkspaceTransactionAttempt<Draft>,
		records: Records
	) => Leaf<Workspace>
	commit: (transaction: Transaction) => Leaf<Write>
	/** Confirm precisely the declared durability; never infer authority acceptance from a local write. */
	isRejected?: (error: unknown) => boolean
	cleanupAfterIssue?: 'retain'
	rollback: (transaction: Transaction) => Leaf<boolean>
}> &
	(
		| Readonly<{ persist: (write: Write) => Leaf<void>; authority?: never }>
		| Readonly<{
				persist?: never
				authority: Readonly<{
					confirm: (write: Write) => Leaf<void>
					isRejected: (error: unknown) => boolean
				}>
		  }>
	)
