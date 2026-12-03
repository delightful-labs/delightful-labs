import { afterAll, beforeAll, expect, it } from 'vitest'
import { createActor, toPromise, waitFor } from 'xstate'
import { createPolicyTestApp, type PolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { app } from '../../src/lib/backend/jazz/jazz.generated.js'
import permissions from '../../src/lib/backend/jazz/jazz.permissions.json' with { type: 'json' }
import { createAnnotationRecords } from '../../src/lib/backend/jazz/annotations.js'
import { insertPreparedEpub } from '../../src/lib/backend/jazz/epubs.js'
import { annotationsMachine, selectAnnotations } from '../../src/lib/annotations/machine.js'
import {
	annotationChapterSchema,
	type AnnotationMutation
} from '../../src/lib/annotations/schema.js'
import { draftFor } from './fixtures.js'
import { libraryMachine } from '../../src/lib/machines/capture/library.js'
import { testLibraryCapability } from '../../src/lib/machines/capture/library.test-support.js'
import { createBookReaderCapability } from '../../src/lib/backend/jazz/epub-reader.js'
import { selectBookReaderView } from '../../src/lib/epub/reader-machine.js'

let fixture: PolicyTestApp
beforeAll(async () => {
	fixture = await createPolicyTestApp(app, permissions, expect)
})
afterAll(async () => {
	await fixture?.shutdown()
})
async function owner(name: string) {
	const session = {
		user_id: `book-annotations-${name}`,
		authMode: 'device-account',
		claims: {}
	} satisfies PolicyTestSession
	const db = fixture.as(session),
		libraryId = fixture.accountFor(session)
	await db
		.upsert(app.libraries, libraryId, { ownerId: libraryId, bootstrapVersion: '1' })
		.wait({ tier: 'global' })
	const draft = await draftFor(libraryId),
		tx = db.beginTransaction()
	insertPreparedEpub(tx, draft)
	await tx.commit().wait({ tier: 'global' })
	return { db, libraryId, draft, records: createAnnotationRecords(db, libraryId, () => true) }
}
async function mutate(s: Awaited<ReturnType<typeof owner>>, command: AnnotationMutation) {
	const draft = await s.records.prepare(command)
	const result = await toPromise(
		createActor(s.records.stage, {
			input: {
				attempt: { operationId: draft.id, workspaceId: draft.id, membershipId: draft.id, draft }
			}
		}).start()
	)
	if (result.settlement.kind === 'locallyPersisted') await result.settlement.workspace.global()
	return { draft, result }
}
function selection(s: Awaited<ReturnType<typeof owner>>) {
	const entry = s.draft.chapters.find((entry) => entry.chapter.text.length > 100)
	if (!entry) throw new Error('Missing readable chapter')
	return {
		type: 'HIGHLIGHT',
		documentId: s.draft.documentId,
		chapter: annotationChapterSchema.parse({
			...entry.chapter,
			id: entry.id,
			epubId: s.draft.epubId
		}),
		text: entry.chapter.text,
		start: 10,
		end: 60
	} satisfies AnnotationMutation
}

it('stores empty sources, chapter anchors and private book/highlight notes through the shared native writer', async () => {
	const s = await owner('private'),
		command = selection(s)
	const created = await mutate(s, command),
		highlightId = created.draft.id
	expect(created.result.settlement.kind).toBe('locallyPersisted')
	expect(await s.db.one(app.highlights.where({ id: highlightId }))).toMatchObject({
		source: '',
		documentId: s.draft.documentId
	})
	const anchor = await s.db.one(app.highlightAnchors.where({ highlightId }))
	expect(anchor).toMatchObject({
		documentId: s.draft.documentId,
		chapterId: command.chapter.id,
		epubId: s.draft.epubId,
		normalizationVersion: 'structural-1',
		textHash: command.chapter.textHash,
		range: { matched: command.text.slice(10, 60) }
	})
	for (const attached of [false, true]) {
		const note = await mutate(s, {
			type: 'ADD_NOTE',
			documentId: s.draft.documentId,
			...(attached ? { highlightId } : {})
		})
		expect(note.result.settlement.kind).toBe('locallyPersisted')
		expect(await s.db.one(app.notes.where({ id: note.draft.id }))).toMatchObject({
			source: '',
			highlightId: attached ? highlightId : null
		})
		await mutate(s, {
			type: 'EDIT_NOTE',
			documentId: s.draft.documentId,
			id: note.draft.id,
			text: attached ? 'Passage note' : 'Book note',
			editedFrom: ''
		})
	}
	const actor = createActor(annotationsMachine, { input: { capability: s.records } }).start()
	try {
		actor.send({
			type: 'OPEN',
			documentId: s.draft.documentId,
			text: command.text,
			chapter: command.chapter
		})
		await waitFor(
			actor,
			(snapshot) =>
				selectAnnotations(snapshot).enabled && selectAnnotations(snapshot).highlights.length === 1
		)
		expect(selectAnnotations(actor.getSnapshot())).toMatchObject({
			canShare: false,
			notes: [{ text: 'Book note' }],
			highlights: [
				{
					quote: command.text.slice(10, 60),
					range: { start: 10, end: 60 },
					notes: [{ text: 'Passage note' }]
				}
			]
		})
		const other = s.draft.chapters.find((entry) => entry.id !== command.chapter.id)
		if (!other) throw new Error('Missing second chapter')
		actor.send({
			type: 'OPEN',
			documentId: s.draft.documentId,
			text: other.chapter.text,
			chapter: annotationChapterSchema.parse({
				...other.chapter,
				id: other.id,
				epubId: s.draft.epubId
			})
		})
		await waitFor(
			actor,
			(snapshot) =>
				selectAnnotations(snapshot).enabled && selectAnnotations(snapshot).notes.length === 1
		)
		expect(selectAnnotations(actor.getSnapshot()).highlights).toEqual([])
	} finally {
		actor.send({ type: 'SHUTDOWN' })
		await toPromise(actor)
	}
	await mutate(s, { type: 'DELETE_HIGHLIGHT', documentId: s.draft.documentId, id: highlightId })
	expect(await s.db.one(app.highlights.where({ id: highlightId }))).toBeNull()
	expect(
		(
			await mutate(s, {
				type: 'RESTORE_HIGHLIGHT',
				documentId: s.draft.documentId,
				id: highlightId
			})
		).result.settlement.kind
	).toBe('locallyPersisted')
	expect(await s.db.one(app.highlights.where({ id: highlightId }))).toMatchObject({ source: '' })
	expect(await s.db.one(app.highlightAnchors.where({ highlightId }))).toEqual(anchor)
})

it('refuses foreign or contradictory chapter evidence in the domain and native anchor permissions', async () => {
	const s = await owner('scope'),
		command = selection(s)
	const foreign = await draftFor(s.libraryId, 'idpf-moby-dick'),
		tx = s.db.beginTransaction()
	insertPreparedEpub(tx, foreign)
	await tx.commit().wait({ tier: 'global' })
	const chapter = foreign.chapters[0]
	if (!chapter) throw new Error('Missing foreign chapter')
	for (const invalid of [
		{ ...command, chapter: { ...command.chapter, id: chapter.id } },
		{ ...command, chapter: { ...command.chapter, textHash: '0'.repeat(64) } },
		{ ...command, text: command.text + 'forged' }
	])
		expect((await mutate(s, invalid)).result.settlement.kind).not.toBe('locallyPersisted')
	const created = await mutate(s, command)
	const native = await s.db.one(app.highlightAnchors.where({ highlightId: created.draft.id }))
	if (!native) throw new Error('Missing native anchor')
	await expect(
		s.db
			.insert(app.highlightAnchors, {
				highlightId: created.draft.id,
				documentId: s.draft.documentId,
				epubId: s.draft.epubId,
				chapterId: chapter.id,
				kind: 'reader',
				normalizationVersion: 'structural-1',
				textHash: native.textHash,
				range: native.range
			})
			.wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	expect(await s.db.all(app.highlights.where({ documentId: s.draft.documentId }))).toHaveLength(1)
})

it('rejects stale book annotation commands and closes through A → B → A chapter replacement', async () => {
	const s = await owner('replacement'),
		command = selection(s),
		prepared = Promise.withResolvers<void>(),
		preparing = Promise.withResolvers<void>()
	const actor = createActor(libraryMachine, {
		input: testLibraryCapability(
			{
				id: s.libraryId,
				title: 'Library',
				text: '',
				html: '',
				submittedUrl: 'https://example.com/',
				finalUrl: 'https://example.com/',
				provenance: '{}',
				imagesMissing: false
			},
			{
				annotations: {
					...s.records,
					prepare: async (command) => {
						if (command.type === 'HIGHLIGHT') {
							preparing.resolve()
							await prepared.promise
						}
						return s.records.prepare(command)
					}
				},
				bookReader: createBookReaderCapability(s.db, s.libraryId, () => true, undefined)
			}
		)
	}).start()
	const open = async (path: string) => {
		actor.send({
			type: 'OPEN_BOOK',
			id: s.draft.documentId,
			requestId: crypto.randomUUID(),
			chapter: path
		})
		await waitFor(
			actor,
			(snapshot) =>
				selectBookReaderView(snapshot.children.bookReader?.getSnapshot()).kind === 'available'
		)
		const view = selectBookReaderView(actor.getSnapshot().children.bookReader?.getSnapshot())
		if (view.kind !== 'available' || !view.attachment) throw new Error('Missing chapter attachment')
		actor.send({
			type: 'ANNOTATION',
			book: view.attachment,
			command: { type: 'OPEN', documentId: s.draft.documentId, text: view.content.chapter.text }
		})
		await waitFor(
			actor,
			(snapshot) => selectAnnotations(snapshot.children.annotations?.getSnapshot()).enabled
		)
		return view
	}
	try {
		const first = s.draft.chapters.find((entry) => entry.id === command.chapter.id),
			other = s.draft.chapters.find((entry) => entry.id !== command.chapter.id)
		if (!first || !other) throw new Error('Missing chapter pair')
		const old = await open(first.chapter.path)
		await open(other.chapter.path)
		const current = await open(first.chapter.path)
		if (!old.attachment || !current.attachment) throw new Error('Missing identities')
		expect(current.attachment.requestId).not.toBe(old.attachment.requestId)
		for (const stale of [
			{ type: 'CLOSE' } satisfies import('../../src/lib/annotations/schema.js').AnnotationCommand,
			{ type: 'ADD_NOTE', documentId: s.draft.documentId } satisfies AnnotationMutation,
			command
		])
			actor.send({ type: 'ANNOTATION', book: old.attachment, command: stale })
		actor.send({ type: 'ANNOTATION', command: { type: 'CLOSE' } })
		expect(selectAnnotations(actor.getSnapshot().children.annotations?.getSnapshot()).enabled).toBe(
			true
		)
		expect(await s.db.all(app.highlights.where({ documentId: s.draft.documentId }))).toHaveLength(0)
		expect(await s.db.all(app.notes.where({ documentId: s.draft.documentId }))).toHaveLength(0)
		actor.send({ type: 'ANNOTATION', book: current.attachment, command })
		await preparing.promise
		await open(other.chapter.path)
		prepared.resolve()
		await expect
			.poll(
				async () =>
					(await s.db.all(app.highlights.where({ documentId: s.draft.documentId }))).length
			)
			.toBe(1)
		expect(
			selectAnnotations(actor.getSnapshot().children.annotations?.getSnapshot()).highlights
		).toEqual([])
		expect(
			await s.db.all(app.highlightAnchors.where({ documentId: s.draft.documentId }))
		).toMatchObject([{ chapterId: command.chapter.id }])
	} finally {
		prepared.resolve()
		actor.send({ type: 'SHUTDOWN' })
		await toPromise(actor)
	}
})
