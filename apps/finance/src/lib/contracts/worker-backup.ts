import { z } from 'zod'

import { workerCommandScope } from './worker-scope.js'
const scope = workerCommandScope.shape
/** Passwords and selected files use the private host boundary, never ordinary actor commands/views. */
export const financeBackupRequest = z.strictObject({
	type: z.literal('START_BACKUP'),
	targetWorkspaceId: z.uuid().optional(),
	...scope,
	protection: z.enum(['none', 'password']),
	password: z.string()
})
export const financeWorkspaceRestoreRequest = z.strictObject({
	type: z.literal('START_WORKSPACE_RESTORE'),
	...scope,
	file: z.file(),
	password: z.string()
})
export const financeDownloadRequest = z.strictObject({
	type: z.literal('DOWNLOAD_BACKUP'),
	bytes: z.instanceof(ArrayBuffer)
})
export const financeDownloadReply = z.strictObject({
	outcome: z.enum(['dispatched', 'rejected', 'unknown'])
})
export const workerBackupView = z
	.strictObject({
		messageText: z.string().nullable(),
		busy: z.boolean(),
		editable: z.boolean(),
		canDownload: z.boolean(),
		canCancel: z.boolean(),
		canReload: z.boolean(),
		message: z
			.enum([
				'preparing',
				'downloaded',
				'cancelled',
				'permissionDenied',
				'dataChanged',
				'failed',
				'password'
			])
			.optional(),
		alert: z.boolean()
	})
	.transform((view) => ({ ...view, message: view.message }))
const size = z.number().int().nonnegative()
export const workspaceRestoreFailure = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('fileTooLarge'), size, limit: size }),
	z.object({ kind: z.literal('attachmentTooLarge'), name: z.string(), size, limit: size }),
	z.object({
		kind: z.enum([
			'capacityExceeded',
			'invalidFile',
			'passwordRequired',
			'integrityFailed',
			'readFailed',
			'resourceLimitExceeded'
		])
	})
])
export type WorkspaceRestoreFailure = z.output<typeof workspaceRestoreFailure>

export const workerWorkspaceRestoreView = z
	.strictObject({
		messageText: z.string().nullable(),
		needsPassword: z.boolean(),
		alert: z.boolean(),
		busy: z.boolean(),
		editable: z.boolean(),
		canConfirm: z.boolean(),
		confirmAction: z.enum(['create', 'retry']),
		canCancel: z.boolean(),
		canRetryRelease: z.boolean(),
		canReload: z.boolean(),
		canOpen: z.boolean(),
		visibleOutsideSettings: z.boolean(),
		message: z
			.enum(['preparing', 'restoring', 'done', 'cancelled', 'failed', 'conflict', 'password'])
			.optional(),
		failure: workspaceRestoreFailure.optional(),
		workspaceName: z.string().optional(),
		workspaceId: z.uuid().optional(),
		identityId: z.uuid().optional()
	})
	.transform((view) => ({
		...view,
		message: view.message,
		failure: view.failure,
		workspaceName: view.workspaceName,
		workspaceId: view.workspaceId,
		identityId: view.identityId
	}))
