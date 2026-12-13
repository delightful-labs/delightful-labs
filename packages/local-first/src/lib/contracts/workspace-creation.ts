import type { RetainDetachedTransaction } from './transaction-custody.js'
export type { DetachedTransaction } from './transaction-custody.js'
/** Prepared explicit intent. Preserve this identity in the host's durable recovery journal. */
export type WorkspaceCreationIdentity = Readonly<{
	operationId: string
	workspaceId: string
	membershipId: string
}>
export type WorkspaceCreationAttempt<
	Draft,
	Identity extends object = WorkspaceCreationIdentity
> = Identity & Readonly<{ draft: Draft }>
export type WorkspaceCreationAssessment<Receipt = never> =
	| Readonly<{ outcome: 'eligible' }>
	| Readonly<{ outcome: 'observed'; receipt: Receipt }>
	| Readonly<{ outcome: 'blocked'; reason: string }>
export type WorkspaceCreationSettlement<Workspace> =
	| Readonly<{ kind: 'notStarted' }>
	| Readonly<{ kind: 'locallyPersisted'; workspace: Workspace }>
	| Readonly<{ kind: 'authorityAccepted'; workspace: Workspace }>
	| Readonly<{ kind: 'rejected'; error: unknown }>
	| Readonly<{ kind: 'unresolved'; error: unknown }>
export type WorkspaceCreationOutcome<Workspace> =
	| Readonly<{ outcome: 'observed'; receipt: Workspace; settlement: { kind: 'notStarted' } }>
	| Readonly<{
			outcome: 'succeeded'
			settlement: { kind: 'locallyPersisted' | 'authorityAccepted'; workspace: Workspace }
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
			settlement: WorkspaceCreationSettlement<Workspace>
			/** Preserve an already-selected read result through interruption and successful release. */
			observation?: Workspace
	  }>
export type TransactionRollbackEvidence =
	| Readonly<{ kind: 'confirmed' }>
	| Readonly<{ kind: 'unconfirmed'; error: unknown }>
export type WorkspaceCreationResult<
	Draft,
	Workspace,
	Identity extends object = WorkspaceCreationIdentity
> = WorkspaceCreationOutcome<Workspace> &
	Readonly<{
		attempt: WorkspaceCreationAttempt<Draft, Identity>
		rollback?: TransactionRollbackEvidence
	}>
export type WorkspaceCreationEvent = Readonly<{ type: 'CANCEL' | 'SHUTDOWN' }>
type Leaf<Value> = Value | PromiseLike<Value>
/** Each operation is one leaf; business decisions belong in the owning statechart. */
export type WorkspaceCreationTransactionCapability<
	Draft,
	Transaction,
	Records,
	Workspace,
	Write,
	Identity extends object = WorkspaceCreationIdentity
> = Readonly<{
	open: (attempt: WorkspaceCreationAttempt<Draft, Identity>) => Leaf<Transaction>
	/** Retain uncertain native receipts after abrupt teardown or unresolved completion. */
	retainDetached: (
		receipt: Parameters<RetainDetachedTransaction<Transaction, Write>>[0],
		attempt: WorkspaceCreationAttempt<Draft, Identity>
	) => void
	readLocal: (
		transaction: Transaction,
		attempt: WorkspaceCreationAttempt<Draft, Identity>
	) => Leaf<Records>
	assess: (
		records: Records,
		attempt: WorkspaceCreationAttempt<Draft, Identity>
	) => WorkspaceCreationAssessment<Workspace>
	/** Stage against the same records that passed assessment. */
	stage: (
		transaction: Transaction,
		attempt: WorkspaceCreationAttempt<Draft, Identity>,
		records: Records
	) => Leaf<Workspace>
	commit: (transaction: Transaction) => Leaf<Write>
	rollback: (transaction: Transaction) => Leaf<boolean>
	/** Classify explicit native rejection; unknown issue/settlement remains unresolved. */
	isRejected?: (error: unknown) => boolean
	/** Retain uncertain issued writes instead of attempting local rollback. */
	cleanupAfterIssue?: 'retain'
}> &
	(
		| Readonly<{
				/** Confirm local durability; later authority acceptance is a separate observation. */
				persistLocal: (write: Write) => Leaf<void>
				authority?: never
		  }>
		| Readonly<{
				persistLocal?: never
				/** For authority-required operations, retain custody through the actual global receipt. */
				authority: Readonly<{
					confirm: (write: Write) => Leaf<void>
					isRejected: (error: unknown) => boolean
				}>
		  }>
	)
