import { m } from '../paraglide/messages.js'
import { getLocale } from '../paraglide/runtime.js'
import type { WorkspaceRestoreFailure } from './restore-failure.js'

/** Match the existing worker-owned backup feedback boundary. */
export function restoreFailureText(failure: WorkspaceRestoreFailure) {
	const size = (bytes: number) =>
		new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2 }).format(bytes / 1024 / 1024) +
		' MiB'
	if (failure.kind === 'fileTooLarge')
		return m['backup.file_too_large_size_limit']({
			size: size(failure.size),
			limit: size(failure.limit)
		})
	if (failure.kind === 'attachmentTooLarge')
		return m['backup.attachment_too_large_name_size_limit']({
			name: failure.name,
			size: size(failure.size),
			limit: size(failure.limit)
		})
	const errors = {
		capacityExceeded: () => m['backup.capacity_exceeded'](),
		invalidFile: () => m['backup.invalid_file'](),
		passwordRequired: () => m['backup.password_required'](),
		integrityFailed: () => m['backup.integrity_failed'](),
		readFailed: () => m['backup.read_failed'](),
		resourceLimitExceeded: () => m['backup.resource_limit_exceeded']()
	}
	return errors[failure.kind]()
}
