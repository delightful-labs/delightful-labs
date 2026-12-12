import { isDeepStrictEqual } from 'node:util'
import { encodeResumePosition } from '../../reader/schema.js'
import { expect, it } from 'vitest'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createActor, toPromise } from 'xstate'
import {
	createJazz,
	createJazzClient,
	acceptDeviceAccounts,
	files,
	sqlite
} from 'jazz-tools/backend'
import type { BackendClientSession, JazzClientConfig } from 'jazz-tools/backend'
import { ReadTier, type Db } from 'jazz-tools'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { createLibraryRecords } from './records.js'
import type { ReaderChange, ReaderDocumentState } from '../../reader/schema.js'

async function startAuthority(directory: string, port = 0) {
	const server = createServer((request, response) => backend.nodeHandler(request, response))
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject)
		server.listen(port, '127.0.0.1', resolve)
	})
	const address = server.address()
	if (!address || typeof address === 'string') throw new Error('Missing disposable authority port')
	const origin = `http://127.0.0.1:${address.port}`,
		serverUrl = `${origin}/jazz`
	const backend = createJazz({
		app,
		permissions,
		store: sqlite({ path: join(directory, 'authority'), blobs: files() }),
		authenticate: acceptDeviceAccounts,
		publicUrl: [serverUrl],
		allowedOrigins: [origin]
	})
	await backend.attach(server)
	await backend.ready()
	return {
		serverUrl,
		port: address.port,
		appId: backend.appId,
		stop: async () => {
			await backend.close()
			server.closeAllConnections()
			await new Promise<void>((resolve, reject) =>
				server.close((error) => (error ? reject(error) : resolve()))
			)
		}
	}
}
async function readPosition(db: Db, owner: string, id: string) {
	const observed = Promise.withResolvers<ReaderDocumentState>()
	const release = createLibraryRecords(db, owner, () => true).reader.capability.subscribeDocuments(
		(rows) => {
			const row = rows.find((value) => value.id === id)
			if (row) observed.resolve(row)
		},
		() => observed.reject(new Error('Reading observation failed'))
	)
	try {
		return await observed.promise
	} finally {
		release()
	}
}
async function organize(
	db: Db,
	ownerId: string,
	request: import('../../capture/organization.js').OrganizationRequest
) {
	const result = await toPromise(
		createActor(createLibraryRecords(db, ownerId, () => true).articles.organization.machine, {
			input: request
		}).start()
	)
	expect(result.kind).toBe('saved')
}
it('reconciles native tag creation, independent/opposite memberships, organization, preferences and progress after both offline replicas restart', async () => {
	const releases: (() => void)[] = []
	const directory = await mkdtemp(join(tmpdir(), 'clipper-reader-offline-'))
	let authority: Awaited<ReturnType<typeof startAuthority>> | undefined =
		await startAuthority(directory)
	const { serverUrl, appId, port } = authority
	let first: BackendClientSession | undefined,
		second: BackendClientSession | undefined,
		identity: string | null = null
	const config = (name: string): JazzClientConfig => ({
		app,
		permissions,
		serverUrl,
		appId,
		driver: { type: 'persistent', dataPath: join(directory, name) },
		initial: 'device',
		env: 'test',
		store: {
			read: async () => identity,
			update: async (transform: (current: string | null) => string) => {
				identity = transform(identity)
			}
		}
	})

	try {
		first = await createJazzClient(config('first'))
		const owner = first.getSnapshot().user?.accountId,
			firstDb = first.getSnapshot().client?.db
		if (!owner || !firstDb) throw new Error('Missing first replica')
		await firstDb
			.insert(app.libraries, { ownerId: owner, bootstrapVersion: '1' }, { id: owner })
			.wait({ tier: 'global' })
		const saved = await toPromise(
			createActor(createLibraryRecords(firstDb, owner, () => true).articles.saveMachine, {
				input: { url: 'https://example.com/reading' }
			}).start()
		)
		if (saved.kind !== 'saved') throw new Error('Expected saved Document')
		await Promise.all(saved.receipts.map((receipt) => receipt.global()))
		const other = await toPromise(
			createActor(createLibraryRecords(firstDb, owner, () => true).articles.saveMachine, {
				input: { url: 'https://example.com/organization-conflict' }
			}).start()
		)
		if (other.kind !== 'saved') throw new Error('Expected second saved Document')
		await Promise.all(other.receipts.map((receipt) => receipt.global()))
		const toggleId = crypto.randomUUID(),
			sharedTagId = crypto.randomUUID()
		await organize(firstDb, owner, {
			id: saved.operationId,
			field: 'tag',
			value: sharedTagId,
			name: 'Straße',
			assigned: true
		})
		const sharedLink = await firstDb.one(
			app.documentTags.where({ documentId: saved.operationId, tagId: sharedTagId }),
			{ tier: ReadTier.Remote }
		)
		if (!sharedLink) throw new Error('Missing shared assignment')
		const shared = { tagId: sharedTagId, membershipId: sharedLink.id }
		await organize(firstDb, owner, {
			id: saved.operationId,
			field: 'tag',
			value: sharedTagId,
			assigned: false
		})
		await organize(firstDb, owner, {
			id: saved.operationId,
			field: 'tag',
			value: toggleId,
			name: 'Toggle',
			assigned: true
		})
		second = await createJazzClient(config('second'))
		expect(second.getSnapshot().user?.accountId).toBe(owner)
		const secondDb = second.getSnapshot().client?.db
		if (!secondDb) throw new Error('Missing second replica')
		await secondDb.one(app.libraries.where({ id: owner }), { tier: ReadTier.Remote })
		const query = app.libraryDocuments.where({ id: saved.operationId })
		expect(await secondDb.one(query, { tier: ReadTier.Remote })).toMatchObject({
			readingProgress: 0,
			resumePosition: null
		})
		await secondDb.one(app.libraryDocuments.where({ id: other.operationId }), {
			tier: ReadTier.Remote
		})
		await secondDb.all(app.tags.where({ libraryId: owner }), { tier: ReadTier.Remote })
		await secondDb.all(app.documentTags.where({ libraryId: owner }), { tier: ReadTier.Remote })
		await Promise.all([firstDb.disconnect(), secondDb.disconnect()])

		await organize(firstDb, owner, { id: saved.operationId, field: 'status', value: 'later' })
		await organize(firstDb, owner, { id: saved.operationId, field: 'favorite', value: true })
		await organize(secondDb, owner, { id: saved.operationId, field: 'trashed', value: true })
		await organize(firstDb, owner, { id: other.operationId, field: 'status', value: 'later' })
		await organize(secondDb, owner, { id: other.operationId, field: 'status', value: 'archive' })

		// Both replicas select the same persisted tag ID while offline.
		await organize(firstDb, owner, {
			id: saved.operationId,
			field: 'tag',
			value: sharedTagId,
			assigned: true
		})
		await organize(secondDb, owner, {
			id: saved.operationId,
			field: 'tag',
			value: sharedTagId,
			assigned: true
		})
		await organize(firstDb, owner, {
			id: saved.operationId,
			field: 'tag',
			value: crypto.randomUUID(),
			name: 'Red',
			assigned: true
		})
		await organize(secondDb, owner, {
			id: saved.operationId,
			field: 'tag',
			value: crypto.randomUUID(),
			name: 'Blue',
			assigned: true
		})
		await organize(firstDb, owner, {
			id: saved.operationId,
			field: 'tag',
			value: toggleId,
			assigned: false
		})
		await organize(firstDb, owner, {
			id: saved.operationId,
			field: 'tag',
			value: toggleId,
			assigned: true
		})
		await organize(secondDb, owner, {
			id: saved.operationId,
			field: 'tag',
			value: toggleId,
			assigned: false
		})

		async function preference(
			db: Db,
			ownerId: string,
			field: 'theme' | 'size' | 'width',
			value: 'dark' | number
		) {
			const change =
				field === 'theme'
					? ({ documentId: null, field, value: 'dark' } satisfies ReaderChange)
					: ({
							documentId: null,
							field,
							value: typeof value === 'number' ? value : 20
						} satisfies ReaderChange)
			const operationId = crypto.randomUUID()
			const result = await toPromise(
				createActor(createLibraryRecords(db, ownerId, () => true).reader.stage, {
					input: {
						attempt: {
							operationId,
							workspaceId: operationId,
							membershipId: operationId,
							draft: change
						}
					}
				}).start()
			)
			expect(result.settlement.kind).toBe('locallyPersisted')
		}
		await preference(firstDb, owner, 'theme', 'dark')
		await preference(secondDb, owner, 'size', 26)
		await preference(firstDb, owner, 'width', 72)
		await preference(secondDb, owner, 'width', 88)

		async function position(
			db: typeof firstDb,
			ownerId: string,
			progress: number,
			offset: number,
			interactedAt: Date
		) {
			if (!db) throw new Error('Missing replica')
			const id = crypto.randomUUID(),
				draft: ReaderChange = {
					documentId: saved.operationId,
					field: 'position',
					value: {
						version: 1,
						offset,
						quote: 'Reading',
						prefix: '',
						suffix: '',
						progress,
						interactedAt
					}
				}
			const result = await toPromise(
				createActor(createLibraryRecords(db, ownerId, () => true).reader.stage, {
					input: { attempt: { operationId: id, workspaceId: id, membershipId: id, draft } }
				}).start()
			)
			expect(result.settlement.kind).toBe('locallyPersisted')
		}
		const earlier = new Date('2026-11-12T12:00:00Z'),
			later = new Date('2026-11-12T12:01:00Z')
		await Promise.all([
			position(firstDb, owner, 0.8, 80, earlier),
			position(secondDb, owner, 0.2, 20, later)
		])
		await Promise.all([first.close({ timeoutMs: 0 }), second.close({ timeoutMs: 0 })])
		first = undefined
		second = undefined
		await authority.stop()
		authority = undefined
		first = await createJazzClient(config('first'))
		second = await createJazzClient(config('second'))
		const reopenedFirst = first.getSnapshot().client?.db,
			reopenedSecond = second.getSnapshot().client?.db
		if (!reopenedFirst || !reopenedSecond) throw new Error('Missing restarted replicas')
		await Promise.all([reopenedFirst.disconnect(), reopenedSecond.disconnect()])
		expect(await readPosition(reopenedFirst, owner, saved.operationId)).toMatchObject({
			readingProgress: 0.8,
			resumePosition: { offset: 80, interactedAt: earlier }
		})
		expect(await readPosition(reopenedSecond, owner, saved.operationId)).toMatchObject({
			readingProgress: 0.2,
			resumePosition: { offset: 20, interactedAt: later }
		})
		expect(await reopenedFirst.one(query, { tier: ReadTier.LocalFirst })).toMatchObject({
			status: 'later',
			favorite: true,
			trashed: false
		})
		expect(await reopenedSecond.one(query, { tier: ReadTier.LocalFirst })).toMatchObject({
			status: 'inbox',
			favorite: false,
			trashed: true
		})

		for (const db of [reopenedFirst, reopenedSecond]) {
			expect(
				await db.one(app.documentTags.where({ id: shared.membershipId }), {
					tier: ReadTier.LocalFirst
				})
			).toMatchObject({ assigned: true })
			expect(
				await db.all(app.tags.where({ libraryId: owner }), { tier: ReadTier.LocalFirst })
			).toHaveLength(3)
		}
		authority = await startAuthority(directory, port)
		for (const db of [reopenedFirst, reopenedSecond])
			releases.push(
				db.subscribe(
					query,
					{ onUpdate: () => {}, onError: () => {} },
					{ tier: ReadTier.LocalFirst }
				)
			)
		expect(
			await reopenedFirst.one(app.libraries.where({ id: owner }), { tier: ReadTier.LocalFirst })
		).toMatchObject({ readerTheme: 'dark', readerWidth: 72 })
		expect(
			await reopenedSecond.one(app.libraries.where({ id: owner }), { tier: ReadTier.LocalFirst })
		).toMatchObject({ readerSize: 26, readerWidth: 88 })
		await Promise.all([reopenedFirst.reconnect(), reopenedSecond.reconnect()])
		await expect
			.poll(
				async () => {
					const firstPreferences = await reopenedFirst.one(app.libraries.where({ id: owner }), {
						tier: ReadTier.Remote
					})
					const secondPreferences = await reopenedSecond.one(app.libraries.where({ id: owner }), {
						tier: ReadTier.Remote
					})
					return {
						first: { theme: firstPreferences?.readerTheme, size: firstPreferences?.readerSize },
						second: { theme: secondPreferences?.readerTheme, size: secondPreferences?.readerSize },
						validWidth:
							firstPreferences?.readerWidth === 72 || firstPreferences?.readerWidth === 88,
						sameWidth: firstPreferences?.readerWidth === secondPreferences?.readerWidth
					}
				},
				{ timeout: 10_000 }
			)
			.toEqual({
				first: { theme: 'dark', size: 26 },
				second: { theme: 'dark', size: 26 },
				validWidth: true,
				sameWidth: true
			})

		for (const db of [reopenedFirst, reopenedSecond]) {
			await expect
				.poll(() => db.one(query, { tier: ReadTier.Remote }), { timeout: 10_000 })
				.toMatchObject({ status: 'later', favorite: true, trashed: true })
		}
		await expect
			.poll(
				async () => {
					const a = await reopenedFirst.one(app.libraryDocuments.where({ id: other.operationId }), {
						tier: ReadTier.Remote
					})
					const b = await reopenedSecond.one(
						app.libraryDocuments.where({ id: other.operationId }),
						{ tier: ReadTier.Remote }
					)
					return {
						converged: a?.status === b?.status,
						valid: a?.status === 'later' || a?.status === 'archive'
					}
				},
				{ timeout: 10_000 }
			)
			.toEqual({ converged: true, valid: true })

		await expect
			.poll(
				async () => {
					const a = await reopenedFirst.all(
						app.tags.where({ libraryId: owner }).orderBy('id', 'asc'),
						{ tier: ReadTier.Remote }
					)
					const b = await reopenedSecond.all(
						app.tags.where({ libraryId: owner }).orderBy('id', 'asc'),
						{ tier: ReadTier.Remote }
					)
					const am = await reopenedFirst.all(
						app.documentTags.where({ libraryId: owner }).orderBy('id', 'asc'),
						{ tier: ReadTier.Remote }
					)
					const bm = await reopenedSecond.all(
						app.documentTags.where({ libraryId: owner }).orderBy('id', 'asc'),
						{ tier: ReadTier.Remote }
					)
					return {
						tags: a.map((row) => ({ id: row.id, name: row.name })),
						otherTags: b.map((row) => ({ id: row.id, name: row.name })),
						count: a.length,
						memberships: am.length,
						same: JSON.stringify(am) === JSON.stringify(bm),
						shared: am.find((row) => row.id === shared.membershipId)?.assigned,
						independent: am
							.filter(
								(row) =>
									row.tagId !== shared.tagId &&
									a.find((tag) => tag.id === row.tagId)?.name !== 'Toggle'
							)
							.every((row) => row.assigned)
					}
				},
				{ timeout: 10_000 }
			)
			.toMatchObject({ count: 4, memberships: 4, same: true, shared: true, independent: true })
		const aTags = await reopenedFirst.all(
			app.tags.where({ libraryId: owner }).orderBy('id', 'asc'),
			{ tier: ReadTier.Remote }
		)
		const bTags = await reopenedSecond.all(
			app.tags.where({ libraryId: owner }).orderBy('id', 'asc'),
			{ tier: ReadTier.Remote }
		)
		expect(aTags.map((row) => ({ id: row.id, name: row.name }))).toEqual(
			bTags.map((row) => ({ id: row.id, name: row.name }))
		)
		expect(['Straße', 'STRASSE']).toContain(aTags.find((row) => row.id === shared.tagId)?.name)

		await expect
			.poll(
				async () => {
					const a = await reopenedFirst.one(query, { tier: ReadTier.Remote })
					const b = await reopenedSecond.one(query, { tier: ReadTier.Remote })
					return {
						same: isDeepStrictEqual(
							{ progress: a?.readingProgress, position: a?.resumePosition },
							{ progress: b?.readingProgress, position: b?.resumePosition }
						),
						valid: (
							[
								{
									version: 1,
									offset: 20,
									quote: 'Reading',
									prefix: '',
									suffix: '',
									interactedAt: later,
									progress: 0.2
								},
								{
									version: 1,
									offset: 80,
									quote: 'Reading',
									prefix: '',
									suffix: '',
									interactedAt: earlier,
									progress: 0.8
								}
							] satisfies import('../../reader/schema.js').ReadingPosition[]
						).some(
							({ progress, ...candidate }) =>
								a?.readingProgress === progress &&
								isDeepStrictEqual(a?.resumePosition, encodeResumePosition(candidate))
						)
					}
				},
				{ timeout: 10_000 }
			)
			.toEqual({ same: true, valid: true })
	} finally {
		for (const release of releases) release()
		await Promise.all([first?.close({ timeoutMs: 0 }), second?.close({ timeoutMs: 0 })])
		await authority?.stop()
		await rm(directory, { recursive: true, force: true })
	}
}, 30_000)
