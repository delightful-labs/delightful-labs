import { createAuthorityOperation, authoritySettlement } from './authority-operation.js'
import { createAdministrationDomain, type AdministrationDraft } from './administration-domain.js'
import type {
	WorkspaceAdministrationCapability,
	WorkspaceAdministrationIdentity,
	WorkspaceAdministrationResult
} from '../../contracts/workspace-invitation-authority.js'
import type { WorkspaceCreationResult } from '../../contracts/workspace-creation.js'

/** App preparation and policy bind to the same admitted authority-operation owner
 * used by invitations. Native transaction lifetimes are never reimplemented here. */
export function createWorkspaceAdministrationMachine<
	Credentials,
	Request extends WorkspaceAdministrationIdentity,
	Transaction,
	Records,
	Receipt,
	Write,
	Plan = Records,
	Preparation = never
>(
	capability: WorkspaceAdministrationCapability<
		Credentials,
		Request,
		Transaction,
		Records,
		Receipt,
		Write,
		Plan,
		Preparation
	>
) {
	type Draft = AdministrationDraft<Request, Transaction, Write, Preparation>
	type Result = WorkspaceAdministrationResult<Receipt>
	const domain = createAdministrationDomain(capability)
	function completion(
		output: WorkspaceCreationResult<Draft, Receipt, WorkspaceAdministrationIdentity>
	): Result {
		const identity = {
			operationId: output.attempt.operationId,
			workspaceId: output.attempt.workspaceId
		}
		const settlement = authoritySettlement(output)
		if (output.outcome === 'observed')
			return {
				...identity,
				outcome: 'completed',
				settlement: 'notStarted',
				receipt: output.receipt
			}
		if (output.outcome === 'succeeded' && output.settlement.kind === 'authorityAccepted')
			return {
				...identity,
				outcome: 'completed',
				settlement: 'confirmed',
				receipt: output.settlement.workspace
			}
		if (output.outcome === 'cancelled' || output.outcome === 'closed')
			return { ...identity, outcome: output.outcome, settlement }
		if (output.outcome === 'blocked' && settlement === 'notStarted')
			return { ...identity, outcome: 'denied', settlement: 'notStarted' }
		return { ...identity, outcome: 'failed', settlement }
	}
	return createAuthorityOperation({
		identity: (request: Request): WorkspaceAdministrationIdentity => ({
			operationId: request.operationId,
			workspaceId: request.workspaceId
		}),
		capture: (request) => ({ ...request }),
		valid: (identity) => Boolean(identity.operationId.trim() && identity.workspaceId.trim()),
		admit: capability.admit,
		...(capability.preparation ? { preparation: capability.preparation } : {}),
		spawnDomain: (spawn, input) => spawn(domain, { input }),
		transaction: capability,
		complete: completion,
		refuse: (identity, outcome): Result => ({ ...identity, outcome, settlement: 'notStarted' }),
		unconfirmed: (identity, outcome): Result => ({ ...identity, outcome, settlement: 'unknown' })
	})
}
