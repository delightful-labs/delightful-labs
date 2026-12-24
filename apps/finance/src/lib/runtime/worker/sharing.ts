import type {
	SharingReply,
	SharingRequest,
	SharingIntent
} from 'delightful-local-first/workspace/sharing/contracts'
import {
	captureInvitationSecret,
	readInvitationSecret
} from 'delightful-local-first/workspace/sharing/secrets'
import {
	requestAuthority,
	projectInvitationAuthorityReply
} from 'delightful-local-first/workspace/invitations/client'
import type { AccountSharingBundle } from '../../validation/accounts.js'
import {
	financeSharingHttpReply,
	type FinanceSharingHttpRequest,
	type FinanceSharingHttpReply,
	type FinanceSharingAdministrationReceipt
} from '../../validation/account-sharing.js'

type Request = SharingRequest<AccountSharingBundle>
type Command = Request['command']
type Reply = SharingReply<AccountSharingBundle>
type AdministrationReply = Extract<FinanceSharingHttpReply, { workspaceId: string }>
type WorkspaceIntent = Exclude<SharingIntent<AccountSharingBundle>, { kind: 'accept' }>

function workspaceForIntent(intent: WorkspaceIntent): string {
	if (intent.kind === 'leave') return intent.workspaceId
	return intent.target.workspaceId
}
function expectedWorkspace(command: Command): string | undefined {
	const intent = command.kind === 'status' ? command.original : command
	if (intent.kind === 'issue' || intent.kind === 'remove' || intent.kind === 'leave')
		return workspaceForIntent(intent)
}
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
		workspaceId: workspaceForIntent(original)
	}
}
/** Schema and exact request identity are checked before projecting an outcome or capturing a secret. */
export function parseFinanceSharingReply(request: Request, body: unknown): Reply | undefined {
	const parsed = financeSharingHttpReply.safeParse(body)
	if (!parsed.success || parsed.data.operationId !== request.operationId) return
	const reply = parsed.data
	if ('invitationId' in reply) return projectInvitationAuthorityReply(request, reply)
	if (reply.workspaceId !== expectedWorkspace(request.command)) return
	return projectAdministrationReply(request.command, reply)
}

function projectAdministrationReceipt(
	command: Command,
	receipt: FinanceSharingAdministrationReceipt
): Reply | undefined {
	if (receipt.outcome === 'issued') {
		if (command.kind !== 'issue') return
		return {
			kind: 'issued',
			link: { invitationId: receipt.invitationId, secret: captureInvitationSecret(receipt.code) },
			expiresAt: receipt.expiresAt
		}
	}
	if (receipt.outcome === 'unresolved' || command.kind === 'issue') return { kind: 'unknown' }
	return { kind: 'applied' }
}
function projectAdministrationReply(
	command: Command,
	reply: AdministrationReply
): Reply | undefined {
	if (reply.outcome === 'unauthenticated')
		return { kind: 'unavailable', reason: 'sessionUnavailable' }
	if (reply.outcome === 'unavailable')
		return { kind: 'unavailable', reason: 'authorityUnavailable' }
	if (reply.outcome === 'completed') return projectAdministrationReceipt(command, reply.receipt)
	if (reply.settlement === 'unknown' || reply.settlement === 'confirmed') return { kind: 'unknown' }
	return { kind: 'unavailable', reason: 'denied' }
}
/** One shared authenticated HTTP exchange. Normal local reads/writes never call it. */
export function requestFinanceSharing(request: Request, deviceAccountProof: string | null = null) {
	return requestAuthority(
		{
			endpoint: '/api/account-sharing',
			accountId: request.scope.identityId,
			deviceAccountProof,
			body: financeSharingRequest(request)
		},
		(body) => parseFinanceSharingReply(request, body)
	)
}
