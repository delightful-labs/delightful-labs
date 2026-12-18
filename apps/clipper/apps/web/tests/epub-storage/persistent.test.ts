import { getJazzBackendDb } from 'delightful-local-first/backend/jazz/hosted-client'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { ReadTier } from 'jazz-tools'
import { createActor, toPromise } from 'xstate'
import { createAnnotationRecords } from '../../src/lib/backend/jazz/annotations.js'
import {
	annotationChapterSchema,
	type AnnotationMutation
} from '../../src/lib/annotations/schema.js'
import { createReaderRecords } from '../../src/lib/backend/jazz/reader.js'
import { encodeResumePosition, type BookResumePosition } from '../../src/lib/reader/schema.js'
import {
	createJazz,
	createJazzClient,
	acceptDeviceAccounts,
	files,
	sqlite,
	type BackendClientSession,
	type JazzClientConfig
} from 'jazz-tools/backend'
import { app } from '../../src/lib/backend/jazz/jazz.generated.js'
import permissions from '../../src/lib/backend/jazz/jazz.permissions.json' with { type: 'json' }
import { createEpubRecords, insertPreparedEpub } from '../../src/lib/backend/jazz/epubs.js'
import { draftFor } from './fixtures.js'

async function authority(directory: string, port = 0) {
	const server = createServer((request, response) => backend.nodeHandler(request, response))
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject)
		server.listen(port, '127.0.0.1', resolve)
	})
	const address = server.address()
	if (!address || typeof address === 'string') throw new Error('No native fixture port')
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
	try {
		await backend.attach(server)
		await backend.ready()
	} catch (error) {
		await backend.close()
		server.closeAllConnections()
		await new Promise<void>((resolve) => server.close(() => resolve()))
		throw error
	}
	return {
		db: await getJazzBackendDb(backend),
		port: address.port,
		appId: backend.appId,
		serverUrl,
		close: async () => {
			await backend.close()
			server.closeAllConnections()
			await new Promise<void>((resolve, reject) =>
				server.close((error) => (error ? reject(error) : resolve()))
			)
		}
	}
}
function replica(session: BackendClientSession) {
	const state = session.getSnapshot()
	if (!state.client?.db || !state.user?.accountId) throw new Error('No native replica')
	return { db: state.client.db, libraryId: state.user.accountId }
}

async function closeSessions(sessions: (BackendClientSession | undefined)[]) {
	const closed = await Promise.allSettled(
		sessions.map((session) => session?.close({ timeoutMs: 0 }))
	)
	for (const result of closed) if (result.status === 'rejected') throw result.reason
}

for (const firstOnline of ['first', 'second'])
	it(`preserves a complete book and intervening edits after offline restart with ${firstOnline} syncing first`, async () => {
		const directory = await mkdtemp(join(tmpdir(), 'clipper-epub-storage-'))
		let service: Awaited<ReturnType<typeof authority>> | undefined
		let first: BackendClientSession | undefined, second: BackendClientSession | undefined
		let identity: string | null = null
		try {
			service = await authority(directory)
			const { serverUrl, appId, port } = service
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
					update: async (transform: (value: string | null) => string) => {
						identity = transform(identity)
					}
				}
			})
			first = await createJazzClient(config('first'))
			const a = replica(first)
			await a.db
				.upsert(app.libraries, a.libraryId, { ownerId: a.libraryId, bootstrapVersion: '1' })
				.wait({ tier: 'global' })
			second = await createJazzClient(config('second'))
			const b = replica(second)
			expect(b.libraryId).toBe(a.libraryId)
			await b.db.one(app.libraries.where({ id: a.libraryId }), { tier: ReadTier.Remote })
			await Promise.all([a.db.disconnect(), b.db.disconnect()])
			const draft = await draftFor(a.libraryId)
			const chapter = draft.chapters.find(
				(entry) => entry.chapter.linear && entry.chapter.text.length > 100
			)
			if (!chapter) throw new Error('Missing position fixture chapter')
			const anchor: BookResumePosition = {
				version: 2,
				chapterId: chapter.id,
				path: chapter.chapter.path,
				preparationVersion: chapter.chapter.preparationVersion,
				textHash: chapter.chapter.textHash,
				offset: 10,
				quote: chapter.chapter.text.slice(10, 90),
				prefix: chapter.chapter.text.slice(0, 10),
				suffix: chapter.chapter.text.slice(90, 114),
				interactedAt: new Date('2026-12-02T12:00:00.000Z')
			}
			const noteIds = [crypto.randomUUID(), crypto.randomUUID()],
				highlightIds: string[] = [],
				attachedIds: string[] = []
			for (const [index, current] of [a, b].entries()) {
				expect(
					await current.db.one(app.epubs.where({ id: draft.epubId }), { tier: ReadTier.LocalFirst })
				).toBeNull()
				const tx = current.db.beginTransaction()
				insertPreparedEpub(tx, draft)
				const noteId = noteIds[index]
				if (!noteId) throw new Error('Missing import marker')
				tx.insert(
					app.notes,
					{
						libraryId: current.libraryId,
						documentId: draft.documentId,
						text: `Atomic import marker ${index}`,
						source: ''
					},
					{ id: noteId }
				)
				await tx.commit().wait({ tier: 'local' })
				const annotations = createAnnotationRecords(current.db, current.libraryId, () => true)
				const mutate = async (command: AnnotationMutation) => {
					const prepared = await annotations.prepare(command)
					const result = await toPromise(
						createActor(annotations.stage, {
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
					return prepared.id
				}
				const highlightId = await mutate({
					type: 'HIGHLIGHT',
					documentId: draft.documentId,
					chapter: annotationChapterSchema.parse({
						...chapter.chapter,
						id: chapter.id,
						epubId: draft.epubId
					}),
					text: chapter.chapter.text,
					start: 10 + index,
					end: 60 + index
				})
				highlightIds.push(highlightId)
				const attachedId = await mutate({
					type: 'ADD_NOTE',
					documentId: draft.documentId,
					highlightId
				})
				attachedIds.push(attachedId)
				await mutate({
					type: 'EDIT_NOTE',
					documentId: draft.documentId,
					id: attachedId,
					text: `Passage note ${index}`,
					editedFrom: ''
				})
				{
					const operationId = crypto.randomUUID()
					const result = await toPromise(
						createActor(createReaderRecords(current.db, current.libraryId, () => true).stage, {
							input: {
								attempt: {
									operationId,
									workspaceId: operationId,
									membershipId: operationId,
									draft: {
										documentId: draft.documentId,
										field: 'position',
										value:
											index === 0
												? { ...anchor, progress: 0.6 }
												: {
														...anchor,
														offset: 20,
														quote: chapter.chapter.text.slice(20, 100),
														prefix: chapter.chapter.text.slice(0, 20),
														suffix: chapter.chapter.text.slice(100, 124),
														interactedAt: new Date('2026-12-03T12:00:00.000Z'),
														progress: 0.2
													}
									}
								}
							}
						}).start()
					)
					expect(result.settlement.kind).toBe('locallyPersisted')
					await mutate({
						type: 'EDIT_NOTE',
						documentId: draft.documentId,
						id: noteId,
						text: `After position ${index}`,
						editedFrom: `Atomic import marker ${index}`
					})
					if (index === 0)
						await current.db
							.update(app.libraryDocuments, draft.documentId, {
								favorite: true,
								trashed: true
							})
							.wait({ tier: 'local' })
				}
			}
			await Promise.all([first.close({ timeoutMs: 0 }), second.close({ timeoutMs: 0 })])
			first = undefined
			second = undefined
			await service.close()
			service = undefined
			first = await createJazzClient(config('first'))
			second = await createJazzClient(config('second'))
			const reopened = [replica(first), replica(second)]
			expect(
				await replica(first).db.one(app.libraryDocuments.where({ id: draft.documentId }), {
					tier: ReadTier.LocalFirst
				})
			).toMatchObject({
				readingProgress: 0.6,
				epubResumePosition: encodeResumePosition(anchor),
				resumePosition: null
			})
			await Promise.all(reopened.map((current) => current.db.disconnect()))
			for (const current of reopened) {
				const records = createEpubRecords(current.db, current.libraryId, () => true)
				expect((await records.archive(draft.epubId))?.payload).toEqual(draft.archive)
				expect(await records.chapters(draft.epubId)).toHaveLength(draft.chapters.length)
				expect(
					await current.db.all(app.highlights.where({ documentId: draft.documentId }), {
						tier: ReadTier.LocalFirst
					})
				).toMatchObject([{ source: '' }])
				expect(
					await current.db.all(app.highlightAnchors.where({ documentId: draft.documentId }), {
						tier: ReadTier.LocalFirst
					})
				).toMatchObject([
					{ chapterId: chapter.id, epubId: draft.epubId, textHash: chapter.chapter.textHash }
				])
			}
			service = await authority(directory, port)
			expect(service.appId).toBe(appId)
			const backend = service.db
			const order = firstOnline === 'first' ? reopened : [...reopened].reverse()
			for (const [index, current] of order.entries()) {
				await current.db.reconnect()
				await expect
					.poll(
						async () =>
							(await backend.all(app.notes.where({ documentId: draft.documentId }))).length,
						{ timeout: 15000 }
					)
					.toBe((index + 1) * 2)
				const importedIndex = firstOnline === 'first' ? index : 1 - index
				const markerId = noteIds[importedIndex]
				if (!markerId) throw new Error('Missing replica marker')
				await expect
					.poll(async () => (await backend.one(app.notes.where({ id: markerId })))?.text)
					.toBe(`After position ${importedIndex}`)
			}
			const winner = await backend.one(app.libraryDocuments.where({ id: draft.documentId }))
			if (!winner?.epubResumePosition) throw new Error('Missing native resume winner')
			expect([10, 20]).toContain(winner.epubResumePosition.offset)
			expect(winner.readingProgress).toBe(winner.epubResumePosition.offset === 10 ? 0.6 : 0.2)
			for (const current of reopened) {
				await expect
					.poll(
						() =>
							current.db.one(app.libraryDocuments.where({ id: draft.documentId }), {
								tier: ReadTier.Remote
							}),
						{ timeout: 15000 }
					)
					.toMatchObject({
						readingProgress: winner.readingProgress,
						epubResumePosition: winner.epubResumePosition,
						resumePosition: null,
						favorite: true,
						trashed: true
					})
				expect(
					await current.db.all(app.epubs.where({ libraryId: a.libraryId }), {
						tier: ReadTier.Remote
					})
				).toHaveLength(1)
				expect(
					(
						await current.db.all(
							app.libraryDocuments.where({ libraryId: a.libraryId }).select('id'),
							{ tier: ReadTier.Remote }
						)
					).map((document) => document.id)
				).toEqual([draft.documentId])
				expect(
					await current.db.all(app.epubChapters.where({ epubId: draft.epubId }), {
						tier: ReadTier.Remote
					})
				).toHaveLength(draft.chapters.length)
				expect(
					(
						await current.db.all(app.highlights.where({ documentId: draft.documentId }), {
							tier: ReadTier.Remote
						})
					)
						.map((highlight) => highlight.id)
						.sort()
				).toEqual([...highlightIds].sort())
				expect(
					(
						await current.db.all(app.notes.where({ documentId: draft.documentId }), {
							tier: ReadTier.Remote
						})
					).map((note) => note.source)
				).toEqual(['', '', '', ''])
				expect(
					(
						await current.db.all(app.notes.where({ documentId: draft.documentId }), {
							tier: ReadTier.Remote
						})
					)
						.map((note) => note.id)
						.sort()
				).toEqual([...noteIds, ...attachedIds].sort())
			}
		} finally {
			try {
				await closeSessions([first, second])
			} finally {
				try {
					await service?.close()
				} finally {
					await rm(directory, { recursive: true, force: true })
				}
			}
		}
	})
