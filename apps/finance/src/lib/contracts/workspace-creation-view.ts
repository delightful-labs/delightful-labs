import type { WorkspaceCreationDialogView } from 'delightful-local-first/workspace'
import type { Organization } from '../queries.js'
export type WorkspaceCreationView = {
	dialog?: WorkspaceCreationDialogView | undefined
	draftRevision: number
	mode:
		| 'unavailable'
		| 'working'
		| 'editing'
		| 'invalid'
		| 'recovered'
		| 'complete'
		| 'conflict'
		| 'failed'
		| 'unresolved'
	name: string
	workspace: Organization | undefined
	canSubmit: boolean
	canRetry: boolean
	canCreateAnother: boolean
}

export type WorkspaceCreationCommand =
	{ type: 'SUBMIT'; name: string } | { type: 'RETRY' | 'NEW' | 'CANCEL' }
