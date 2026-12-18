import { m } from '../../paraglide/messages.js'
import type { WorkspaceCreationDialogView } from 'delightful-local-first/workspace'
import { createWorkspaceCreationOwner } from 'delightful-local-first/workspace/creation-owner'
import type { Db as JazzDb } from 'jazz-tools'
import {
	createWorkspaceCreationOperation,
	type CreationBinding
} from './workspace-creation-operation.js'
import type { Organization } from '../../queries.js'
import type { WorkspaceCreationView } from '../../contracts/workspace-creation-view.js'
export type { WorkspaceCreationView } from '../../contracts/workspace-creation-view.js'
export function createWorkspaceCreationMachine(db: Pick<JazzDb, 'all' | 'beginTransaction'>) {
	const operation = createWorkspaceCreationOperation(db)
	return createWorkspaceCreationOwner<
		import('./workspace-creation-journal.js').WorkspaceJournalRecord,
		Organization,
		import('xstate').SnapshotFrom<typeof operation>,
		CreationBinding
	>(operation)
}

export function selectWorkspaceCreationView(
	snapshot: import('xstate').SnapshotFrom<ReturnType<typeof createWorkspaceCreationMachine>>
): WorkspaceCreationView {
	const value = snapshot.value
	const mode =
		typeof value === 'object'
			? 'working'
			: value === 'checking' || value === 'classifying'
				? 'working'
				: value === 'closed'
					? 'unavailable'
					: value
	const replacing =
		snapshot.matches({ operating: 'replacing' }) || snapshot.matches({ operating: 'closing' })
	const view: WorkspaceCreationView = {
		draftRevision: snapshot.context.draftRevision,
		mode,
		name: replacing ? '' : (snapshot.context.bindingState.record?.attempt.workspace.name ?? ''),
		workspace:
			!replacing && snapshot.context.result?.outcome === 'complete'
				? snapshot.context.result.workspace
				: undefined,
		canSubmit: mode === 'editing' || mode === 'invalid',
		canRetry: ['recovered', 'failed', 'unresolved', 'conflict'].includes(mode),
		canCreateAnother: mode === 'complete'
	}
	return { ...view, dialog: workspaceCreationDialogPresentation(view) }
}

export const unavailableWorkspaceCreationView: WorkspaceCreationView = {
	draftRevision: 0,
	mode: 'unavailable',
	name: '',
	workspace: undefined,
	canSubmit: false,
	canRetry: false,
	canCreateAnother: false
}

/** Public identity-bound projection; consumers do not inspect creation context themselves. */
export function selectWorkspaceCreationReport(
	snapshot: import('xstate').SnapshotFrom<ReturnType<typeof createWorkspaceCreationMachine>>
) {
	return {
		binding: snapshot.context.bindingState.binding,
		view: selectWorkspaceCreationView(snapshot)
	}
}

export type { WorkspaceCreationCommand } from '../../contracts/workspace-creation-view.js'

/** Resolve native creation feedback before publishing a dialog view. */
export function workspaceCreationDialogPresentation(
	view: WorkspaceCreationView
): WorkspaceCreationDialogView {
	const messages = {
		unavailable: () => m['workspace.create_unavailable'](),
		working: () => m['workspace.create_working'](),
		editing: () => '',
		invalid: () => m['forms.enter_subject']({ subject: m['nouns.workspace']({ count: 1 }) }),
		recovered: () => m['workspace.create_recovered'](),
		complete: () => m['status.saved_subject']({ subject: m['nouns.workspace']({ count: 1 }) }),
		conflict: () => m['workspace.create_conflict'](),
		failed: () => m['workspace.create_failed'](),
		unresolved: () => m['workspace.create_unresolved']()
	}

	return {
		activity: view.mode === 'working' ? 'working' : 'idle',
		content: view.mode === 'complete' ? 'complete' : 'fields',
		canSubmit: view.canSubmit,
		canOpen: view.mode !== 'unavailable',
		canRetry: view.canRetry,
		canCreateAnother: view.canCreateAnother,
		fieldsEditable: view.canSubmit,
		draftRevision: view.draftRevision,
		attemptName: view.name,
		feedback: {
			text: messages[view.mode](),
			visible: view.mode !== 'working',
			priority: ['invalid', 'conflict', 'failed', 'unresolved'].includes(view.mode)
				? 'alert'
				: 'status'
		}
	}
}
