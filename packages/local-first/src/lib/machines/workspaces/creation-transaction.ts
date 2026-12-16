import { createWorkspaceTransaction } from './transaction.js'
import type { WorkspaceCreationTransactionCapability } from '../../contracts/workspace-creation.js'

/** Creation retains its public contract while sharing transaction custody and interruption. */
export function createWorkspaceCreationTransaction<Draft, Transaction, Records, Workspace, Write>(
	capability: WorkspaceCreationTransactionCapability<Draft, Transaction, Records, Workspace, Write>
) {
	return createWorkspaceTransaction<
		Draft,
		Transaction,
		Records,
		Workspace,
		Write,
		'locallyPersisted'
	>({
		...capability,
		durability: 'locallyPersisted',
		read: capability.readLocal,
		stage: (transaction, attempt) => capability.stage(transaction, attempt),
		persist: capability.persistLocal
	})
}
