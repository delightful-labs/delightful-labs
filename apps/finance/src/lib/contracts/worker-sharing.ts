import { z } from 'zod'
import { workerSelection, workerSessionRevision } from './worker-scope.js'
import type { SharingMessages } from 'delightful-local-first/workspace/sharing/contracts'
import { accountSharingBundleSchema } from '../validation/accounts.js'

const variant = z.enum(['info', 'loading', 'success', 'error'])
export const workerSharingMessage = z.union([
	z.strictObject({
		key: z.enum([
			'status.loading',
			'database.offline',
			'login.atproto_sign_in',
			'forms.unknown',
			'status.saved',
			'status.done',
			'errors.unexpected_title'
		]),
		variant,
		action: z.literal('signIn').optional()
	}),
	z.strictObject({
		key: z.literal('status.unavailable_subject'),
		subject: z.literal('account'),
		action: z.literal('signIn').optional(),
		variant
	})
])
export type WorkerSharingMessage = z.output<typeof workerSharingMessage>
/** Existing approved messages, selected by the shared worker workflow. */
export const financeSharingMessages: SharingMessages<WorkerSharingMessage> = {
	loading: { key: 'status.loading', variant: 'loading' },
	offline: { key: 'database.offline', variant: 'info' },
	sessionUnavailable: { key: 'login.atproto_sign_in', variant: 'info', action: 'signIn' },
	unavailable: { key: 'status.unavailable_subject', subject: 'account', variant: 'error' },
	unknown: { key: 'forms.unknown', variant: 'info' },
	saved: { key: 'status.saved', variant: 'success' },
	copied: { key: 'status.done', variant: 'success' },
	failed: { key: 'errors.unexpected_title', variant: 'error' }
}
const target = z.strictObject({ workspaceId: z.uuid(), scopeId: z.uuid(), name: z.string() })
export const workerSharingView = z.strictObject({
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
