import type { TransactionIdentity } from '../../contracts/domain-transaction.js'
import { createWorkspaceTransactionOperation } from './transaction.js'
import type { TrackedWorkspaceTransactionCapability } from '../../contracts/workspace-transaction.js'
import type {
	WorkspaceCreationIdentity,
	WorkspaceCreationTransactionCapability
} from '../../contracts/workspace-creation.js'

type Durability = 'locallyPersisted' | 'authorityAccepted'
type TrackedCapability<Draft, Transaction, Records, Receipt, Write, Identity extends object> = Omit<
	TrackedWorkspaceTransactionCapability<
		Draft,
		Transaction,
		Records,
		Receipt,
		Write,
		Durability,
		Identity
	>,
	'durability' | 'read' | 'persist' | 'authority'
> & {
	readLocal: TrackedWorkspaceTransactionCapability<
		Draft,
		Transaction,
		Records,
		Receipt,
		Write,
		Durability,
		Identity
	>['read']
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

/** Creation and domain transactions share custody, assessment, interruption and settlement. */
export function createTransactionOperation<
	Draft,
	Transaction,
	Records,
	Receipt,
	Write,
	Identity extends object = WorkspaceCreationIdentity
>(capability: TrackedCapability<Draft, Transaction, Records, Receipt, Write, Identity>) {
	const { persistLocal, authority, readLocal, ...common } = capability
	return createWorkspaceTransactionOperation<
		Draft,
		Transaction,
		Records,
		Receipt,
		Write,
		Durability,
		Identity
	>({
		...common,
		durability: authority ? 'authorityAccepted' : 'locallyPersisted',
		read: readLocal,
		...(authority ? { authority } : { persist: persistLocal })
	})
}

/** Preserve the established native callback API through the same transaction owner. */
export function createTransaction<
	Draft,
	Transaction,
	Records,
	Receipt,
	Write,
	Identity extends TransactionIdentity = TransactionIdentity
>(
	capability: WorkspaceCreationTransactionCapability<
		Draft,
		Transaction,
		Records,
		Receipt,
		Write,
		Identity
	>
) {
	return createTransactionOperation<Draft, Transaction, Records, Receipt, Write, Identity>({
		...capability,
		readLocal: (transaction, attempt, call) =>
			call(() => capability.readLocal(transaction, attempt)),
		stage: (transaction, attempt, records, call) =>
			call(() => capability.stage(transaction, attempt, records))
	})
}

/** Workspace creation keeps its explicit journal identity; ordinary operations do not fabricate one. */
export function createWorkspaceCreationTransaction<Draft, Transaction, Records, Receipt, Write>(
	capability: WorkspaceCreationTransactionCapability<Draft, Transaction, Records, Receipt, Write>
) {
	return createTransaction<Draft, Transaction, Records, Receipt, Write, WorkspaceCreationIdentity>(
		capability
	)
}
