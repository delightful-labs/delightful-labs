import type { InvitationAuthorityReply } from '../contracts/workspace-invitation-authority.js'
import type {
	SharingCommand,
	SharingReply,
	SharingRequest
} from '../contracts/workspace-sharing.js'

function expectedInvitation<Role>(command: SharingCommand<Role>): string | undefined {
	if (command.kind === 'review' || command.kind === 'accept') return command.link.invitationId
	if (command.kind === 'status' && command.original.kind === 'accept')
		return command.original.invitationId
}
function review<Role>(
	command: SharingCommand<Role>,
	value: Extract<InvitationAuthorityReply<Role>, { outcome: 'reviewed' }>['review']
): SharingReply<Role> | undefined {
	if (command.kind !== 'review') return
	return {
		kind: 'reviewed',
		review: {
			target: { workspaceId: value.workspaceId, scopeId: value.scopeId, name: value.subjectName },
			role: value.role,
			expiresAt: value.expiresAt
		}
	}
}
function reconciled<Role>(
	command: SharingCommand<Role>,
	value: Extract<InvitationAuthorityReply<Role>, { outcome: 'reconciled' }>['status']
): SharingReply<Role> | undefined {
	if (command.kind !== 'status') return
	if (value.outcome === 'accepted')
		return { kind: 'accepted', workspaceId: value.workspaceId, membershipId: value.membershipId }
	if (value.outcome === 'unresolved') return { kind: 'unknown' }
	return { kind: 'unavailable', reason: 'denied' }
}

/** Project an already schema-validated invitation reply. Apps own their role/schema
 * validation; this common protocol owns exact intent correlation and interpretation. */
export function projectInvitationAuthorityReply<Role>(
	request: SharingRequest<Role>,
	reply: InvitationAuthorityReply<Role>
): SharingReply<Role> | undefined {
	if (
		reply.operationId !== request.operationId ||
		reply.invitationId !== expectedInvitation(request.command)
	)
		return
	const command = request.command
	if (reply.outcome === 'reviewed') return review(command, reply.review)
	if (reply.outcome === 'reconciled') return reconciled(command, reply.status)
	if (reply.outcome === 'unauthenticated')
		return { kind: 'unavailable', reason: 'sessionUnavailable' }
	if (reply.settlement.kind === 'unknown') return { kind: 'unknown' }
	if (reply.outcome === 'unavailable')
		return { kind: 'unavailable', reason: 'authorityUnavailable' }
	if (reply.settlement.kind !== 'confirmed')
		return { kind: 'unavailable', reason: 'invitationUnavailable' }
	const decision = reply.settlement.decision
	if (decision.outcome !== 'joined' && decision.outcome !== 'alreadyMember')
		return { kind: 'unavailable', reason: 'invitationUnavailable' }
	if (command.kind !== 'accept') return
	return {
		kind: 'accepted',
		workspaceId: command.target.workspaceId,
		membershipId: decision.membershipId
	}
}
