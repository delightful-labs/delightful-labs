import type {
	WorkspaceTransactionIdentity,
	WorkspaceTransactionAttempt,
	WorkspaceTransactionAssessment,
	WorkspaceTransactionSettlement,
	WorkspaceTransactionOutcome,
	WorkspaceTransactionResult,
	WorkspaceTransactionEvent
} from './workspace-transaction.js'
import type { RetainDetachedTransaction } from './transaction-custody.js'
export type { TransactionRollbackEvidence } from './workspace-transaction.js'
export type { DetachedTransaction } from './transaction-custody.js'

export type WorkspaceCreationIdentity = WorkspaceTransactionIdentity
export type WorkspaceCreationAttempt<
	Draft,
	Identity extends object = WorkspaceCreationIdentity
> = WorkspaceTransactionAttempt<Draft, Identity>
export type WorkspaceCreationAssessment<Receipt = never> = WorkspaceTransactionAssessment<Receipt>
export type WorkspaceCreationSettlement<Workspace> = WorkspaceTransactionSettlement<
	Workspace,
	'locallyPersisted' | 'authorityAccepted'
>
export type WorkspaceCreationOutcome<Workspace> = WorkspaceTransactionOutcome<
	Workspace,
	'locallyPersisted' | 'authorityAccepted'
>
export type WorkspaceCreationResult<
	Draft,
	Workspace,
	Identity extends object = WorkspaceCreationIdentity
> = WorkspaceTransactionResult<Draft, Workspace, 'locallyPersisted' | 'authorityAccepted', Identity>
export type WorkspaceCreationEvent = WorkspaceTransactionEvent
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
