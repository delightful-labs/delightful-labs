import { testApp, testPermissions } from 'jazz-tools/testing'

// A native storage experiment, not Clipper's production EPUB schema.
// Resume strings stand in for opaque serialized locators: this proof concerns
// native paired-field persistence and merging, not EPUB parsing or anchoring.
export const app = testApp({
	tables: {
		libraries: { columns: { ownerId: 'uuid' } },
		books: {
			columns: {
				libraryId: 'uuid',
				archiveHash: 'string',
				readingProgress: { type: 'float', default: 0 },
				resumePosition: { type: 'string', optional: true, default: null },
				status: { type: 'string', default: 'inbox' },
				favorite: { type: 'boolean', default: false },
				trashed: { type: 'boolean', default: false }
			},
			relations: { library: { rel: 'libraries', column: 'libraryId' } }
		},
		highlights: {
			columns: { libraryId: 'uuid', documentId: 'uuid', selector: 'string' },
			relations: {
				library: { rel: 'libraries', column: 'libraryId' },
				document: { rel: 'books', column: 'documentId' }
			}
		},
		notes: {
			columns: {
				libraryId: 'uuid',
				documentId: 'uuid',
				highlightId: 'uuid?',
				text: { type: 'string', merge: 'text', default: '' }
			},
			relations: {
				library: { rel: 'libraries', column: 'libraryId' },
				document: { rel: 'books', column: 'documentId' },
				highlight: { rel: 'highlights', column: 'highlightId' }
			}
		}
	}
})

const ownedLibrary = 'exists libraries(id = this.libraryId, ownerId = session.user)'
const ownedDocument = {
	allOf: [ownedLibrary, 'exists books(id = this.documentId, libraryId = this.libraryId)']
}
const validBook = {
	allOf: [ownedLibrary, 'readingProgress >= 0', 'readingProgress <= 1']
}
const validNote = {
	allOf: [
		ownedDocument,
		{
			anyOf: [
				'highlightId = null',
				'exists highlights(id = this.highlightId, libraryId = this.libraryId, documentId = this.documentId)'
			]
		}
	]
}

export const permissions = {
	format: 1,
	tables: {
		libraries: {
			read: 'ownerId = session.user',
			insert: { allOf: ['id = session.user', 'ownerId = session.user'] },
			update: { allOf: ['id = session.user', 'ownerId = session.user'] },
			delete: 'false'
		},
		books: {
			read: ownedLibrary,
			insert: validBook,
			update: { old: ownedLibrary, new: validBook },
			delete: 'false'
		},
		highlights: {
			read: ownedLibrary,
			insert: ownedDocument,
			update: 'false',
			delete: 'false'
		},
		notes: {
			read: ownedLibrary,
			insert: validNote,
			update: { old: ownedLibrary, new: validNote },
			delete: 'false'
		}
	}
}

// Compile policies before acquiring a listener or persistent authority resources.
testPermissions(app, permissions)
