import { createWorkspaceTransaction } from './transaction.js'
import type { WorkspaceCreationTransactionCapability } from '../../contracts/workspace-creation.js'

/** Creation preserves its public contract while sharing transaction custody and interruption. */
export function createWorkspaceCreationTransaction<Draft, Transaction, Records, Workspace, Write>(
	capability: WorkspaceCreationTransactionCapability<Draft, Transaction, Records, Workspace, Write>
) {
	const { persistLocal, authority, ...common } = capability
	return createWorkspaceTransaction<
		Draft,
		Transaction,
		Records,
		Workspace,
		Write,
		'locallyPersisted' | 'authorityAccepted'
	>({
		...common,
		durability: authority ? 'authorityAccepted' : 'locallyPersisted',
		read: capability.readLocal,
		...(authority ? { authority } : { persist: persistLocal })
	})
}
