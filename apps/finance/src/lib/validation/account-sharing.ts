import { z } from 'zod'

const identity = z.strictObject({ operationId: z.uuid(), workspaceId: z.uuid() })
export const financeSharingAdministrationRequest = z.discriminatedUnion('kind', [
	identity.extend({ kind: z.literal('revokeAccount'), accountId: z.uuid(), subjectId: z.uuid() }),
	identity.extend({ kind: z.literal('removeMember'), subjectId: z.uuid() }),
	identity.extend({ kind: z.literal('leaveWorkspace') }),
	identity.extend({ kind: z.literal('revokeOffer'), invitationId: z.uuid() }),
	identity.extend({ kind: z.literal('status') })
])
export type FinanceSharingAdministrationRequest = z.output<
	typeof financeSharingAdministrationRequest
>
