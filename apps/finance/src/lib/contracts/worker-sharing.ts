import { z } from 'zod'
import { workerSelection, workerSessionRevision } from './worker-scope.js'
import { accountSharingBundleSchema } from '../validation/accounts.js'

const variant = z.enum(['info', 'loading', 'success', 'error'])
export const workerSharingMessage = z.strictObject({
	text: z.string(),
	variant,
	action: z.literal('signIn').optional()
})
export type WorkerSharingMessage = z.output<typeof workerSharingMessage>
export const workerSharingLabels = z.strictObject({
	heading: z.string(),
	share: z.string(),
	accept: z.string(),
	copy: z.string(),
	check: z.string(),
	leave: z.string(),
	allowChanges: z.string(),
	link: z.string(),
	linkInstructions: z.string(),
	close: z.string(),
	removeAccess: z.string(),
	signIn: z.string()
})
export type WorkerSharingLabels = z.output<typeof workerSharingLabels>
export const workerInvitationPage = z.strictObject({
	heading: z.string(),
	documentTitle: z.string(),
	unavailable: z.string()
})
export type WorkerInvitationPage = z.output<typeof workerInvitationPage>
const target = z.strictObject({ workspaceId: z.uuid(), scopeId: z.uuid(), name: z.string() })
export const workerSharingView = z.strictObject({
	labels: workerSharingLabels,
	open: z.boolean(),
	scopeGeneration: z.number().int().nonnegative().nullable(),
	online: z.boolean(),
	canReview: z.boolean(),
	canOpen: z.boolean(),
	busy: z.boolean(),
	target: target.nullable(),
	review: z
		.strictObject({
			target,
			role: accountSharingBundleSchema,
			allowSettings: z.boolean(),
			expiresAt: z.number().nullable()
		})
		.nullable(),
	issued: z.strictObject({ invitationId: z.uuid(), expiresAt: z.number() }).nullable(),
	accepted: z
		.strictObject({ operationId: z.uuid(), workspaceId: z.uuid(), membershipId: z.uuid() })
		.nullable(),
	canIssue: z.boolean(),
	canAccept: z.boolean(),
	canCopy: z.boolean(),
	canCheckStatus: z.boolean(),
	message: workerSharingMessage.nullable()
})
export type WorkerSharingView = z.output<typeof workerSharingView>
export const workerSharingCommand = z.discriminatedUnion('type', [
	z.strictObject({ type: z.literal('OPEN'), accountId: z.uuid() }),
	z.strictObject({ type: z.literal('ISSUE'), allowSettings: z.boolean() }),
	z.strictObject({ type: z.literal('REMOVE'), subjectId: z.uuid() }),
	z.strictObject({ type: z.literal('LEAVE'), workspaceId: z.uuid() }),
	z.strictObject({ type: z.enum(['ACCEPT', 'COPY', 'CHECK_STATUS', 'CLOSE']) })
])
export type WorkerSharingCommand = z.output<typeof workerSharingCommand>
/** Private native host messages, excluded from the ordinary command/reply unions. */
export const financeSharingClipboardRequest = z.strictObject({
	type: z.literal('COPY_SHARING_LINK'),
	invitationId: z.uuid(),
	code: z.string().regex(/^[A-Za-z0-9_-]{43}$/)
})
export const financeSharingClipboardReply = z.strictObject({
	outcome: z.enum(['completed', 'manual', 'failed'])
})

export const financeSharingReviewRequest = z.strictObject({
	type: z.literal('REVIEW_INVITATION'),
	sessionRevision: workerSessionRevision,
	selection: workerSelection,
	invitationId: z.uuid(),
	code: z.string().regex(/^[A-Za-z0-9_-]{43}$/)
})
