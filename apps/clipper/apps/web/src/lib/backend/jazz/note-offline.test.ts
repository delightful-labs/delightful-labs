import { expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createActor, toPromise } from 'xstate'
import { createJazzClient, type JazzClientConfig } from 'jazz-tools/backend'
import { ReadTier } from 'jazz-tools'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { createLibraryRecords } from './records.js'
import type { AnnotationMutation } from '../../annotations/schema.js'

it('reopens native note text and retained legacy history without a sync server', async () => {
	const dataPath = await mkdtemp(join(tmpdir(), 'clipper-note-offline-'))
	let identity: string | null = null
	const config = {
		app,
		permissions,
		appId: crypto.randomUUID(),
		serverUrl: 'http://127.0.0.1:1',
		driver: { type: 'persistent', dataPath },
		env: 'test',
		initial: 'device',
		store: {
			read: async () => identity,
			update: async (transform: (current: string | null) => string) => {
				identity = transform(identity)
			}
		}
	} satisfies JazzClientConfig
	let session: Awaited<ReturnType<typeof createJazzClient>> | undefined
	try {
		session = await createJazzClient(config)
		const libraryId = session.getSnapshot().user?.accountId
		const db = session.getSnapshot().client?.db
		if (!libraryId || !db) throw new Error('Missing local session')
		await db.disconnect()
		await db
			.insert(app.libraries, { ownerId: libraryId, bootstrapVersion: '1' }, { id: libraryId })
			.wait({ tier: 'local' })
		const records = createLibraryRecords(db, libraryId, () => true)
		const article = await toPromise(
			createActor(records.articles.saveMachine, {
				input: {
					url: 'https://example.com/offline-note',
					content: {
						title: 'Offline note',
						text: 'Offline note content.',
						html: '<p>Offline note content.</p>',
						finalUrl: 'https://example.com/offline-note',
						provenance: '{}'
					}
				}
			}).start()
		)
		if (article.kind !== 'saved') throw new Error('Expected local article')
		async function mutate(command: AnnotationMutation) {
			const prepared = await records.annotations.prepare(command)
			const result = await toPromise(
				createActor(records.annotations.stage, {
					input: {
						attempt: {
							operationId: prepared.id,
							workspaceId: prepared.id,
							membershipId: prepared.id,
							draft: prepared
						}
					}
				}).start()
			)
			expect(result.settlement.kind).toBe('locallyPersisted')
			return prepared
		}
		const created = await mutate({ type: 'ADD_NOTE', documentId: article.operationId })
		await mutate({
			type: 'EDIT_NOTE',
			documentId: article.operationId,
			id: created.id,
			text: 'Offline native note 😀',
			editedFrom: ''
		})
		const legacy = {
			libraryId,
			noteId: created.id,
			text: 'Preserved older revision',
			parents: '[]',
			editedAt: '2026-11-06T12:00:00.000Z'
		}
		const legacyId = crypto.randomUUID()
		await db.insert(app.noteRevisions, legacy, { id: legacyId }).wait({ tier: 'local' })
		await session.close({ timeoutMs: 0 })
		session = await createJazzClient(config)
		const reopenedDb = session.getSnapshot().client?.db
		if (!reopenedDb) throw new Error('Missing reopened session')
		await reopenedDb.disconnect()
		expect(session.getSnapshot().user?.accountId).toBe(libraryId)
		expect(
			await reopenedDb.one(app.notes.where({ id: created.id }), { tier: ReadTier.LocalFirst })
		).toMatchObject({
			libraryId,
			documentId: article.operationId,
			text: 'Offline native note 😀'
		})
		expect(
			await reopenedDb.one(app.noteRevisions.where({ id: legacyId }), { tier: ReadTier.LocalFirst })
		).toMatchObject(legacy)
	} finally {
		await session?.close({ timeoutMs: 0 })
		await rm(dataPath, { recursive: true, force: true })
	}
})
