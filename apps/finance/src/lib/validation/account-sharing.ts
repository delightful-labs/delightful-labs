import { z } from 'zod'
import { accountSharingBundleSchema } from './accounts.js'

const identity = z.strictObject({ operationId: z.uuid(), workspaceId: z.uuid() })
export const financeSharingAdministrationRequest = z.discriminatedUnion('kind', [
	identity.extend({
		kind: z.literal('issueOffer'),
		accountId: z.uuid(),
		bundle: accountSharingBundleSchema.default('collaborator')
	}),
	identity.extend({ kind: z.literal('revokeAccount'), accountId: z.uuid(), subjectId: z.uuid() }),
	identity.extend({ kind: z.literal('removeMember'), subjectId: z.uuid() }),
	identity.extend({ kind: z.literal('leaveWorkspace') }),
	identity.extend({ kind: z.literal('revokeOffer'), invitationId: z.uuid() }),
	identity.extend({ kind: z.literal('status') })
])
export type FinanceSharingAdministrationRequest = z.output<
	typeof financeSharingAdministrationRequest
>

const invitationIdentity = z.strictObject({ operationId: z.uuid(), invitationId: z.uuid() })
const invitationCode = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
/** Public MVP commands deliberately exclude explicit offer revocation and broader membership administration. */
export const financeSharingHttpRequest = z.discriminatedUnion('kind', [
	financeSharingAdministrationRequest.options[0],
	financeSharingAdministrationRequest.options[1],
	financeSharingAdministrationRequest.options[3],
	financeSharingAdministrationRequest.options[5],
	invitationIdentity.extend({ kind: z.literal('review'), code: invitationCode }),
	invitationIdentity.extend({ kind: z.literal('accept'), code: invitationCode }),
	invitationIdentity.extend({ kind: z.literal('acceptanceStatus') })
])
export type FinanceSharingHttpRequest = z.output<typeof financeSharingHttpRequest>

export const financeSharingAdministrationReceipt = z.union([
	z.strictObject({ outcome: z.enum(['applied', 'unresolved']) }),
	z.strictObject({
		outcome: z.literal('issued'),
		invitationId: z.uuid(),
		code: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
		expiresAt: z.number().int().positive()
	})
])
export type FinanceSharingAdministrationReceipt = z.output<
	typeof financeSharingAdministrationReceipt
>
