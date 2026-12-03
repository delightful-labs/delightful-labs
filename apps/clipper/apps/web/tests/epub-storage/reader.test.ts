import { afterAll, beforeAll, expect, it } from 'vitest'
import { createActor, toPromise, waitFor } from 'xstate'
import { createPolicyTestApp, type PolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { app } from '../../src/lib/backend/jazz/jazz.generated.js'
import permissions from '../../src/lib/backend/jazz/jazz.permissions.json' with { type: 'json' }
import { createBookReaderCapability } from '../../src/lib/backend/jazz/epub-reader.js'
import { insertPreparedEpub } from '../../src/lib/backend/jazz/epubs.js'
import { bookReaderMachine, selectBookReaderView } from '../../src/lib/epub/reader-machine.js'
import { draftFor } from './fixtures.js'
import { createReaderRecords } from '../../src/lib/backend/jazz/reader.js'
import {
	encodeResumePosition,
	type BookResumePosition,
	type ResumePosition,
	type ReaderChange,
	type ReaderDocumentState
} from '../../src/lib/reader/schema.js'

let fixture: PolicyTestApp
beforeAll(async () => {
	fixture = await createPolicyTestApp(app, permissions, expect)
})
afterAll(async () => {
	await fixture?.shutdown()
})
async function owner(name: string) {
	const session = {
		user_id: `book-reader-${name}`,
		authMode: 'device-account',
		claims: {}
	} satisfies PolicyTestSession
	const db = fixture.as(session),
		libraryId = fixture.accountFor(session)
	await db
		.upsert(app.libraries, libraryId, { ownerId: libraryId, bootstrapVersion: '1' })
		.wait({ tier: 'global' })
	return {
		db,
		libraryId,
		capability: createBookReaderCapability(db, libraryId, () => true, undefined)
	}
}
async function read(
	actor: ReturnType<typeof createActor<typeof bookReaderMachine>>,
	id: string,
	chapter?: string
) {
	const requestId = crypto.randomUUID()
	actor.send({ type: 'OPEN_BOOK', id, requestId, ...(chapter ? { chapter } : {}) })
	await waitFor(
		actor,
		(snapshot) => snapshot.matches('available') || snapshot.matches('unavailable')
	)
	return { view: selectBookReaderView(actor.getSnapshot()), requestId }
}
for (const name of ['epubjs-alice', 'idpf-moby-dick', 'idpf-childrens-literature'])
	it(`reads and navigates the native ${name} without writing a position`, async () => {
		const s = await owner(name),
			draft = await draftFor(s.libraryId, name)
		const tx = s.db.beginTransaction()
		insertPreparedEpub(tx, draft)
		await tx.commit().wait({ tier: 'global' })
		await s.db
			.update(app.libraryDocuments, draft.documentId, { readingProgress: 0.43 })
			.wait({ tier: 'global' })
		const actor = createActor(bookReaderMachine, { input: { capability: s.capability } }).start()
		try {
			const first = await read(actor, draft.documentId)
			if (first.view.kind !== 'available') throw new Error('Native book unavailable')
			const selected =
				draft.prepared.chapters.find((chapter) => chapter.linear) ?? draft.prepared.chapters[0]
			expect(first.view.title).toBe(draft.prepared.publication.metadata.title)
			expect(first.view.attachment).toMatchObject({
				requestId: first.requestId,
				chapterId: draft.chapters.find((entry) => entry.chapter.path === selected?.path)?.id
			})
			expect(first.view.content.chapter).toMatchObject({
				path: selected?.path,
				html: selected?.html,
				text: selected?.text,
				textHash: selected?.textHash
			})
			expect(first.view.content.resources.map((resource) => resource.path).sort()).toEqual(
				selected?.resources.map((resource) => resource.path).sort()
			)
			for (const resource of first.view.content.resources)
				expect(resource.bytes).toEqual(
					draft.prepared.resources.find((item) => item.path === resource.path)?.bytes
				)
			expect(first.view.contents.length).toBeGreaterThan(0)
			const lastPath = draft.prepared.chapters.at(-1)?.path
			const last = await read(actor, draft.documentId, lastPath)
			if (last.view.kind !== 'available') throw new Error('Last chapter unavailable')
			expect(last.view.content.chapter.path).toBe(lastPath)
			expect(last.view.generation).toBeGreaterThan(first.view.generation)
			actor.send({ type: 'CLOSE_BOOK', requestId: first.requestId })
			expect(selectBookReaderView(actor.getSnapshot()).kind).toBe('available')
			expect(
				(await s.db.one(app.libraryDocuments.where({ id: draft.documentId })))?.readingProgress
			).toBe(0.43)
			actor.send({ type: 'CLOSE_BOOK', requestId: last.requestId })
			expect(selectBookReaderView(actor.getSnapshot()).kind).toBe('idle')
		} finally {
			actor.send({ type: 'SHUTDOWN' })
			await toPromise(actor)
		}
	})

it('refuses document, chapter and raster reads from another library', async () => {
	const own = await owner('owner'),
		foreign = await owner('foreign'),
		draft = await draftFor(own.libraryId)
	const tx = own.db.beginTransaction()
	insertPreparedEpub(tx, draft)
	await tx.commit().wait({ tier: 'global' })
	const signal = new AbortController().signal
	const book = await own.capability.document(draft.documentId, signal)
	if (!book) throw new Error('Missing owner book')
	expect(await foreign.capability.document(draft.documentId, signal)).toBeNull()
	expect(await foreign.capability.metrics(book, signal)).toBeNull()
	expect(
		await foreign.capability.chapter(book, draft.prepared.chapters[0]?.path ?? '', signal)
	).toBeNull()
	expect(
		await foreign.capability.resources(
			book,
			draft.prepared.resources.slice(0, 1).map((resource) => resource.path),
			signal
		)
	).toBeNull()
})

for (const partial of ['chapter', 'resource'])
	it(`reports partial native ${partial} data as unavailable without creating replacement records`, async () => {
		const s = await owner(`partial-${partial}`),
			draft = await draftFor(s.libraryId)
		const selected =
			partial === 'resource'
				? draft.prepared.chapters.find((chapter) => chapter.resources.length)
				: draft.prepared.chapters.at(-1)
		if (!selected) throw new Error('Missing partial-read fixture chapter')
		const tx = s.db.beginTransaction()
		// Native partial-replica facts; this deliberately bypasses the import owner's complete batch.
		insertPreparedEpub(tx, {
			...draft,
			chapters:
				partial === 'chapter'
					? draft.chapters.filter((chapter) => chapter.chapter.path !== selected.path)
					: draft.chapters,
			assets: partial === 'resource' ? [] : draft.assets
		})
		await tx.commit().wait({ tier: 'global' })
		const actor = createActor(bookReaderMachine, { input: { capability: s.capability } }).start()
		try {
			const result = await read(actor, draft.documentId, selected.path)
			expect(result.view.kind).toBe('unavailable')
			expect(result.view.message?.text).toBe('book unavailable')
			expect(await s.db.all(app.epubChapters.where({ libraryId: s.libraryId }))).toHaveLength(
				partial === 'chapter' ? draft.chapters.length - 1 : draft.chapters.length
			)
		} finally {
			actor.send({ type: 'SHUTDOWN' })
			await toPromise(actor)
		}
	})

async function writePosition(s: Awaited<ReturnType<typeof owner>>, draft: ReaderChange) {
	const operationId = crypto.randomUUID()
	const result = await toPromise(
		createActor(createReaderRecords(s.db, s.libraryId, () => true).stage, {
			input: {
				attempt: { operationId, workspaceId: operationId, membershipId: operationId, draft }
			}
		}).start()
	)
	if (result.settlement.kind === 'locallyPersisted') await result.settlement.workspace.global()
	return result.settlement.kind
}

it('saves chapter-qualified positions with shared progress, observes them, resumes, and preserves article data on reimport', async () => {
	const s = await owner('positions'),
		draft = await draftFor(s.libraryId)
	const tx = s.db.beginTransaction()
	insertPreparedEpub(tx, draft)
	await tx.commit().wait({ tier: 'global' })
	const chapter = draft.chapters.find(
		(entry) => entry.chapter.linear && entry.chapter.text.length > 200
	)
	if (!chapter) throw new Error('Missing readable chapter')
	const anchor: BookResumePosition = {
		version: 2,
		chapterId: chapter.id,
		path: chapter.chapter.path,
		preparationVersion: chapter.chapter.preparationVersion,
		textHash: chapter.chapter.textHash,
		offset: 100,
		quote: chapter.chapter.text.slice(100, 200),
		prefix: chapter.chapter.text.slice(52, 100),
		suffix: chapter.chapter.text.slice(200, 248),
		interactedAt: new Date('2026-12-02T12:00:00.000Z')
	}
	const legacy = {
		version: 1,
		offset: 0,
		quote: 'legacy',
		prefix: '',
		suffix: '',
		interactedAt: '2026-11-01T12:00:00.000Z'
	} satisfies {
		version: 1
		offset: number
		quote: string
		prefix: string
		suffix: string
		interactedAt: string
	}
	await s.db
		.update(app.libraryDocuments, draft.documentId, { resumePosition: legacy })
		.wait({ tier: 'global' })
	for (const progress of [0.7, 0.2])
		expect(
			await writePosition(s, {
				documentId: draft.documentId,
				field: 'position',
				value: { ...anchor, progress }
			})
		).toBe('locallyPersisted')
	expect(await s.db.one(app.libraryDocuments.where({ id: draft.documentId }))).toMatchObject({
		readingProgress: 0.2,
		resumePosition: legacy,
		epubResumePosition: encodeResumePosition(anchor)
	})
	const observed = Promise.withResolvers<ReaderDocumentState[]>()
	const release = createReaderRecords(s.db, s.libraryId, () => true).capability.subscribeDocuments(
		observed.resolve,
		() => observed.reject(new Error('Observation failed'))
	)
	try {
		expect(await observed.promise).toEqual([
			{ id: draft.documentId, readingProgress: 0.2, resumePosition: anchor }
		])
	} finally {
		release()
	}
	const actor = createActor(bookReaderMachine, { input: { capability: s.capability } }).start()
	try {
		const result = await read(actor, draft.documentId)
		if (result.view.kind !== 'available') throw new Error('Saved book unavailable')
		expect(result.view.content.chapter.path).toBe(anchor.path)
	} finally {
		actor.send({ type: 'SHUTDOWN' })
		await toPromise(actor)
	}
	const repeated = s.db.beginTransaction()
	insertPreparedEpub(repeated, draft)
	await repeated.commit().wait({ tier: 'global' })
	expect(await s.db.one(app.libraryDocuments.where({ id: draft.documentId }))).toMatchObject({
		readingProgress: 0.2,
		resumePosition: legacy,
		epubResumePosition: encodeResumePosition(anchor)
	})
	const foreignDraft = await draftFor(s.libraryId, 'idpf-moby-dick')
	const foreignTx = s.db.beginTransaction()
	insertPreparedEpub(foreignTx, foreignDraft)
	await foreignTx.commit().wait({ tier: 'global' })
	const foreignChapter = foreignDraft.chapters[0]
	if (!foreignChapter) throw new Error('Missing foreign chapter')
	const invalidPositions: (BookResumePosition | ResumePosition)[] = [
		{ ...anchor, chapterId: foreignChapter.id },
		{ ...anchor, path: 'wrong.xhtml' },
		{ ...anchor, textHash: '0'.repeat(64) },
		{ ...anchor, version: 1 }
	]
	for (const invalid of invalidPositions) {
		expect(
			await writePosition(s, {
				documentId: draft.documentId,
				field: 'position',
				value: { ...invalid, progress: 0.9 }
			})
		).not.toBe('locallyPersisted')
		expect(await s.db.one(app.libraryDocuments.where({ id: draft.documentId }))).toMatchObject({
			readingProgress: 0.2,
			epubResumePosition: encodeResumePosition(anchor)
		})
	}
})
