import { schema as s, migration as m } from 'jazz-tools'

const originColumns = {
	organizationId: s.uuid(),
	importId: s.uuid(),
	bundleKey: s.string(),
	sourceRecordId: s.string(),
	sourceFileId: s.uuid(),
	sourcePointer: s.string()
}
const originRelations = {
	import: s.rel('migrationImports', 'importId'),
	organization: s.rel('organizations', 'organizationId'),
	sourceFile: s.rel('migrationFiles', 'sourceFileId')
}

/** Vendor-neutral preservation; ordinary receipt files retain their existing grants. */

export default m.defineMigration({
	fromHash: '35be13ccf441',
	toHash: '84c49706ac3d',
	createTables: {
		migrationImports: true,
		migrationFiles: true,
		migrationAccountOrigins: true,
		migrationCategoryOrigins: true,
		migrationTagOrigins: true,
		migrationTransactionOrigins: true,
		migrationFileOrigins: true
	},
	from: {},
	to: {
		migrationImports: s.table(
			{
				organizationId: s.uuid(),
				ownerId: s.uuid(),
				manifestFileId: s.uuid(),
				status: s.enum('incomplete', 'active')
			},
			{
				organization: s.rel('organizations', 'organizationId'),
				manifest: s.rel('migrationFiles', 'manifestFileId')
			}
		),
		migrationFiles: s.table(
			{
				organizationId: s.uuid(),
				importId: s.uuid(),
				path: s.string(),
				role: s.enum('manifest', 'source', 'evidence'),
				mimeType: s.string(),
				sizeBytes: s.int(),
				sha256: s.string(),
				data: s.bytes()
			},
			{
				import: s.rel('migrationImports', 'importId'),
				organization: s.rel('organizations', 'organizationId')
			}
		),
		migrationAccountOrigins: s.table(
			{ ...originColumns, accountId: s.uuid() },
			{ ...originRelations, account: s.rel('accounts', 'accountId') }
		),
		migrationCategoryOrigins: s.table(
			{ ...originColumns, categoryId: s.uuid() },
			{ ...originRelations, category: s.rel('categories', 'categoryId') }
		),
		migrationTagOrigins: s.table(
			{ ...originColumns, tagId: s.uuid() },
			{ ...originRelations, tag: s.rel('tags', 'tagId') }
		),
		migrationTransactionOrigins: s.table(
			{ ...originColumns, transactionId: s.uuid() },
			{ ...originRelations, transaction: s.rel('transactions', 'transactionId') }
		),
		migrationFileOrigins: s.table(
			{ ...originColumns, fileId: s.uuid() },
			{ ...originRelations, file: s.rel('files', 'fileId') }
		)
	}
})
