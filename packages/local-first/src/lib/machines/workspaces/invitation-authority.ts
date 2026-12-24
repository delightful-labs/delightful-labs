export { createWorkspaceAdministrationMachine } from './workspace-administration.js'
import type { ActorInstance, Snapshot } from 'xstate'
import {
	createAuthorityOperation,
	authoritySettlement,
	type AuthorityOperationDraft
} from './authority-operation.js'
import {
	createInvitationDomain,
	type InvitationOperationRequest,
	type InvitationReceipt
} from './invitation-domain.js'
import type { WorkspaceCreationResult } from '../../contracts/workspace-creation.js'
import type {
	InvitationAuthorityCapability,
	InvitationAuthorityIdentity,
	InvitationAuthorityResult,
	InvitationAuthoritySettlement
} from '../../contracts/workspace-invitation-authority.js'

/** Invitation decisions compose into the same admission and transaction owners
 * as administration. No acquisition, rollback or commit lifecycle is duplicated. */
export function createInvitationAuthorityMachine<
	Credentials,
	Transaction,
	Write,
	Role,
	Policy = undefined
>(capability: InvitationAuthorityCapability<Credentials, Transaction, Write, Role, Policy>) {
	type Request = InvitationOperationRequest
	type Identity = InvitationAuthorityIdentity
	type Receipt = InvitationReceipt<Role>
	type Result = InvitationAuthorityResult<Transaction, Write, Role>
	type Draft = AuthorityOperationDraft<Request, Transaction, Write>
	type Completion = WorkspaceCreationResult<Draft, Receipt, Identity>
	const domain = createInvitationDomain(capability)
	type Child = ActorInstance<Snapshot<Receipt>, { type: 'STAGE' | 'CANCEL' | 'SHUTDOWN' }>
	function settlement(output: Completion): InvitationAuthoritySettlement<Transaction, Write> {
		if (
			output.settlement.kind === 'authorityAccepted' &&
			output.settlement.workspace.outcome === 'completed'
		)
			return output.settlement.workspace.settlement
		if (
			(output.outcome === 'closed' || output.outcome === 'cancelled') &&
			output.observation?.outcome === 'completed'
		)
			return output.observation.settlement
		if (authoritySettlement(output) === 'notStarted') return { kind: 'notStarted' }
		return { kind: 'unknown' }
	}
	function complete(output: Completion): Result {
		const identity = {
			operationId: output.attempt.operationId,
			invitationId: output.attempt.invitationId
		}
		if (output.outcome === 'observed') return output.receipt
		if (output.outcome === 'succeeded' && output.settlement.kind === 'authorityAccepted')
			return output.settlement.workspace
		if (output.outcome === 'cancelled' || output.outcome === 'closed')
			return { ...identity, outcome: output.outcome, settlement: settlement(output) }
		return {
			...identity,
			outcome: 'failed',
			settlement:
				authoritySettlement(output) === 'notStarted' ? { kind: 'notStarted' } : { kind: 'unknown' }
		}
	}
	return createAuthorityOperation<
		Credentials,
		Request,
		Identity,
		Transaction,
		Write,
		Receipt,
		Result,
		never,
		Child
	>({
		identity: (request) => ({
			operationId: request.operationId,
			invitationId: request.invitationId
		}),
		capture: (request) => ({ ...request }),
		valid: (identity, request) =>
			Boolean(
				identity.operationId.trim() &&
				identity.invitationId.trim() &&
				(('kind' in request && request.kind === 'status') ||
					('code' in request && request.code.trim()))
			),
		admit: capability.admit,
		spawnDomain: (spawn, input) => spawn(domain, { input }),
		interruptDomain: (child, event) => child.send(event),
		transaction: { ...capability, isRejected: capability.isRejected ?? (() => false) },
		complete,
		refuse: (identity, outcome): Result => ({
			...identity,
			outcome,
			settlement: { kind: 'notStarted' }
		}),
		unconfirmed: (identity, outcome): Result => ({
			...identity,
			outcome,
			settlement: { kind: 'unknown' }
		})
	})
}
