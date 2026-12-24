import { z } from 'zod'

export const workerWorkspaceActivation = z.strictObject({
	attachment: z.number().int().positive().safe(),
	epoch: z.number().int().positive().safe()
})

export const workerSelection = z.strictObject({
	workspaceId: z.uuid().nullable(),
	revision: z.number().int().nonnegative().safe(),
	activation: workerWorkspaceActivation.optional()
})
export const workerSessionRevision = z.number().int().nonnegative().safe()
export const workerCommandScope = z.strictObject({
	sessionRevision: workerSessionRevision,
	selection: workerSelection
})

/** Session and selection correlation shared by Window and worker command admission. */
export function sameWorkerCommandScope(
	currentScope: z.output<typeof workerCommandScope>,
	requestedScope: z.output<typeof workerCommandScope>
) {
	return (
		currentScope.sessionRevision === requestedScope.sessionRevision &&
		currentScope.selection.revision === requestedScope.selection.revision &&
		currentScope.selection.workspaceId === requestedScope.selection.workspaceId
	)
}

/** Correlation of public transport facts, not a permission grant. */
export function sameWorkerWorkspaceActivation(
	currentSelection: z.output<typeof workerSelection>,
	requestedSelection: z.output<typeof workerSelection>
) {
	return (
		currentSelection.activation !== undefined &&
		requestedSelection.activation !== undefined &&
		currentSelection.activation.attachment === requestedSelection.activation.attachment &&
		currentSelection.activation.epoch === requestedSelection.activation.epoch
	)
}

export type WorkerCommandScope = z.output<typeof workerCommandScope>
export function sameWorkerAttachmentScope(
	current: WorkerCommandScope,
	requested: WorkerCommandScope
) {
	return (
		sameWorkerCommandScope(current, requested) &&
		((current.selection.activation === undefined && requested.selection.activation === undefined) ||
			sameWorkerWorkspaceActivation(current.selection, requested.selection))
	)
}
