import { createArticleRecords } from '../../src/lib/backend/jazz/articles.js'
import { z } from 'zod'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createPolicyTestApp, type PolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { preparedBookSchema } from 'delightful-epub/contracts'
import { app } from '../../src/lib/backend/jazz/jazz.generated.js'
import permissions from '../../src/lib/backend/jazz/jazz.permissions.json' with { type: 'json' }
import { createEpubRecords, insertPreparedEpub } from '../../src/lib/backend/jazz/epubs.js'
import { documentRecord } from '../../src/lib/backend/jazz/document-record.js'
import { documentsQuery } from '../../src/lib/backend/jazz/queries.js'
import { prepareEpubStorage, type EpubStorageDraft } from '../../src/lib/epub/storage.js'
import type { Db } from 'jazz-tools'

const corpus = fileURLToPath(
	new URL('../../../../test-results/epub-package-browser/books/', import.meta.url)
)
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
async function draftFor(libraryId: string, name = 'epubjs-alice') {
	const data: unknown = JSON.parse(await readFile(join(corpus, `${name}.json`), 'utf8'))
	// Decode only the fixture's byte transport; the production schema admits the entire result.
	const transported = preparedBookSchema
		.omit({ resources: true })
		.extend({
			resources: z.array(
				preparedBookSchema.shape.resources.element
					.omit({ bytes: true })
					.extend({ bytes: z.array(z.number().int().min(0).max(255)) })
			)
		})
		.parse(data)
	const prepared = preparedBookSchema.parse({
		...transported,
		resources: transported.resources.map((resource) => ({
			...resource,
			bytes: new Uint8Array(resource.bytes)
		}))
	})
	const archive = new Uint8Array(await readFile(join(corpus, `${name}.epub`)))
	return prepareEpubStorage(libraryId, archive, prepared)
}
function stage(db: Db, libraryId: string, draft: EpubStorageDraft, isCurrent = () => true) {
	const machine = createEpubRecords(db, libraryId, isCurrent).stage
	return createActor(machine, {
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
			epub: { archiveHash: draft.archiveHash, metadata: draft.prepared.publication.metadata }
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
			.update(app.libraryDocuments, draft.documentId, {
				readingProgress: 0.72,
				status: 'later',
				favorite: true,
				trashed: true
			})
			.wait({ tier: 'global' })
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
