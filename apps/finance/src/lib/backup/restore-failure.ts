import { isArchivePayloadError } from 'delightful-local-first/backup/archive'
import { isArchiveEnvelopeError } from 'delightful-local-first/backup/envelope'

import {
	workspaceRestoreFailure,
	type WorkspaceRestoreFailure
} from '../contracts/worker-backup.js'
export type { WorkspaceRestoreFailure } from '../contracts/worker-backup.js'

export function restoreFailure(value: WorkspaceRestoreFailure) {
	return Object.assign(new Error(value.kind), { restoreFailure: value })
}

export function restoreFailureCode(code: string): WorkspaceRestoreFailure | undefined {
	if (code === 'limitExceeded') return { kind: 'resourceLimitExceeded' }
	if (code === 'invalidPassword' || code === 'passwordRequired') return { kind: 'passwordRequired' }
	if (code === 'authenticationFailed' || code === 'integrityMismatch')
		return { kind: 'integrityFailed' }
	if (
		code === 'invalidEnvelope' ||
		code === 'invalidPayload' ||
		code === 'invalidEncoding' ||
		code === 'invalidJson' ||
		code === 'duplicateKey' ||
		code === 'duplicateIdentity' ||
		code === 'brokenReference'
	)
		return { kind: 'invalidFile' }
	return undefined
}

export function classifyRestoreFailure(error: unknown): WorkspaceRestoreFailure | undefined {
	if (error instanceof Error && 'restoreFailure' in error) {
		const parsed = workspaceRestoreFailure.safeParse(error.restoreFailure)
		if (parsed.success) return parsed.data
	}
	if (isArchivePayloadError(error) || isArchiveEnvelopeError(error))
		return restoreFailureCode(error.code)
	return undefined
}
