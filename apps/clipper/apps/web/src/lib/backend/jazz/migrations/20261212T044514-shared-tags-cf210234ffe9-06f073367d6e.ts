import { schema as s, migration as m } from 'jazz-tools'
export default m.defineMigration({
	fromHash: 'cf210234ffe9',
	toHash: '06f073367d6e',
	migrate: { tags: { key: m.drop.string({ backwardsDefault: '' }) } },
	from: {
		tags: s.table({
			libraryId: s.uuid().references('libraries'),
			key: s.string(),
			name: s.string(),
			archivedAt: s.timestamp().optional()
		}),
		documentTags: s.table({
			libraryId: s.uuid().references('libraries'),
			documentId: s.uuid().references('libraryDocuments'),
			tagId: s.uuid().references('tags'),
			assigned: s.boolean()
		})
	},
	to: {
		tags: s.table({
			libraryId: s.uuid().references('libraries'),
			name: s.string(),
			archivedAt: s.timestamp().optional()
		}),
		documentTags: s.table({
			libraryId: s.uuid().references('libraries'),
			documentId: s.uuid().references('libraryDocuments'),
			tagId: s.uuid().references('tags'),
			assigned: s.boolean().default(true)
		})
	}
})
