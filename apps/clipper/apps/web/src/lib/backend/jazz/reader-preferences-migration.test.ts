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

it('upgrades a cold prior-schema local replica and preserves effective preferences across offline disk reopens', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'clipper-preferences-upgrade-'))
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
		await oldDb
			.insert(
				legacyApp.readerOperations,
				{ libraryId: ownerId, field: 'theme', value: '"dark"', parents: '[]' },
				{ id: revision }
			)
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
			createActor(records.reader.initialize, {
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
			await db.one(app.libraries.where({ id: ownerId }), { tier: ReadTier.LocalFirst })
		).toMatchObject({ readerTheme: 'dark', readerSize: null })
		await db
			.update(app.libraries, ownerId, { readerTheme: 'light', readerFont: 'serif', readerSize: 26 })
			.wait({ tier: 'local' })
		await session.close({ timeoutMs: 0 })
		session = await openOld()
		db = session.getSnapshot().client?.db
		if (!db) throw new Error('Missing old-schema reopen')
		await db.disconnect()
		await db.update(legacyApp.libraries, ownerId, { bootstrapVersion: '1' }).wait({ tier: 'local' })
		await db
			.insert(legacyApp.readerOperations, {
				libraryId: ownerId,
				field: 'font',
				value: '"sans"',
				parents: '[]'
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
			createActor(reopened.reader.initialize, {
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
			await db.one(app.libraries.where({ id: ownerId }), { tier: ReadTier.LocalFirst })
		).toMatchObject({
			readerTheme: 'light',
			readerFont: 'serif',
			readerSize: 26,
			readerWidth: null
		})
		expect(
			await db.one(app.readerOperations.where({ id: revision }), { tier: ReadTier.LocalFirst })
		).toMatchObject({ value: '"dark"', parents: '[]' })
		expect(
			await db.all(app.readerOperations.where({ libraryId: ownerId }), {
				tier: ReadTier.LocalFirst
			})
		).toHaveLength(2)
	} finally {
		await session?.close({ timeoutMs: 0 })
		await rm(directory, { recursive: true, force: true })
	}
})
