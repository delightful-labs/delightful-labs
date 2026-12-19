import type { ActorInstance, EnqueueObject, Snapshot, SystemRegistry } from 'xstate'
import type {
	WorkspaceCreationAssessment,
	WorkspaceCreationAttempt,
	WorkspaceCreationResult
} from './workspace-creation.js'
import type { RetainDetachedTransaction, NativeTransactionCall } from './transaction-custody.js'

export type TransactionIdentity = Readonly<{ operationId: string }>

export type { NativeTransactionCall } from './transaction-custody.js'

/** Preserve existing workspace attempt identity while exposing domain-neutral composition. */
export type TransactionAttempt<
	Draft,
	Identity extends object = TransactionIdentity
> = WorkspaceCreationAttempt<Draft, Identity>
export type TransactionAssessment<Receipt = never> = WorkspaceCreationAssessment<Receipt>
export type DomainTransactionResult<
	Draft,
	Receipt,
	Identity extends object = TransactionIdentity
> = WorkspaceCreationResult<Draft, Receipt, Identity>
export type TransactionPreparedPort<Receipt = never> = {
	send: (event: { type: 'PREPARED'; assessment: TransactionAssessment<Receipt> }) => void
}
export type TransactionDomainInput<
	Draft,
	Resource,
	Receipt = never,
	Identity extends object = TransactionIdentity
> = {
	resource: Resource
	/** Native receipts remain drainable when their actor is stopped. */
	call: NativeTransactionCall
	attempt: TransactionAttempt<Draft, Identity>
	owner: TransactionPreparedPort<Receipt>
}
/** Concrete producers keep their own full child input and event contracts. */
export type TransactionChildSpawner = EnqueueObject<never, never, SystemRegistry, {}>['spawn']
/** STAGED is private self-coordination; the transaction owner commands only STAGE. */
export type TransactionDomainChild<Receipt> = ActorInstance<Snapshot<Receipt>, { type: 'STAGE' }>
export type TransactionDomainSpawner<
	Draft,
	Resource,
	Receipt,
	Child extends TransactionDomainChild<Receipt> = TransactionDomainChild<Receipt>,
	Identity extends object = TransactionIdentity
> = (
	spawn: TransactionChildSpawner,
	input: TransactionDomainInput<Draft, Resource, Receipt, Identity>
) => Child
export type DomainTransactionLifecycle<
	Resource,
	Write,
	Draft = unknown,
	Identity extends object = TransactionIdentity
> = {
	retainDetached: (
		custody: Parameters<RetainDetachedTransaction<Resource, Write>>[0],
		attempt: TransactionAttempt<Draft, Identity>
	) => void
	open: (attempt: TransactionAttempt<Draft, Identity>) => Resource | PromiseLike<Resource>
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
