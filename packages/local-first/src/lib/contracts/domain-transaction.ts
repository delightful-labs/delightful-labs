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
export type DomainTransactionResult<Draft, Receipt> = WorkspaceCreationResult<Draft, Receipt>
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
export type DomainTransactionLifecycle<Resource, Write, Draft = unknown> = {
	retainDetached: (
		custody: Parameters<RetainDetachedTransaction<Resource, Write>>[0],
		attempt: TransactionAttempt<Draft>
	) => void
	open: (attempt: TransactionAttempt<Draft>) => Resource | PromiseLike<Resource>
	commit: (resource: Resource) => Write | PromiseLike<Write>
	rollback: (resource: Resource) => boolean | PromiseLike<boolean>
	isRejected?: (error: unknown) => boolean
	/** Retain uncertain issued writes instead of attempting local rollback. */
	cleanupAfterIssue?: 'retain'
} & (
	| { persistLocal: (write: Write) => void | PromiseLike<void>; authority?: never }
	| {
			persistLocal?: never
			authority: {
				confirm: (write: Write) => void | PromiseLike<void>
				isRejected: (error: unknown) => boolean
			}
	  }
)

/** Optional forwarding for domain charts with explicit interruption/drain states. */
export type DomainTransactionOptions<Child> = {
	interruptDomain?: (child: Child, event: { type: 'CANCEL' | 'SHUTDOWN' }) => void
}
