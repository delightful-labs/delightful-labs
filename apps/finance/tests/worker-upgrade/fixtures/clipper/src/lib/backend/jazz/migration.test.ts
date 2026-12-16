import { expect, it } from 'vitest'
import { createJazz, files, sqlite } from 'jazz-tools/backend'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import retained from '../../../../retained-baseline.json' with { type: 'json' }

it('opens the previous beta store with current native schema and preserves its saved position', async () => {
	const backend = createJazz({
		app,
		permissions,
		store: sqlite({ path: retained.directory, blobs: files() })
	})
	try {
		await backend.ready()
		expect(backend.appId).toBe(retained.appId)
		expect(
			await backend.db.one(app.libraryDocuments.where({ id: retained.documentId }))
		).toMatchObject({ readingProgress: 0.2, resumePosition: retained.later })
		expect(await backend.db.all(app.notes)).toEqual([])
		expect(await backend.db.all(app.highlights)).toEqual([])
		expect(await backend.db.all(app.publications)).toEqual([])
	} finally {
		await backend.close()
	}
})
