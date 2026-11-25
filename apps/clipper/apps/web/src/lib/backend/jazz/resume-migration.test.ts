import { expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createActor, toPromise } from 'xstate'
import { createJazzClient, type JazzClientConfig } from 'jazz-tools/backend'
import { ReadTier } from 'jazz-tools'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { app as legacyApp } from '../../../../tests/preferences-legacy/jazz.generated.js'
import legacyPermissions from '../../../../tests/preferences-legacy/jazz.permissions.json' with { type: 'json' }
import { createLibraryRecords } from './records.js'
import { encodeResumePosition, type ResumePosition } from '../../reader/schema.js'
it('imports a cold old-schema local resume and preserves a backward native edit through old writes and repeated offline disk reopen', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'clipper-resume-upgrade-'))
	let identity: string | null = null
	const common = {
		appId: crypto.randomUUID(),
		serverUrl: 'http://127.0.0.1:1',
		driver: { type: 'persistent', dataPath: directory },
		initial: 'device',
		env: 'test',
		store: {
			read: async () => identity,
			update: async (transform: (value: string | null) => string) => {
				identity = transform(identity)
			}
		}
	} satisfies Omit<JazzClientConfig, 'app' | 'permissions'>
	const openCurrent = () => createJazzClient({ ...common, app, permissions })
	const openOld = () =>
		createJazzClient({ ...common, app: legacyApp, permissions: legacyPermissions })
	let session: Awaited<ReturnType<typeof createJazzClient>> | undefined
	const old: ResumePosition = {
		version: 1,
		offset: 80,
		quote: 'Reading',
		prefix: '',
		suffix: '',
		interactedAt: new Date('2026-11-25T12:00:00.000Z')
	}
	const winner = { ...old, offset: 20, interactedAt: new Date('2026-11-25T12:01:00.000Z') }
	const native = { ...old, offset: 5, interactedAt: new Date('2026-11-20T12:00:00.000Z') }
	try {
		session = await openOld()
		const owner = session.getSnapshot().user?.accountId,
			oldDb = session.getSnapshot().client?.db,
			documentId = crypto.randomUUID()
		if (!owner || !oldDb) throw new Error('Missing old local replica')
		await oldDb.disconnect()
		await oldDb
			.insert(legacyApp.libraries, { ownerId: owner, bootstrapVersion: '1' }, { id: owner })
			.wait({ tier: 'local' })
		await oldDb
			.insert(
				legacyApp.libraryDocuments,
				{
					libraryId: owner,
					sourceUrl: null,
					readingProgress: 0.8,
					resumePosition: [
						JSON.stringify(encodeResumePosition(old)),
						JSON.stringify(encodeResumePosition(winner))
					],
					status: 'inbox',
					favorite: false,
					previousStatus: null,
					attachmentId: null
				},
				{ id: documentId }
			)
			.wait({ tier: 'local' })
		await session.close({ timeoutMs: 0 })
		session = await openCurrent()
		let db = session.getSnapshot().client?.db
		if (!db) throw new Error('Missing upgraded replica')
		await db.disconnect()
		// No warm-up query: initialization must read and import the previous on-disk schema.
		let records = createLibraryRecords(db, owner, () => true),
			operationId = crypto.randomUUID()
		const result = await toPromise(
			createActor(records.reader.initialize, {
				input: {
					attempt: {
						operationId,
						workspaceId: operationId,
						membershipId: operationId,
						draft: { libraryId: owner }
					}
				}
			}).start()
		)
		expect(result.settlement.kind).toBe('locallyPersisted')
		expect(
			await db.one(app.libraryDocuments.where({ id: documentId }), { tier: ReadTier.LocalFirst })
		).toMatchObject({ resumeLocation: encodeResumePosition(winner), readingProgress: 0.8 })
		operationId = crypto.randomUUID()
		const edited = await toPromise(
			createActor(records.reader.stage, {
				input: {
					attempt: {
						operationId,
						workspaceId: operationId,
						membershipId: operationId,
						draft: { documentId, field: 'position', value: { ...native, progress: 0.1 } }
					}
				}
			}).start()
		)
		expect(edited.settlement.kind).toBe('locallyPersisted')
		await session.close({ timeoutMs: 0 })
		session = await openOld()
		db = session.getSnapshot().client?.db
		if (!db) throw new Error('Missing old-schema reopen')
		await db.disconnect()
		await db
			.update(legacyApp.libraryDocuments, documentId, {
				resumePosition: [
					JSON.stringify(
						encodeResumePosition({
							...winner,
							offset: 99,
							interactedAt: new Date('2026-11-30T12:00:00.000Z')
						})
					)
				],
				readingProgress: 0.2
			})
			.wait({ tier: 'local' })
		await session.close({ timeoutMs: 0 })
		session = await openCurrent()
		db = session.getSnapshot().client?.db
		if (!db) throw new Error('Missing final replica')
		await db.disconnect()
		records = createLibraryRecords(db, owner, () => true)
		operationId = crypto.randomUUID()
		const repeated = await toPromise(
			createActor(records.reader.initialize, {
				input: {
					attempt: {
						operationId,
						workspaceId: operationId,
						membershipId: operationId,
						draft: { libraryId: owner }
					}
				}
			}).start()
		)
		expect(repeated.outcome).toBe('blocked')
		const row = await db.one(app.libraryDocuments.where({ id: documentId }), {
			tier: ReadTier.LocalFirst
		})
		expect(row).toMatchObject({
			resumeLocation: encodeResumePosition(native),
			readingProgress: 0.8
		})
		expect(row?.resumePosition).toHaveLength(3)
	} finally {
		await session?.close({ timeoutMs: 0 })
		await rm(directory, { recursive: true, force: true })
	}
})
