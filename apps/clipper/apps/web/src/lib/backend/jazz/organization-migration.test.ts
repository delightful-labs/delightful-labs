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
import { createLibraryRecords } from './records.js'

it('imports effective organization from a cold old-schema replica and preserves native edits through old-client writes and offline reopens', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'clipper-organization-upgrade-'))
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
		await oldDb
			.insert(
				legacyApp.organizationOperations,
				{ libraryId: ownerId, documentId, field: 'status', value: 'archive', parents: '[]' },
				{ id: revision }
			)
			.wait({ tier: 'local' })
		await oldDb
			.insert(legacyApp.organizationOperations, {
				libraryId: ownerId,
				documentId,
				field: 'trashed',
				value: 'true',
				parents: '[]'
			})
			.wait({ tier: 'local' })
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
			await db.one(app.libraryDocuments.where({ id: documentId }), { tier: ReadTier.LocalFirst })
		).toMatchObject({
			readingStatus: 'archive',
			trashed: true,
			isFavorite: null,
			readingProgress: 0.4
		})
		await db
			.update(app.libraryDocuments, documentId, {
				readingStatus: 'later',
				isFavorite: true,
				trashed: false
			})
			.wait({ tier: 'local' })
		await session.close({ timeoutMs: 0 })
		session = await openOld()
		db = session.getSnapshot().client?.db
		if (!db) throw new Error('Missing old-schema reopen')
		await db.disconnect()
		await db.update(legacyApp.libraries, ownerId, { bootstrapVersion: '1' }).wait({ tier: 'local' })
		await db
			.update(legacyApp.libraryDocuments, documentId, {
				status: 'trashed',
				previousStatus: 'inbox',
				favorite: false
			})
			.wait({ tier: 'local' })
		await db
			.insert(legacyApp.organizationOperations, {
				libraryId: ownerId,
				documentId,
				field: 'status',
				value: 'inbox',
				parents: JSON.stringify([revision])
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
			await db.one(app.libraryDocuments.where({ id: documentId }), { tier: ReadTier.LocalFirst })
		).toMatchObject({
			readingStatus: 'later',
			isFavorite: true,
			trashed: false,
			readingProgress: 0.4
		})
		expect(
			await db.one(app.organizationOperations.where({ id: revision }), {
				tier: ReadTier.LocalFirst
			})
		).toMatchObject({ value: 'archive', parents: '[]' })
		expect(
			await db.all(app.organizationOperations.where({ libraryId: ownerId }), {
				tier: ReadTier.LocalFirst
			})
		).toHaveLength(3)
	} finally {
		await session?.close({ timeoutMs: 0 })
		await rm(directory, { recursive: true, force: true })
	}
})
