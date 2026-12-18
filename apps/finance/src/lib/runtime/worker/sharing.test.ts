import { describe, expect, it } from 'vitest'
import type { SharingRequest } from 'delightful-local-first/workspace/sharing/contracts'
import {
	captureInvitationSecret,
	readInvitationSecret
} from 'delightful-local-first/workspace/sharing/secrets'
import type { AccountSharingBundle } from '../../validation/accounts.js'
import { financeSharingRequest, parseFinanceSharingReply } from './sharing.js'

const operationId = crypto.randomUUID(),
	workspaceId = crypto.randomUUID(),
	accountId = crypto.randomUUID(),
	invitationId = crypto.randomUUID(),
	membershipId = crypto.randomUUID()
const scope = { binding: {}, identityId: crypto.randomUUID(), generation: 1, authenticated: true }
const target = { workspaceId, scopeId: accountId, name: 'Test account' }
const issue: SharingRequest<AccountSharingBundle> = {
	operationId,
	scope,
	command: { kind: 'issue', target, role: 'collaboratorWithSettings' }
}
const issued = {
	operationId,
	workspaceId,
	outcome: 'completed',
	settlement: 'confirmed',
	receipt: { outcome: 'issued', invitationId, code: 'a'.repeat(43), expiresAt: 100 }
}
function review() {
	const secret = captureInvitationSecret('a'.repeat(43))
	return {
		request: {
			operationId,
			scope,
			command: { kind: 'review', link: { invitationId, secret } }
		} satisfies SharingRequest<AccountSharingBundle>,
		secret
	}
}
describe('Finance sharing transport binding', () => {
	it('preserves the explicit fixed bundle when creating an offer', () => {
		expect(financeSharingRequest(issue)).toEqual({
			operationId,
			workspaceId,
			accountId,
			kind: 'issueOffer',
			bundle: 'collaboratorWithSettings'
		})
		const reply = parseFinanceSharingReply(issue, issued)
		if (reply?.kind !== 'issued') throw new Error('Missing issued link')
		try {
			expect(readInvitationSecret(reply.link.secret)).toBe('a'.repeat(43))
			expect(JSON.stringify(reply)).not.toContain('a'.repeat(43))
		} finally {
			reply.link.secret.release()
		}
	})
	it.each([
		{ ...issued, operationId: crypto.randomUUID() },
		{ ...issued, workspaceId: crypto.randomUUID() },
		{ ...issued, nativeReceipt: { private: true } },
		{ ...issued, receipt: { ...issued.receipt, private: true } }
	])('rejects mismatched or private response fields before capturing a secret', (body) => {
		expect(parseFinanceSharingReply(issue, body)).toBeUndefined()
	})
	it('does not treat an unsolicited acceptance as read-only review', () => {
		const f = review()
		try {
			expect(
				parseFinanceSharingReply(f.request, {
					operationId,
					invitationId,
					outcome: 'completed',
					settlement: { kind: 'confirmed', decision: { outcome: 'joined', membershipId } }
				})
			).toBeUndefined()
		} finally {
			f.secret.release()
		}
	})
	it('validates review identity, scope and the native fixed bundle', () => {
		const f = review()
		const body = {
			operationId,
			invitationId,
			outcome: 'reviewed',
			settlement: { kind: 'notStarted' },
			review: {
				workspaceId,
				scopeId: accountId,
				subjectName: target.name,
				role: 'collaborator',
				expiresAt: 100
			}
		}
		try {
			expect(parseFinanceSharingReply(f.request, body)).toEqual({
				kind: 'reviewed',
				review: { target, role: 'collaborator', expiresAt: 100 }
			})
			expect(
				parseFinanceSharingReply(f.request, { ...body, invitationId: crypto.randomUUID() })
			).toBeUndefined()
			expect(
				parseFinanceSharingReply(f.request, { ...body, review: { ...body.review, role: 'reader' } })
			).toBeUndefined()
		} finally {
			f.secret.release()
		}
	})
	it('checks status using the original non-secret identity instead of resubmitting a code', () => {
		const request: SharingRequest<AccountSharingBundle> = {
			operationId,
			scope,
			command: { kind: 'status', original: { kind: 'accept', invitationId } }
		}
		expect(financeSharingRequest(request)).toEqual({
			kind: 'acceptanceStatus',
			operationId,
			invitationId
		})
		expect(
			parseFinanceSharingReply(request, {
				operationId,
				invitationId,
				outcome: 'reconciled',
				settlement: { kind: 'notStarted' },
				status: { outcome: 'accepted', workspaceId, membershipId }
			})
		).toEqual({ kind: 'accepted', workspaceId, membershipId })
		expect(
			parseFinanceSharingReply(request, {
				operationId,
				invitationId,
				outcome: 'reconciled',
				settlement: { kind: 'notStarted' },
				status: { outcome: 'accessEnded' }
			})
		).toEqual({ kind: 'unavailable', reason: 'denied' })
	})
	it('keeps uncertain issuance and unresolved status unknown without generating another offer', () => {
		if (issue.command.kind !== 'issue') throw new Error('Missing issuance intent')
		const request: SharingRequest<AccountSharingBundle> = {
			operationId,
			scope,
			command: { kind: 'status', original: issue.command }
		}
		expect(financeSharingRequest(request)).toEqual({ kind: 'status', operationId, workspaceId })
		expect(
			parseFinanceSharingReply(request, {
				operationId,
				workspaceId,
				outcome: 'completed',
				settlement: 'confirmed',
				receipt: { outcome: 'unresolved' }
			})
		).toEqual({ kind: 'unknown' })
		expect(parseFinanceSharingReply(request, issued)).toBeUndefined()
		expect(
			parseFinanceSharingReply(issue, {
				operationId,
				workspaceId,
				outcome: 'failed',
				settlement: 'unknown'
			})
		).toEqual({ kind: 'unknown' })
	})
	it('distinguishes sign-in refusal and unavailable authority without admitting arbitrary payloads', () => {
		expect(
			parseFinanceSharingReply(issue, {
				operationId,
				workspaceId,
				outcome: 'unauthenticated',
				settlement: 'notStarted'
			})
		).toEqual({ kind: 'unavailable', reason: 'sessionUnavailable' })
		expect(
			parseFinanceSharingReply(issue, {
				operationId,
				workspaceId,
				outcome: 'unavailable',
				settlement: 'notStarted'
			})
		).toEqual({ kind: 'unavailable', reason: 'authorityUnavailable' })
	})
	it('rejects an administration reply to an acceptance even when operation and workspace match', () => {
		const secret = captureInvitationSecret('a'.repeat(43))
		const request: SharingRequest<AccountSharingBundle> = {
			operationId,
			scope,
			command: { kind: 'accept', link: { invitationId, secret }, target }
		}
		try {
			expect(
				parseFinanceSharingReply(request, {
					operationId,
					workspaceId,
					outcome: 'completed',
					settlement: 'confirmed',
					receipt: { outcome: 'applied' }
				})
			).toBeUndefined()
			expect(
				parseFinanceSharingReply(request, {
					operationId,
					invitationId,
					outcome: 'completed',
					settlement: { kind: 'confirmed', decision: { outcome: 'joined', membershipId } }
				})
			).toEqual({ kind: 'accepted', workspaceId, membershipId })
		} finally {
			secret.release()
		}
	})
	it.each([
		{ outcome: 'unauthenticated', expected: { kind: 'unavailable', reason: 'sessionUnavailable' } },
		{ outcome: 'unavailable', expected: { kind: 'unknown' } }
	])(
		'preserves $outcome precedence for an uncertain invitation result',
		({ outcome, expected }) => {
			const f = review()
			try {
				expect(
					parseFinanceSharingReply(f.request, {
						operationId,
						invitationId,
						outcome,
						settlement: { kind: 'unknown' }
					})
				).toEqual(expected)
			} finally {
				f.secret.release()
			}
		}
	)
})
