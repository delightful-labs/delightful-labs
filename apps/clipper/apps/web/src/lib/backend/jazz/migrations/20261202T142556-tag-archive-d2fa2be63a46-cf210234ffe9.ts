import { schema as s, migration as m } from 'jazz-tools'

export default m.defineMigration({
	migrate: { tags: { archivedAt: m.add.timestamp({ default: null }) } },
	fromHash: 'd2fa2be63a46',
	toHash: 'cf210234ffe9',
	from: {
		tags: s.table({
			libraryId: s.uuid().references('libraries'),
			key: s.string(),
			name: s.string()
		})
	},
	to: {
		tags: s.table({
			libraryId: s.uuid().references('libraries'),
			key: s.string(),
			name: s.string(),
			archivedAt: s.timestamp().optional()
		})
	}
})
