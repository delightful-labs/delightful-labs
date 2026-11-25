import { expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createActor, toPromise } from 'xstate'
import { createJazzClient } from 'jazz-tools/backend'
import type { JazzClientConfig } from 'jazz-tools/backend'
import { ReadTier } from 'jazz-tools'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { app as legacyApp } from '../../../../tests/preferences-legacy/jazz.generated.js'
import legacyPermissions from '../../../../tests/preferences-legacy/jazz.permissions.json' with { type: 'json' }
import { tagIdentity } from '../../capture/tags.js'
import { createLibraryRecords } from './records.js'

it('imports effective tag membership and removed vocabulary from a cold old-schema replica and preserves native edits through old-client writes and offline reopens', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'clipper-tags-upgrade-'))
	let identity: string | null = null
	const common = {
		appId: crypto.randomUUID(),
		serverUrl: 'http://127.0.0.1:1',
		driver: { type: 'persistent', dataPath: directory },
		initial: 'device',
		env: 'test',
		store: {
			read: async () => identity,
			update: async (transform: (current: string | null) => string) => {
				identity = transform(identity)
			}
		}
	} satisfies Omit<JazzClientConfig, 'app' | 'permissions'>
	const openCurrent = () => createJazzClient({ ...common, app, permissions })
	const openOld = () =>
		createJazzClient({ ...common, app: legacyApp, permissions: legacyPermissions })
	let session: Awaited<ReturnType<typeof createJazzClient>> | undefined
	try {
		session = await openOld()
		const ownerId = session.getSnapshot().user?.accountId,
			oldDb = session.getSnapshot().client?.db
		if (!ownerId || !oldDb) throw new Error('Missing old local replica')
		await oldDb.disconnect()
		const revision = crypto.randomUUID()
		await oldDb
			.insert(legacyApp.libraries, { ownerId, bootstrapVersion: '1' }, { id: ownerId })
			.wait({ tier: 'local' })
		const documentId = crypto.randomUUID()
		await oldDb
			.insert(
				legacyApp.libraryDocuments,
				{
					libraryId: ownerId,
					sourceUrl: null,
					readingProgress: 0.4,
					resumePosition: [],
					status: 'inbox',
					favorite: false,
					previousStatus: null,
					attachmentId: null
				},
				{ id: documentId }
			)
			.wait({ tier: 'local' })

		const legacy = {
			libraryId: ownerId,
			documentId,
			key: 'cf-1.1.2:strasse',
			name: 'Straße',
			assigned: true,
			parents: '[]'
		}
		await oldDb.insert(legacyApp.tagOperations, legacy, { id: revision }).wait({ tier: 'local' })
		const removed = crypto.randomUUID()
		await oldDb
			.insert(
				legacyApp.tagOperations,
				{ ...legacy, name: 'STRASSE', assigned: false, parents: JSON.stringify([revision]) },
				{ id: removed }
			)
			.wait({ tier: 'local' })
		await oldDb
			.insert(legacyApp.tagOperations, { ...legacy, name: 'Work', key: 'cf-1.1.2:work' })
			.wait({ tier: 'local' })
		const native = await tagIdentity(ownerId, documentId, 'Straße')

		await session.close({ timeoutMs: 0 })
		session = await openCurrent()
		let db = session.getSnapshot().client?.db
		if (!db) throw new Error('Missing upgraded replica')
		await db.disconnect()
		// No query warm-up: initialization must read the previous on-disk local data itself.
		const operationId = crypto.randomUUID(),
			records = createLibraryRecords(db, ownerId, () => true)
		const result = await toPromise(
			createActor(records.articles.organization.initialize, {
				input: {
					attempt: {
						operationId,
						workspaceId: operationId,
						membershipId: operationId,
						draft: { libraryId: ownerId }
					}
				}
			}).start()
		)
		expect(result.outcome).toBe('succeeded')

		expect(
			await db.one(app.documentTags.where({ id: native.membershipId }), {
				tier: ReadTier.LocalFirst
			})
		).toMatchObject({ assigned: false })
		expect(
			await db.all(app.tags.where({ libraryId: ownerId }), { tier: ReadTier.LocalFirst })
		).toHaveLength(2)
		const result2 = await toPromise(
			createActor(records.articles.organization.machine, {
				input: { id: documentId, field: 'tag', value: 'Straße', assigned: true }
			}).start()
		)
		expect(result2.kind).toBe('saved')

		await session.close({ timeoutMs: 0 })
		session = await openOld()
		db = session.getSnapshot().client?.db
		if (!db) throw new Error('Missing old-schema reopen')
		await db.disconnect()
		await db.update(legacyApp.libraries, ownerId, { bootstrapVersion: '1' }).wait({ tier: 'local' })

		await db
			.insert(legacyApp.tagOperations, {
				...legacy,
				assigned: false,
				parents: JSON.stringify([removed])
			})
			.wait({ tier: 'local' })

		await session.close({ timeoutMs: 0 })
		session = await openCurrent()
		db = session.getSnapshot().client?.db
		if (!db) throw new Error('Missing final replica')
		await db.disconnect()
		const nextId = crypto.randomUUID(),
			reopened = createLibraryRecords(db, ownerId, () => true)
		await toPromise(
			createActor(reopened.articles.organization.initialize, {
				input: {
					attempt: {
						operationId: nextId,
						workspaceId: nextId,
						membershipId: nextId,
						draft: { libraryId: ownerId }
					}
				}
			}).start()
		)

		expect(
			await db.one(app.documentTags.where({ id: native.membershipId }), {
				tier: ReadTier.LocalFirst
			})
		).toMatchObject({ assigned: true })
		expect(
			await db.all(app.tags.where({ libraryId: ownerId }), { tier: ReadTier.LocalFirst })
		).toHaveLength(2)
		expect(
			await db.all(app.documentTags.where({ libraryId: ownerId }), { tier: ReadTier.LocalFirst })
		).toHaveLength(2)
		expect(
			await db.one(app.tagOperations.where({ id: revision }), { tier: ReadTier.LocalFirst })
		).toMatchObject({ assigned: true, parents: '[]' })
		expect(
			await db.all(app.tagOperations.where({ libraryId: ownerId }), { tier: ReadTier.LocalFirst })
		).toHaveLength(4)
	} finally {
		await session?.close({ timeoutMs: 0 })
		await rm(directory, { recursive: true, force: true })
	}
})
