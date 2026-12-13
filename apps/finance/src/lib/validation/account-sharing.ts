import { z } from 'zod'
import { accountSharingBundleSchema } from './accounts.js'

const identity = z.strictObject({ operationId: z.uuid(), workspaceId: z.uuid() })
const issueOfferRequest = identity.extend({
	kind: z.literal('issueOffer'),
	accountId: z.uuid(),
	bundle: accountSharingBundleSchema.default('collaborator')
})
const revokeAccountRequest = identity.extend({
	kind: z.literal('revokeAccount'),
	accountId: z.uuid(),
	subjectId: z.uuid()
})
const removeMemberRequest = identity.extend({
	kind: z.literal('removeMember'),
	subjectId: z.uuid()
})
const leaveWorkspaceRequest = identity.extend({ kind: z.literal('leaveWorkspace') })
const revokeOfferRequest = identity.extend({
	kind: z.literal('revokeOffer'),
	invitationId: z.uuid()
})
const sharingStatusRequest = identity.extend({ kind: z.literal('status') })

export const financeSharingAdministrationRequest = z.discriminatedUnion('kind', [
	issueOfferRequest,
	revokeAccountRequest,
	removeMemberRequest,
	leaveWorkspaceRequest,
	revokeOfferRequest,
	sharingStatusRequest
])
export type FinanceSharingAdministrationRequest = z.output<
	typeof financeSharingAdministrationRequest
>

const invitationIdentity = z.strictObject({ operationId: z.uuid(), invitationId: z.uuid() })
const invitationCode = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const reviewInvitationRequest = invitationIdentity.extend({
	kind: z.literal('review'),
	code: invitationCode
})
const acceptInvitationRequest = invitationIdentity.extend({
	kind: z.literal('accept'),
	code: invitationCode
})
const invitationAcceptanceStatusRequest = invitationIdentity.extend({
	kind: z.literal('acceptanceStatus')
})

/** Public MVP commands deliberately exclude explicit offer revocation and broader membership administration. */
export const financeSharingHttpRequest = z.discriminatedUnion('kind', [
	issueOfferRequest,
	revokeAccountRequest,
	leaveWorkspaceRequest,
	sharingStatusRequest,
	reviewInvitationRequest,
	acceptInvitationRequest,
	invitationAcceptanceStatusRequest
])
export type FinanceSharingHttpRequest = z.output<typeof financeSharingHttpRequest>

export const financeSharingAdministrationReceipt = z.union([
	z.strictObject({ outcome: z.enum(['applied', 'unresolved']) }),
	z.strictObject({
		outcome: z.literal('issued'),
		invitationId: z.uuid(),
		code: invitationCode,
		expiresAt: z.number().int().positive()
	})
])
export type FinanceSharingAdministrationReceipt = z.output<
	typeof financeSharingAdministrationReceipt
>

const invitationDecision = z.union([
	z.strictObject({ outcome: z.enum(['joined', 'alreadyMember']), membershipId: z.uuid() }),
	z.strictObject({ outcome: z.enum(['invalid', 'expired', 'used', 'revoked', 'denied']) })
])
const invitationSettlement = z.union([
	z.strictObject({ kind: z.enum(['notStarted', 'unknown']) }),
	z.strictObject({ kind: z.literal('confirmed'), decision: invitationDecision })
])
const invitationReply = z.union([
	invitationIdentity.extend({
		outcome: z.literal('reviewed'),
		review: z.strictObject({
			workspaceId: z.uuid(),
			scopeId: z.uuid(),
			subjectName: z.string().max(1024),
			role: accountSharingBundleSchema,
			expiresAt: z.number().finite().nullable()
		}),
		settlement: z.strictObject({ kind: z.literal('notStarted') })
	}),
	invitationIdentity.extend({
		outcome: z.literal('reconciled'),
		status: z.union([
			z.strictObject({
				outcome: z.literal('accepted'),
				workspaceId: z.uuid(),
				membershipId: z.uuid()
			}),
			z.strictObject({ outcome: z.enum(['accessEnded', 'unresolved']) })
		]),
		settlement: z.strictObject({ kind: z.literal('notStarted') })
	}),
	invitationIdentity.extend({
		outcome: z.enum([
			'completed',
			'invalidRequest',
			'unauthenticated',
			'unavailable',
			'failed',
			'cancelled',
			'closed'
		]),
		settlement: invitationSettlement
	})
])
const administrationReply = z.union([
	identity.extend({
		outcome: z.literal('completed'),
		settlement: z.enum(['notStarted', 'confirmed']),
		receipt: financeSharingAdministrationReceipt
	}),
	identity.extend({
		outcome: z.enum([
			'denied',
			'invalidRequest',
			'unauthenticated',
			'unavailable',
			'failed',
			'cancelled',
			'closed'
		]),
		settlement: z.enum(['notStarted', 'confirmed', 'rejected', 'unknown'])
	})
])
/** Bounded client transport contract. Never admit native receipts or private record payloads. */
export const financeSharingHttpReply = z.union([invitationReply, administrationReply])
export type FinanceSharingHttpReply = z.output<typeof financeSharingHttpReply>
