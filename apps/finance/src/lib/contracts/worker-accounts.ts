import { z } from 'zod'
import { ORGANIZATION_ROLE } from '../domain/organization-role.js'
import { ACCOUNT_ACCESS } from '../domain/account-access.js'
import {
	accountGrantAccessSchema,
	accountSharingBundleSchema,
	persistedAccountSchema
} from '../validation/accounts.js'
import { accountArchiveFeedback } from './account-archive-feedback.js'

export const workerWorkspaceMember = z.strictObject({
	id: z.uuid(),
	organizationId: z.uuid(),
	userId: z.uuid(),
	profileId: z.uuid().nullable().default(null),
	displayName: z.string().nullable().optional(),
	role: z.enum(ORGANIZATION_ROLE),
	accountAccessMode: z.enum(ACCOUNT_ACCESS)
})
export const workerAccountGrant = z.strictObject({
	id: z.uuid(),
	organizationId: z.uuid(),
	accountId: z.uuid(),
	userId: z.uuid(),
	access: accountGrantAccessSchema,
	canDelete: z.boolean(),
	sharingBundle: accountSharingBundleSchema.nullable().default(null),
	membershipId: z.uuid().nullable().optional()
})
export const workerAccountArchiveControl = z.strictObject({
	visible: z.boolean(),
	disabled: z.boolean(),
	loading: z.boolean(),
	label: z.string(),
	message: z.string().nullable()
})
export type WorkerAccountArchiveControl = z.output<typeof workerAccountArchiveControl>
export const workerAccountArchiveView = z.strictObject({
	statusText: z.string(),
	kind: z.enum([
		'sessionUnavailable',
		'selectWorkspace',
		'loading',
		'loadFailed',
		'ready',
		'closed'
	]),
	rows: z.array(
		z.strictObject({
			account: persistedAccountSchema,
			canRename: z.boolean().default(false),
			action: z.enum(['available', 'archiving', 'disabled', 'unavailable']),
			control: workerAccountArchiveControl
		})
	),
	feedback: accountArchiveFeedback.nullable()
})
export const workerAccountAccessView = z.strictObject({
	busy: z.boolean(),
	canManage: z.boolean(),
	loading: z.boolean(),
	failed: z.boolean(),
	members: z.array(workerWorkspaceMember),
	grants: z.array(workerAccountGrant),
	result: z
		.strictObject({
			outcome: z.enum(['succeeded', 'denied', 'failed']),
			request: z.strictObject({ accountId: z.uuid() }).optional()
		})
		.optional()
})
export type WorkerAccountAccessView = z.output<typeof workerAccountAccessView>
export type WorkerAccountArchiveView = z.output<typeof workerAccountArchiveView>
