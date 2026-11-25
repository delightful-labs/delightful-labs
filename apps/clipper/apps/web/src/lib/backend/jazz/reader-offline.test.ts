import { expect, it } from 'vitest'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createActor, toPromise } from 'xstate'
import { createJazz, createJazzClient, acceptDeviceAccounts, sqlite } from 'jazz-tools/backend'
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
		store: sqlite({ path: join(directory, 'authority') }),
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
it('reconciles independent native organization and preferences, same-field conflicts, and progress after both offline replicas restart', async () => {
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
		second = await createJazzClient(config('second'))
		expect(second.getSnapshot().user?.accountId).toBe(owner)
		const secondDb = second.getSnapshot().client?.db
		if (!secondDb) throw new Error('Missing second replica')
		await secondDb.one(app.libraries.where({ id: owner }), { tier: ReadTier.Remote })
		const query = app.libraryDocuments.where({ id: saved.operationId })
		expect(await secondDb.one(query, { tier: ReadTier.Remote })).toMatchObject({
			readingProgress: 0,
			resumePosition: []
		})
		await secondDb.one(app.libraryDocuments.where({ id: other.operationId }), {
			tier: ReadTier.Remote
		})
		await Promise.all([firstDb.disconnect(), secondDb.disconnect()])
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
		await organize(firstDb, owner, { id: saved.operationId, field: 'status', value: 'later' })
		await organize(firstDb, owner, { id: saved.operationId, field: 'favorite', value: true })
		await organize(secondDb, owner, { id: saved.operationId, field: 'trashed', value: true })
		await organize(firstDb, owner, { id: other.operationId, field: 'status', value: 'later' })
		await organize(secondDb, owner, { id: other.operationId, field: 'status', value: 'archive' })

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
			readingStatus: 'later',
			isFavorite: true,
			trashed: false
		})
		expect(await reopenedSecond.one(query, { tier: ReadTier.LocalFirst })).toMatchObject({
			readingStatus: 'inbox',
			isFavorite: false,
			trashed: true
		})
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
		expect(
			await reopenedFirst.all(app.readerOperations.where({ libraryId: owner }), {
				tier: ReadTier.Remote
			})
		).toEqual([])

		for (const db of [reopenedFirst, reopenedSecond]) {
			await expect
				.poll(() => db.one(query, { tier: ReadTier.Remote }), { timeout: 10_000 })
				.toMatchObject({ readingStatus: 'later', isFavorite: true, trashed: true })
			expect(
				await db.all(app.organizationOperations.where({ libraryId: owner }), {
					tier: ReadTier.Remote
				})
			).toEqual([])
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
						converged: a?.readingStatus === b?.readingStatus,
						valid: a?.readingStatus === 'later' || a?.readingStatus === 'archive'
					}
				},
				{ timeout: 10_000 }
			)
			.toEqual({ converged: true, valid: true })

		for (const db of [reopenedFirst, reopenedSecond])
			await expect
				.poll(() => readPosition(db, owner, saved.operationId), { timeout: 10_000 })
				.toMatchObject({
					readingProgress: 0.8,
					resumePosition: { offset: 20, interactedAt: later }
				})
	} finally {
		for (const release of releases) release()
		await Promise.all([first?.close({ timeoutMs: 0 }), second?.close({ timeoutMs: 0 })])
		await authority?.stop()
		await rm(directory, { recursive: true, force: true })
	}
}, 30_000)
