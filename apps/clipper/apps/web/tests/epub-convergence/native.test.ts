import { getJazzBackendDb } from 'delightful-local-first/backend/jazz/hosted-client'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { ReadTier, type Db } from 'jazz-tools'
import {
	acceptDeviceAccounts,
	createJazz,
	createJazzClient,
	files,
	sqlite,
	type BackendClientSession,
	type JazzClientConfig
} from 'jazz-tools/backend'
import { scopedId } from '../../src/lib/capture/scoped-id.js'
import { app, permissions } from './fixture.js'

async function startAuthority(directory: string, port = 0) {
	const server = createServer((request, response) => backend.nodeHandler(request, response))
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject)
		server.listen(port, '127.0.0.1', resolve)
	})
	const address = server.address()
	if (!address || typeof address === 'string') throw new Error('Missing fixture port')
	const origin = `http://127.0.0.1:${address.port}`
	const serverUrl = `${origin}/jazz`
	const backend = createJazz({
		app,
		permissions,
		store: sqlite({ path: join(directory, 'authority'), blobs: files() }),
		authenticate: acceptDeviceAccounts,
		publicUrl: [serverUrl],
		allowedOrigins: [origin]
	})
	try {
		await backend.attach(server)
		await backend.ready()
	} catch (error) {
		try {
			await backend.close()
		} finally {
			server.closeAllConnections()
			await new Promise<void>((resolve) => server.close(() => resolve()))
		}
		throw error
	}
	return {
		db: await getJazzBackendDb(backend),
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

function replica(session: BackendClientSession) {
	const snapshot = session.getSnapshot()
	if (!snapshot.client?.db || !snapshot.user?.accountId) throw new Error('Missing native replica')
	return { db: snapshot.client.db, owner: snapshot.user.accountId }
}

async function closeSessions(sessions: (BackendClientSession | undefined)[]) {
	const results = await Promise.allSettled(
		sessions.map((session) => session?.close({ timeoutMs: 0 }))
	)
	for (const result of results) if (result.status === 'rejected') throw result.reason
}

async function importIdentity(db: Db, libraryId: string, archiveHash: string) {
	const id = await scopedId(['clipper.epub-proof.document.1', libraryId, archiveHash])
	// This is the candidate under review. Crucially, no mutable field or default
	// value is present in this write. Whether native defaults make it valid and
	// preserve later edits is the question this experiment must answer.
	await db.upsert(app.books, id, { libraryId, archiveHash }).wait({ tier: 'local' })
	return id
}

async function annotate(db: Db, libraryId: string, documentId: string) {
	const highlightId = crypto.randomUUID()
	const noteIds = [crypto.randomUUID(), crypto.randomUUID()]
	const tx = db.beginTransaction()
	tx.insert(
		app.highlights,
		{ libraryId, documentId, selector: 'chapter-1:2:18' },
		{ id: highlightId }
	)
	for (const [index, id] of noteIds.entries())
		tx.insert(
			app.notes,
			{
				libraryId,
				documentId,
				highlightId: index === 0 ? null : highlightId,
				text: 'Same text, independently created note 😀'
			},
			{ id }
		)
	await tx.commit().wait({ tier: 'local' })
	return { highlightId, noteIds }
}

const scenarios = [
	{ name: 'both devices read', secondReads: true },
	{ name: 'late second import without reading', secondReads: false }
]
const orders = ['first', 'second']

for (const scenario of scenarios)
	for (const firstOnline of orders)
		it(`${scenario.name}: preserves annotations and user edits after restart with ${firstOnline} syncing first`, async () => {
			const directory = await mkdtemp(join(tmpdir(), 'clipper-epub-convergence-'))
			let authority: Awaited<ReturnType<typeof startAuthority>> | undefined
			let first: BackendClientSession | undefined
			let second: BackendClientSession | undefined
			let stranger: BackendClientSession | undefined
			let identity: string | null = null
			try {
				authority = await startAuthority(directory)
				const { serverUrl, appId, port } = authority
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
				first = await createJazzClient(config('first'))
				const a = replica(first)
				await a.db.upsert(app.libraries, a.owner, { ownerId: a.owner }).wait({ tier: 'global' })
				second = await createJazzClient(config('second'))
				const b = replica(second)
				expect(b.owner).toBe(a.owner)
				await b.db.one(app.libraries.where({ id: a.owner }), { tier: ReadTier.Remote })
				await Promise.all([a.db.disconnect(), b.db.disconnect()])

				const archiveHash = 'f'.repeat(64)
				const documentId = await importIdentity(a.db, a.owner, archiveHash)
				const book = app.books.where({ id: documentId, libraryId: a.owner })
				expect(await a.db.one(book, { tier: ReadTier.LocalFirst })).toMatchObject({
					readingProgress: 0,
					resumePosition: null,
					status: 'inbox',
					favorite: false,
					trashed: false
				})
				const aAnnotations = await annotate(a.db, a.owner, documentId)
				await a.db
					.update(app.books, documentId, {
						readingProgress: 0.8,
						resumePosition: 'chapter-8:80',
						status: 'later',
						favorite: true,
						trashed: true
					})
					.wait({ tier: 'local' })
				// B has never observed the book or A's edits and imports after them.
				expect(await b.db.one(book, { tier: ReadTier.LocalFirst })).toBeNull()
				expect(await importIdentity(b.db, b.owner, archiveHash)).toBe(documentId)
				const bAnnotations = await annotate(b.db, b.owner, documentId)
				if (scenario.secondReads)
					await b.db
						.update(app.books, documentId, {
							readingProgress: 0.2,
							resumePosition: 'chapter-2:20'
						})
						.wait({ tier: 'local' })

				await Promise.all([first.close({ timeoutMs: 0 }), second.close({ timeoutMs: 0 })])
				first = undefined
				second = undefined
				await authority.stop()
				authority = undefined
				first = await createJazzClient(config('first'))
				second = await createJazzClient(config('second'))
				const reopenedA = replica(first)
				const reopenedB = replica(second)
				await Promise.all([reopenedA.db.disconnect(), reopenedB.db.disconnect()])
				for (const current of [reopenedA, reopenedB]) {
					expect(current.owner).toBe(a.owner)
					expect(
						await current.db.all(app.notes.where({ documentId }), { tier: ReadTier.LocalFirst })
					).toHaveLength(2)
				}
				expect(await reopenedA.db.one(book, { tier: ReadTier.LocalFirst })).toMatchObject({
					readingProgress: 0.8,
					resumePosition: 'chapter-8:80',
					status: 'later',
					favorite: true,
					trashed: true
				})
				expect(await reopenedB.db.one(book, { tier: ReadTier.LocalFirst })).toMatchObject({
					readingProgress: scenario.secondReads ? 0.2 : 0,
					resumePosition: scenario.secondReads ? 'chapter-2:20' : null
				})

				authority = await startAuthority(directory, port)
				expect(authority.appId).toBe(appId)
				const authoritativeDb = authority.db
				const ordered = firstOnline === 'first' ? [reopenedA, reopenedB] : [reopenedB, reopenedA]
				for (const [index, current] of ordered.entries()) {
					await current.db.reconnect()
					// Observe authority acceptance before reconnecting the other replica.
					// Local optimistic rows alone cannot establish upload order.
					await expect
						.poll(async () => (await authoritativeDb.all(app.notes.where({ documentId }))).length, {
							timeout: 10000
						})
						.toBe((index + 1) * 2)
					await expect
						.poll(
							async () =>
								(await current.db.all(app.notes.where({ documentId }), { tier: ReadTier.Remote }))
									.length,
							{ timeout: 10000 }
						)
						.toBe((index + 1) * 2)
				}
				for (const current of [reopenedA, reopenedB]) {
					await expect
						.poll(() => current.db.one(book, { tier: ReadTier.Remote }), { timeout: 10000 })
						.toMatchObject({ status: 'later', favorite: true, trashed: true })
					const rows = await current.db.all(app.books.where({ libraryId: a.owner }), {
						tier: ReadTier.Remote
					})
					expect(rows.map((row) => row.id)).toEqual([documentId])
					const notes = await current.db.all(app.notes.where({ documentId }), {
						tier: ReadTier.Remote
					})
					expect(notes.map((row) => row.id).sort()).toEqual(
						[...aAnnotations.noteIds, ...bAnnotations.noteIds].sort()
					)
					expect(notes.filter((row) => row.highlightId === null)).toHaveLength(2)
					expect(
						notes.every((row) => row.text === 'Same text, independently created note 😀')
					).toBe(true)
					expect(notes.find((row) => row.id === aAnnotations.noteIds[1])?.highlightId).toBe(
						aAnnotations.highlightId
					)
					expect(notes.find((row) => row.id === bAnnotations.noteIds[1])?.highlightId).toBe(
						bAnnotations.highlightId
					)
					const highlights = await current.db.all(app.highlights.where({ documentId }), {
						tier: ReadTier.Remote
					})
					expect(highlights.map((row) => row.id).sort()).toEqual(
						[aAnnotations.highlightId, bAnnotations.highlightId].sort()
					)
				}
				await expect
					.poll(
						async () => {
							const left = await reopenedA.db.one(book, { tier: ReadTier.Remote })
							const right = await reopenedB.db.one(book, { tier: ReadTier.Remote })
							const candidates = [
								{ readingProgress: 0.8, resumePosition: 'chapter-8:80' },
								...(scenario.secondReads
									? [{ readingProgress: 0.2, resumePosition: 'chapter-2:20' }]
									: [])
							]
							return {
								same:
									left?.readingProgress === right?.readingProgress &&
									left?.resumePosition === right?.resumePosition,
								valid: candidates.some(
									(candidate) =>
										candidate.readingProgress === left?.readingProgress &&
										candidate.resumePosition === left?.resumePosition
								)
							}
						},
						{ timeout: 10000 }
					)
					.toEqual({ same: true, valid: true })

				const beforeRepeat = await reopenedA.db.one(book, { tier: ReadTier.Remote })
				await importIdentity(reopenedA.db, a.owner, archiveHash)
				expect(await reopenedA.db.one(book, { tier: ReadTier.LocalFirst })).toEqual(beforeRepeat)

				let strangerIdentity: string | null = null
				stranger = await createJazzClient({
					...config('stranger'),
					store: {
						read: async () => strangerIdentity,
						update: async (transform: (current: string | null) => string) => {
							strangerIdentity = transform(strangerIdentity)
						}
					}
				})
				const foreign = replica(stranger)
				expect(await foreign.db.one(book, { tier: ReadTier.Remote })).toBeNull()
				await expect(
					foreign.db
						.upsert(app.books, documentId, {
							libraryId: a.owner,
							archiveHash
						})
						.wait({ tier: 'global' })
				).rejects.toThrow()
			} finally {
				try {
					await closeSessions([first, second, stranger])
				} finally {
					try {
						await authority?.stop()
					} finally {
						await rm(directory, { recursive: true, force: true })
					}
				}
			}
		})
