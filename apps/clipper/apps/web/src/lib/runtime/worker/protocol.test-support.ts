export function testWorkerScope(workspaceId: string = crypto.randomUUID()) {
	return { sessionRevision: 1, selection: { workspaceId, revision: 1 } }
}
