import { z } from 'zod'
import { draftFor } from './fixtures.js'
import { createArticleRecords } from '../../src/lib/backend/jazz/articles.js'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { createActor, toPromise, type ActorOptions } from 'xstate'
import { createPolicyTestApp, type PolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { app } from '../../src/lib/backend/jazz/jazz.generated.js'
import permissions from '../../src/lib/backend/jazz/jazz.permissions.json' with { type: 'json' }
import { createEpubRecords, insertPreparedEpub } from '../../src/lib/backend/jazz/epubs.js'
import { documentRecord } from '../../src/lib/backend/jazz/document-record.js'
import { documentsQuery } from '../../src/lib/backend/jazz/queries.js'
import { createOrganizationRecords } from '../../src/lib/backend/jazz/organization.js'
import type { OrganizationRequest } from '../../src/lib/capture/organization.js'
import { prepareEpubStorage, type EpubStorageDraft } from '../../src/lib/epub/storage.js'
import type { Db } from 'jazz-tools'

let fixture: PolicyTestApp
beforeAll(async () => {
	fixture = await createPolicyTestApp(app, permissions, expect)
})
afterAll(async () => {
	await fixture?.shutdown()
})
async function owner(name: string) {
	const session = {
		user_id: name,
		authMode: 'device-account',
		claims: {}
	} satisfies PolicyTestSession
	const db = fixture.as(session),
		libraryId = fixture.accountFor(session)
	await db
		.upsert(app.libraries, libraryId, { ownerId: libraryId, bootstrapVersion: '1' })
		.wait({ tier: 'global' })
	return { db, libraryId }
}

function stage(
	db: Db,
	libraryId: string,
	draft: EpubStorageDraft,
	isCurrent = () => true,
	inspect?: ActorOptions<ReturnType<typeof createEpubRecords>['stage']>['inspect']
) {
	const machine = createEpubRecords(db, libraryId, isCurrent).stage
	return createActor(machine, {
		...(inspect ? { inspect } : {}),
		input: {
			attempt: {
				operationId: draft.operationId,
				workspaceId: libraryId,
				membershipId: draft.documentId,
				draft
			}
		}
	})
}

for (const name of ['epubjs-alice', 'idpf-moby-dick', 'idpf-childrens-literature'])
	it(`commits and reads the complete Worker-prepared ${name} through native storage`, async () => {
		const { db, libraryId } = await owner(name)
		const draft = await draftFor(libraryId, name)
		const result = await toPromise(stage(db, libraryId, draft).start())
		expect(result.settlement.kind).toBe('locallyPersisted')
		if (result.settlement.kind !== 'locallyPersisted')
			throw new Error('Native EPUB transaction failed')
		await result.settlement.workspace.global()
		const row = await db.one(documentsQuery.where({ id: draft.documentId }))
		expect(documentRecord(row, libraryId)).toMatchObject({
			readingProgress: 0,
			attachment: null,
			epub: {
				archiveHash: draft.archiveHash,
				metadata: draft.prepared.publication.metadata,
				spine: draft.prepared.publication.chapters
			}
		})
		expect(await db.all(app.documentCaptures.where({ documentId: draft.documentId }))).toEqual([])
		let rows: import('../../src/lib/contracts/articles.js').LibraryArticle[] = []
		const release = createArticleRecords(
			db,
			libraryId,
			() => true,
			() => {
				throw new Error('Article intake should not run')
			}
		).subscribe(
			(value) => {
				rows = value
			},
			() => {
				throw new Error('Library projection failed')
			}
		)
		try {
			await expect
				.poll(() =>
					rows.map((row) => ({
						title: row.title,
						url: row.url,
						contentKind: row.contentKind,
						readable: row.readable
					}))
				)
				.toEqual([
					{
						title: draft.prepared.publication.metadata.title,
						url: null,
						contentKind: 'epub',
						readable: true
					}
				])
		} finally {
			release()
		}
		const records = createEpubRecords(db, libraryId, () => true)
		expect((await records.archive(draft.epubId))?.payload).toEqual(draft.archive)
		expect(
			(await records.chapters(draft.epubId)).map(
				({ id: _id, libraryId: _library, epubId: _epub, ...chapter }) => chapter
			)
		).toEqual(draft.prepared.chapters.map(({ resources: _resources, ...chapter }) => chapter))
		const resources = await records.resources(draft.epubId)
		for (const expected of draft.prepared.resources)
			expect(resources.find((resource) => resource.path === expected.path)?.asset.payload).toEqual(
				expected.bytes
			)
		await db
			.update(app.libraryDocuments, draft.documentId, { readingProgress: 0.72 })
			.wait({ tier: 'global' })
		const organization = createOrganizationRecords(db, libraryId, () => true).machine
		const organize = async (request: OrganizationRequest) => {
			const result = await toPromise(createActor(organization, { input: request }).start())
			if (result.kind !== 'saved') throw new Error('Book organization failed')
			await Promise.all(result.receipts.map((receipt) => receipt.global()))
		}
		await organize({ id: draft.documentId, field: 'status', value: 'later' })
		await organize({ id: draft.documentId, field: 'favorite', value: true })
		await organize({ id: draft.documentId, field: 'trashed', value: true })
		const repeated = await toPromise(stage(db, libraryId, draft).start())
		expect(repeated.settlement.kind).toBe('locallyPersisted')
		if (repeated.settlement.kind === 'locallyPersisted')
			await repeated.settlement.workspace.global()
		expect(await db.one(app.libraryDocuments.where({ id: draft.documentId }))).toMatchObject({
			readingProgress: 0.72,
			status: 'later',
			favorite: true,
			trashed: true
		})
		await organize({ id: draft.documentId, field: 'trashed', value: false })
		expect(await db.one(app.libraryDocuments.where({ id: draft.documentId }))).toMatchObject({
			readingProgress: 0.72,
			status: 'later',
			favorite: true,
			trashed: false,
			epubId: draft.epubId
		})
	})

it('admits immutable-only upserts against existing immutable content without resetting user fields', async () => {
	const { db, libraryId } = await owner('identical-immutable-content')
	const draft = await draftFor(libraryId)
	const first = db.beginTransaction()
	insertPreparedEpub(first, draft)
	await first.commit().wait({ tier: 'global' })
	await db
		.update(app.libraryDocuments, draft.documentId, { readingProgress: 0.6, favorite: true })
		.wait({ tier: 'global' })
	const repeated = db.beginTransaction()
	insertPreparedEpub(repeated, draft)
	await repeated.commit().wait({ tier: 'global' })
	expect(await db.one(app.libraryDocuments.where({ id: draft.documentId }))).toMatchObject({
		readingProgress: 0.6,
		favorite: true
	})
})

it('round-trips the selected maximum archive, raster resource and chapter text payloads atomically', async () => {
	const { db, libraryId } = await owner('bounded-native-payloads')
	const source = await draftFor(libraryId)
	// A storage-capacity fixture, not a claim that these synthetic bytes form an EPUB/image.
	const archive = new Uint8Array(50 * 1024 * 1024).fill(101)
	const bytes = new Uint8Array(20 * 1024 * 1024).fill(103)
	const text = 'x'.repeat(4 * 1024 * 1024)
	const textDigest = new Uint8Array(
		await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
	)
	const textHash = [...textDigest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
	const resource = source.prepared.resources[0]
	if (!resource) throw new Error('Missing resource capacity fixture')
	const prepared = {
		...source.prepared,
		sourceBytes: archive.byteLength,
		resources: source.prepared.resources.map((entry) =>
			entry.path === resource.path ? { ...entry, bytes } : entry
		),
		chapters: source.prepared.chapters.map((chapter, index) =>
			index === 0 ? { ...chapter, text, html: `<p>${text}</p>`, textHash, fragments: {} } : chapter
		)
	}
	const draft = await prepareEpubStorage(libraryId, archive, prepared)
	const result = await toPromise(stage(db, libraryId, draft).start())
	expect(result.settlement.kind).toBe('locallyPersisted')
	if (result.settlement.kind !== 'locallyPersisted')
		throw new Error('Native capacity transaction failed')
	await result.settlement.workspace.global()
	const records = createEpubRecords(db, libraryId, () => true)
	const stored = await records.archive(draft.epubId)
	if (!stored) throw new Error('Missing original bytes')
	expect(stored.payload.byteLength).toBe(archive.byteLength)
	const copied = new Uint8Array(stored.payload)
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', copied))
	expect([...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')).toBe(
		draft.archiveHash
	)
	const images = await records.resources(draft.epubId)
	const image = images.find((entry) => entry.path === resource.path)
	expect(image?.asset.payload.byteLength).toBe(bytes.byteLength)
	expect(image?.asset.payload[0]).toBe(103)
	expect(image?.asset.payload.at(-1)).toBe(103)
	expect((await records.chapters(draft.epubId))[0]?.text).toBe(text)
})

it('rolls back every book relationship and byte payload before commit', async () => {
	const { db, libraryId } = await owner('rollback-book')
	const draft = await draftFor(libraryId)
	const tx = db.beginTransaction()
	insertPreparedEpub(tx, draft)
	tx.rollback()
	expect(await db.one(app.libraryDocuments.where({ id: draft.documentId }))).toBeNull()
	expect(await db.one(app.epubs.where({ id: draft.epubId }))).toBeNull()
	expect(await db.all(app.assets.where({ libraryId }))).toEqual([])
})

it('refuses stale library scope before issuing a transaction', async () => {
	const { db, libraryId } = await owner('stale-scope')
	const draft = await draftFor(libraryId)
	const result = await toPromise(stage(db, libraryId, draft, () => false).start())
	expect(result.settlement.kind).not.toBe('locallyPersisted')
	expect(await db.all(app.epubs.where({ libraryId }))).toEqual([])
})

it('cancels unissued storage work and confirms rollback', async () => {
	const { db, libraryId } = await owner('cancel-before-commit')
	const draft = await draftFor(libraryId)
	const actor = stage(db, libraryId, draft)
	const finished = toPromise(actor)
	actor.start()
	actor.send({ type: 'CANCEL' })
	const result = await finished
	expect(result.outcome).toBe('cancelled')
	expect(result.settlement.kind).toBe('notStarted')
	expect(result.rollback?.kind).toBe('confirmed')
	expect(await db.all(app.assets.where({ libraryId }))).toEqual([])
	expect(await db.one(app.libraryDocuments.where({ id: draft.documentId }))).toBeNull()
})

it('drains the issued native commit when cancellation arrives during local settlement', async () => {
	const { db, libraryId } = await owner('cancel-after-commit')
	const draft = await draftFor(libraryId)
	const persisting = z.object({
		value: z.object({ running: z.object({ work: z.literal('persistingLocal') }) })
	})
	let canceledAfterCommit = false
	let transactionSession: string | undefined
	const actor = stage(
		db,
		libraryId,
		draft,
		() => true,
		(event) => {
			if (event.type === '@xstate.actor' && event.id === 'transaction')
				transactionSession = event.actorRef.sessionId
			if (
				event.type === '@xstate.transition' &&
				event.actorRef.sessionId === transactionSession &&
				!canceledAfterCommit &&
				persisting.safeParse(event.snapshot).success
			) {
				canceledAfterCommit = true
				actor.send({ type: 'CANCEL' })
			}
		}
	)
	const result = await toPromise(actor.start())
	expect(canceledAfterCommit).toBe(true)
	expect(result.outcome).toBe('cancelled')
	expect(result.settlement.kind).toBe('locallyPersisted')
	if (result.settlement.kind !== 'locallyPersisted') throw new Error('Missing issued receipt')
	await result.settlement.workspace.global()
	expect(
		(await createEpubRecords(db, libraryId, () => true).archive(draft.epubId))?.payload
	).toEqual(draft.archive)
})

it('refuses foreign-library content, resource assets and simultaneous Article/EPUB attachments', async () => {
	const own = await owner('book-owner'),
		other = await owner('book-outsider')
	const draft = await draftFor(own.libraryId)
	const tx = own.db.beginTransaction()
	insertPreparedEpub(tx, draft)
	await tx.commit().wait({ tier: 'global' })
	expect(await other.db.one(app.epubs.where({ id: draft.epubId }))).toBeNull()
	await expect(
		other.db
			.upsert(app.libraryDocuments, crypto.randomUUID(), {
				libraryId: other.libraryId,
				epubId: draft.epubId
			})
			.wait({ tier: 'global' })
	).rejects.toThrow()
	await expect(
		own.db.update(app.epubs, draft.epubId, { archiveHash: '0'.repeat(64) }).wait({ tier: 'global' })
	).rejects.toThrow()
	await expect(
		own.db
			.update(app.assets, draft.archiveId, { payload: new Uint8Array([0]) })
			.wait({ tier: 'global' })
	).rejects.toThrow()
	await expect(
		own.db
			.update(app.storageOperations, draft.operationId, { payloadHash: 'changed' })
			.wait({ tier: 'global' })
	).rejects.toThrow()
	const chapter = draft.chapters[0]
	if (!chapter) throw new Error('Missing immutable chapter')
	await expect(
		own.db.update(app.epubChapters, chapter.id, { text: 'Changed text' }).wait({ tier: 'global' })
	).rejects.toThrow()
	const articleId = crypto.randomUUID()
	await own.db
		.insert(
			app.articles,
			{
				libraryId: own.libraryId,
				operationId: draft.operationId,
				title: 'Article',
				text: 'Article',
				html: '<p>Article</p>'
			},
			{ id: articleId }
		)
		.wait({ tier: 'global' })
	await expect(
		own.db
			.update(app.libraryDocuments, draft.documentId, { attachmentId: articleId })
			.wait({ tier: 'global' })
	).rejects.toThrow()
	await expect(
		other.db
			.insert(app.epubResources, {
				libraryId: other.libraryId,
				epubId: draft.epubId,
				assetId: draft.archiveId,
				path: 'wrong.png',
				mediaType: 'image/png',
				byteLength: 1
			})
			.wait({ tier: 'global' })
	).rejects.toThrow()
})
