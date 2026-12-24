import { schema as s, migration as m } from 'jazz-tools'

export default m.defineMigration({
	fromHash: 'd2c88f38884b',
	toHash: '5add2b65f695',
	migrate: {
		tags: {
			archivedAt: m.add.timestamp({ default: null }),
			key: m.drop.string({ backwardsDefault: '' })
		}
	},
	from: {
		tags: s.table({
			libraryId: s.uuid().references('libraries'),
			key: s.string(),
			name: s.string()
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
