import { schema as s, migration as m } from 'jazz-tools'
const columns = {
	workspaceId: s.uuid(),
	sourceFileId: s.uuid(),
	ownerId: s.uuid(),
	status: s.enum('incomplete', 'active'),
	payloadSha256: s.string(),
	graphSha256: s.string(),
	workspaceName: s.string(),
	workspaceKind: s.enum('personal', 'business'),
	workspaceCurrency: s.string()
}
const relations = {
	workspace: s.rel('organizations', 'workspaceId'),
	sourceFile: s.rel('files', 'sourceFileId')
}
export default m.defineMigration({
	fromHash: '84c49706ac3d',
	toHash: '61a3c0980e1f',
	migrate: { restoreOperations: { sourcePrivate: m.add.boolean({ default: null }) } },
	from: { restoreOperations: s.table(columns, relations) },
	to: {
		restoreOperations: s.table({ ...columns, sourcePrivate: s.boolean().optional() }, relations)
	}
})
