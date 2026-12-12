import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createJazz, files, sqlite } from 'jazz-tools/backend'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { createLibraryRecords } from './records.js'
import {
	decodeResumePosition,
	encodeResumePosition,
	resumePositionSchema
} from '../../reader/schema.js'
import type { ReaderDocumentState } from '../../reader/schema.js'

// The November 30 product decision retired observation sets without a conversion
// requirement. Qualify the current scalar/JSON contract, not the deleted maximum.
it('retains the current saved position, including backward movement, through native reopen', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'clipper-current-position-'))
	const libraryId = crypto.randomUUID()
	const documentId = crypto.randomUUID()
	const earlier = resumePositionSchema.parse({
		version: 1,
		offset: 80,
		quote: 'Reading',
		prefix: '',
		suffix: '',
		interactedAt: new Date('2026-11-30T12:00:00Z')
	})
	const later = { ...earlier, offset: 20, interactedAt: new Date('2026-11-30T12:01:00Z') }
	const open = () =>
		createJazz({ app, permissions, store: sqlite({ path: directory, blobs: files() }) })
	let appId = ''
	try {
		const first = open()
		try {
			await first.ready()
			appId = first.appId
			await first.db
				.insert(app.libraries, { ownerId: libraryId, bootstrapVersion: '1' }, { id: libraryId })
				.wait({ tier: 'global' })
			await first.db
				.insert(
					app.libraryDocuments,
					{
						libraryId,
						sourceUrl: 'https://example.com/current-reading',
						readingProgress: 0.8,
						resumePosition: encodeResumePosition(earlier)
					},
					{ id: documentId }
				)
				.wait({ tier: 'global' })
			await first.db
				.update(app.libraryDocuments, documentId, {
					readingProgress: 0.2,
					resumePosition: encodeResumePosition(later)
				})
				.wait({ tier: 'global' })
		} finally {
			await first.close()
		}
		const reopened = open()
		try {
			await reopened.ready()
			expect(reopened.appId).toBe(appId)
			const row = await reopened.db.one(app.libraryDocuments.where({ id: documentId }))
			expect(row?.readingProgress).toBe(0.2)
			expect(decodeResumePosition(row?.resumePosition)).toEqual(later)
			const rows = Promise.withResolvers<ReaderDocumentState[]>()
			const release = createLibraryRecords(
				reopened.db,
				libraryId,
				() => true
			).reader.capability.subscribeDocuments(
				(values) => {
					if (values.some((value) => value.id === documentId)) rows.resolve(values)
				},
				() => rows.reject(new Error('Reading position observation failed'))
			)
			try {
				expect(await rows.promise).toContainEqual({
					id: documentId,
					readingProgress: 0.2,
					resumePosition: later
				})
			} finally {
				release()
			}
		} finally {
			await reopened.close()
		}
	} finally {
		await rm(directory, { recursive: true, force: true })
	}
})
