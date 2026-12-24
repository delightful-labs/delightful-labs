import { schema as s, migration as m } from 'jazz-tools'

export default m.defineMigration({
	dropTables: {
		fileParts: true
	},
	migrate: {
		files: {
			data: m.add.bytes({ default: null })
		}
	},
	fromHash: '158daae55415',
	toHash: 'a891af7b5bc8',
	from: {
		fileParts: s.table(
			{
				fileId: s.uuid(),
				partIndex: s.int(),
				sizeBytes: s.int(),
				data: s.bytes().optional()
			},
			{
				file: s.rel('files', 'fileId')
			}
		),
		files: s.table(
			{
				transactionId: s.uuid().optional(),
				accountId: s.uuid().optional(),
				organizationId: s.uuid().optional(),
				fileName: s.string(),
				mimeType: s.string(),
				sizeBytes: s.int()
			},
			{
				transaction: s.rel('transactions', 'transactionId'),
				parts: s.reverse('fileParts', 'file')
			}
		)
	},
	to: {
		files: s.table(
			{
				transactionId: s.uuid().optional(),
				accountId: s.uuid().optional(),
				organizationId: s.uuid().optional(),
				fileName: s.string(),
				mimeType: s.string(),
				sizeBytes: s.int(),
				data: s.bytes().optional()
			},
			{
				transaction: s.rel('transactions', 'transactionId')
			}
		)
	}
})
