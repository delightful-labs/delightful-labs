import type { NativeTransactionCall } from './transaction-custody.js'
import type { RetainDetachedTransaction } from './transaction-custody.js'
export type TransactionRollbackEvidence =
	| Readonly<{ kind: 'confirmed' }>
	| Readonly<{ kind: 'unconfirmed'; error: unknown }>
export type { DetachedTransaction } from './transaction-custody.js'
/** Prepared explicit intent. Preserve this identity in the host's durable recovery journal. */
export type WorkspaceTransactionIdentity = Readonly<{
	operationId: string
	workspaceId: string
	membershipId: string
}>
export type WorkspaceTransactionAttempt<
	Draft,
	Identity extends object = WorkspaceTransactionIdentity
> = Identity & Readonly<{ draft: Draft }>
export type WorkspaceTransactionAssessment<Receipt = never> =
	| Readonly<{ outcome: 'eligible' }>
	| Readonly<{ outcome: 'observed'; receipt: Receipt }>
	| Readonly<{ outcome: 'blocked'; reason: string }>
export type WorkspaceTransactionSettlement<Workspace, Durability extends string> =
	| Readonly<{ kind: 'notStarted' }>
	| Readonly<{ kind: Durability; workspace: Workspace }>
	| Readonly<{ kind: 'unresolved' | 'rejected'; error: unknown }>
export type WorkspaceTransactionOutcome<Workspace, Durability extends string> =
	| Readonly<{ outcome: 'observed'; receipt: Workspace; settlement: { kind: 'notStarted' } }>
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
			/** Retain a completed read through cancellation and successful release. */
			observation?: Workspace
	  }>
export type WorkspaceTransactionResult<
	Draft,
	Workspace,
	Durability extends string,
	Identity extends object = WorkspaceTransactionIdentity
> = WorkspaceTransactionOutcome<Workspace, Durability> &
	Readonly<{
		attempt: WorkspaceTransactionAttempt<Draft, Identity>
		rollback?: TransactionRollbackEvidence
	}>
export type WorkspaceTransactionEvent = Readonly<{ type: 'CANCEL' | 'SHUTDOWN' }>
type Leaf<Value> = Value | PromiseLike<Value>
/** Each operation is one leaf; business decisions belong in the owning statechart. */
export type WorkspaceTransactionCapability<
	Draft,
	Transaction,
	Records,
	Workspace,
	Write,
	Durability extends string,
	Identity extends object = WorkspaceTransactionIdentity
> = Readonly<{
	durability: Durability
	/** Optional host-selected bound for a read that must be rolled back before staging. */
	readTimeoutMs?: number
	/** Load required authority scopes before acquiring a transaction; never mutates data. */
	prepare?: (attempt: WorkspaceTransactionAttempt<Draft, Identity>) => Leaf<void>
	open: (attempt: WorkspaceTransactionAttempt<Draft, Identity>) => Leaf<Transaction>
	/** Retain uncertain native receipts after abrupt teardown or unresolved completion. */
	retainDetached: (
		receipt: Parameters<RetainDetachedTransaction<Transaction, Write>>[0],
		attempt: WorkspaceTransactionAttempt<Draft, Identity>
	) => void
	read: (
		transaction: Transaction,
		attempt: WorkspaceTransactionAttempt<Draft, Identity>
	) => Leaf<Records>
	assess: (
		records: Records,
		attempt: WorkspaceTransactionAttempt<Draft, Identity>
	) => WorkspaceTransactionAssessment<Workspace>
	stage: (
		transaction: Transaction,
		attempt: WorkspaceTransactionAttempt<Draft, Identity>,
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

/** Domain charts track each native read/stage operation inside their child workflow. */
export type TrackedWorkspaceTransactionCapability<
	Draft,
	Transaction,
	Records,
	Workspace,
	Write,
	Durability extends string,
	Identity extends object = WorkspaceTransactionIdentity
> = Omit<
	WorkspaceTransactionCapability<
		Draft,
		Transaction,
		Records,
		Workspace,
		Write,
		Durability,
		Identity
	>,
	'read' | 'stage' | 'persist' | 'authority'
> & {
	read: (
		transaction: Transaction,
		attempt: WorkspaceTransactionAttempt<Draft, Identity>,
		call: NativeTransactionCall
	) => Leaf<Records>
	stage: (
		transaction: Transaction,
		attempt: WorkspaceTransactionAttempt<Draft, Identity>,
		records: Records,
		call: NativeTransactionCall
	) => Leaf<Workspace>
} & (
		| Readonly<{ persist: (write: Write) => Leaf<void>; authority?: never }>
		| Readonly<{
				persist?: never
				authority: Readonly<{
					confirm: (write: Write) => Leaf<void>
					isRejected: (error: unknown) => boolean
				}>
		  }>
	)
