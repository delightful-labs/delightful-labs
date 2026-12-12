import type {
	SharingReply,
	SharingRequest
} from 'delightful-local-first/workspace/sharing/contracts'
import {
	captureInvitationSecret,
	readInvitationSecret
} from 'delightful-local-first/workspace/sharing/secrets'
import { requestAuthority } from 'delightful-local-first/workspace/invitations/client'
import type { AccountSharingBundle } from '../../validation/accounts.js'
import {
	financeSharingHttpReply,
	type FinanceSharingHttpRequest
} from '../../validation/account-sharing.js'

type Request = SharingRequest<AccountSharingBundle>
/** Selected native transport projection only. No membership or permission policy is enforced here. */
export function financeSharingRequest(request: Request): FinanceSharingHttpRequest {
	const { operationId, command } = request
	if (command.kind === 'review' || command.kind === 'accept')
		return {
			kind: command.kind,
			operationId,
			invitationId: command.link.invitationId,
			code: readInvitationSecret(command.link.secret)
		}
	if (command.kind === 'issue')
		return {
			kind: 'issueOffer',
			operationId,
			workspaceId: command.target.workspaceId,
			accountId: command.target.scopeId,
			bundle: command.role
		}
	if (command.kind === 'remove')
		return {
			kind: 'revokeAccount',
			operationId,
			workspaceId: command.target.workspaceId,
			accountId: command.target.scopeId,
			subjectId: command.subjectId
		}
	if (command.kind === 'leave')
		return { kind: 'leaveWorkspace', operationId, workspaceId: command.workspaceId }
	const original = command.original
	if (original.kind === 'accept')
		return { kind: 'acceptanceStatus', operationId, invitationId: original.invitationId }
	return {
		kind: 'status',
		operationId,
		workspaceId: original.kind === 'leave' ? original.workspaceId : original.target.workspaceId
	}
}
/** Schema, intent and operation correlation precede outcome projection or secret capture. */
export function parseFinanceSharingReply(
	request: Request,
	body: unknown
): SharingReply<AccountSharingBundle> | undefined {
	const parsed = financeSharingHttpReply.safeParse(body)
	if (!parsed.success || parsed.data.operationId !== request.operationId) return
	const reply = parsed.data,
		command = request.command
	const invitationId =
		command.kind === 'review' || command.kind === 'accept'
			? command.link.invitationId
			: command.kind === 'status' && command.original.kind === 'accept'
				? command.original.invitationId
				: undefined
	if (invitationId !== undefined) {
		if (!('invitationId' in reply) || reply.invitationId !== invitationId) return
		if (reply.outcome === 'reviewed')
			return command.kind === 'review'
				? {
						kind: 'reviewed',
						review: {
							target: {
								workspaceId: reply.review.workspaceId,
								scopeId: reply.review.scopeId,
								name: reply.review.subjectName
							},
							role: reply.review.role,
							expiresAt: reply.review.expiresAt
						}
					}
				: undefined
		if (reply.outcome === 'reconciled') {
			if (command.kind !== 'status') return
			if (reply.status.outcome === 'accepted')
				return {
					kind: 'accepted',
					workspaceId: reply.status.workspaceId,
					membershipId: reply.status.membershipId
				}
			return reply.status.outcome === 'unresolved'
				? { kind: 'unknown' }
				: { kind: 'unavailable', reason: 'denied' }
		}
		if (reply.outcome === 'unauthenticated')
			return { kind: 'unavailable', reason: 'sessionUnavailable' }
		if (reply.settlement.kind === 'unknown') return { kind: 'unknown' }
		if (reply.outcome === 'unavailable')
			return { kind: 'unavailable', reason: 'authorityUnavailable' }
		if (reply.settlement.kind === 'confirmed') {
			const decision = reply.settlement.decision
			if (decision.outcome === 'joined' || decision.outcome === 'alreadyMember')
				return command.kind === 'accept'
					? {
							kind: 'accepted',
							workspaceId: command.target.workspaceId,
							membershipId: decision.membershipId
						}
					: undefined
		}
		return { kind: 'unavailable', reason: 'invitationUnavailable' }
	}
	if ('invitationId' in reply) return
	const expectedWorkspaceId =
		command.kind === 'leave'
			? command.workspaceId
			: command.kind === 'issue' || command.kind === 'remove'
				? command.target.workspaceId
				: command.kind === 'status' && command.original.kind !== 'accept'
					? command.original.kind === 'leave'
						? command.original.workspaceId
						: command.original.target.workspaceId
					: undefined
	if (reply.workspaceId !== expectedWorkspaceId) return
	if (reply.outcome === 'unauthenticated')
		return { kind: 'unavailable', reason: 'sessionUnavailable' }
	if (reply.outcome === 'unavailable')
		return { kind: 'unavailable', reason: 'authorityUnavailable' }
	if (reply.outcome === 'completed') {
		if (reply.receipt.outcome === 'issued')
			return command.kind === 'issue'
				? {
						kind: 'issued',
						link: {
							invitationId: reply.receipt.invitationId,
							secret: captureInvitationSecret(reply.receipt.code)
						},
						expiresAt: reply.receipt.expiresAt
					}
				: undefined
		if (reply.receipt.outcome === 'unresolved' || command.kind === 'issue')
			return { kind: 'unknown' }
		return { kind: 'applied' }
	}
	return reply.settlement === 'unknown' || reply.settlement === 'confirmed'
		? { kind: 'unknown' }
		: { kind: 'unavailable', reason: 'denied' }
}
/** One shared authenticated HTTP exchange. Normal local reads/writes never call it. */
export function requestFinanceSharing(request: Request) {
	return requestAuthority(
		{
			endpoint: '/api/account-sharing',
			accountId: request.scope.identityId,
			body: financeSharingRequest(request)
		},
		(body) => parseFinanceSharingReply(request, body)
	)
}
