import type { ActorInstance, EnqueueObject, Snapshot, SystemRegistry } from 'xstate'
import type {
	WorkspaceCreationAssessment,
	WorkspaceCreationAttempt,
	WorkspaceCreationResult
} from './workspace-creation.js'
import type { RetainDetachedTransaction } from './transaction-custody.js'

/** Preserve existing workspace attempt identity while exposing domain-neutral composition. */
export type TransactionAttempt<Draft> = WorkspaceCreationAttempt<Draft>
export type TransactionAssessment = WorkspaceCreationAssessment
export type DomainTransactionResult<Draft, Receipt> = WorkspaceCreationResult<Draft, Receipt> &
	Readonly<{ observation?: Readonly<{ error: unknown }> }>
export type TransactionPreparedPort = {
	send: (event: { type: 'PREPARED'; assessment: TransactionAssessment }) => void
}
export type TransactionDomainInput<Draft, Resource> = {
	resource: Resource
	attempt: TransactionAttempt<Draft>
	owner: TransactionPreparedPort
}
/** Concrete producers keep their own full child input and event contracts. */
export type TransactionChildSpawner = EnqueueObject<never, never, SystemRegistry, {}>['spawn']
/** STAGED is private self-coordination; the transaction owner commands only STAGE. */
export type TransactionDomainChild<Receipt> = ActorInstance<Snapshot<Receipt>, { type: 'STAGE' }>
export type TransactionDomainSpawner<
	Draft,
	Resource,
	Receipt,
	Child extends TransactionDomainChild<Receipt> = TransactionDomainChild<Receipt>
> = (spawn: TransactionChildSpawner, input: TransactionDomainInput<Draft, Resource>) => Child
export type DomainTransactionLifecycle<Resource, Write> = {
	retainDetached: RetainDetachedTransaction<Resource, Write>
	open: () => Resource | PromiseLike<Resource>
	/** Retain issued native work when this backend cannot safely roll it back. */
	cleanupAfterIssue?: 'retain'
	commit: (resource: Resource) => Write | PromiseLike<Write>
	persistLocal: (write: Write) => void | PromiseLike<void>
	rollback: (resource: Resource) => boolean | PromiseLike<boolean>
	isRejected?: (error: unknown) => boolean
}

/** Optional forwarding for domain charts with explicit interruption/drain states. */
export type TransactionWriteObservation = {
	settlement: { kind: 'locallyPersisted' } | { kind: 'unresolved'; error: unknown }
	tracking: { kind: 'tracked' } | { kind: 'failed'; error: unknown }
}
export type TransactionWriteObserverChild = ActorInstance<
	Snapshot<TransactionWriteObservation>,
	{ type: 'CANCEL' | 'SHUTDOWN' }
>
export type TransactionWriteObserverSpawner<Draft, Write, Receipt = unknown> = (
	spawn: TransactionChildSpawner,
	input: { attempt: TransactionAttempt<Draft>; write: Write; receipt: Receipt }
) => TransactionWriteObserverChild
export type DomainTransactionOptions<Child, Draft = unknown, Write = unknown, Receipt = unknown> = {
	interruptDomain?: (child: Child, event: { type: 'CANCEL' | 'SHUTDOWN' }) => void
	observeWrite?: TransactionWriteObserverSpawner<Draft, Write, Receipt>
}
