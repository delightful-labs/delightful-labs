import type { RowOf } from 'jazz-tools'
import type { app } from '../queries.js'

export type WorkspacePublication = Pick<
	RowOf<typeof app.organizations>,
	'id' | 'restoreOperationId'
>
export type WorkspacePublicationRestore = Pick<
	RowOf<typeof app.restoreOperations>,
	'workspaceId' | 'status'
>

/** Restored workspaces become available only at their native publication boundary. */
export function isWorkspacePublished(
	workspace: WorkspacePublication | null,
	restore: WorkspacePublicationRestore | null
): boolean {
	if (!workspace) return false
	if (workspace.restoreOperationId === null) return true
	return restore?.workspaceId === workspace.id && restore.status === 'active'
}
