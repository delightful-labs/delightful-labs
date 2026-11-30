import type { SaveRequest } from '../../contracts/storage.js'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createPolicyTestApp } from 'jazz-tools/testing'
import type { PolicyTestApp, PolicyTestSession } from 'jazz-tools/testing'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { createLibraryRecords } from './records.js'
import type { OrganizationRequest } from '../../capture/organization.js'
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
		id = fixture.accountFor(session)
	await db
		.upsert(app.libraries, id, { ownerId: id, bootstrapVersion: '1' })
		.wait({ tier: 'global' })
	const records = createLibraryRecords(db, id, () => true)
	const result = await toPromise(
		createActor(records.articles.saveMachine, {
			input: { url: `https://example.com/${name}` }
		}).start()
	)
	if (result.kind !== 'saved') throw new Error('Expected article')
	await Promise.all(result.receipts.map((r) => r.global()))
	return { db, id, records, documentId: result.operationId }
}
it('writes independent native fields, projects one authority for collection and direct readers, and denies foreign writes', async () => {
	const a = await owner('organization-owner'),
		b = await owner('organization-foreign')
	const before = await a.db.one(app.libraryDocuments.where({ id: a.documentId }))
	const change = async (request: OrganizationRequest) => {
		const result = await toPromise(
			createActor(a.records.articles.organization.machine, { input: request }).start()
		)
		if (result.kind !== 'saved') throw new Error('Expected native write')
		await Promise.all(result.receipts.map((receipt) => receipt.global()))
	}
	await change({ id: a.documentId, field: 'favorite', value: true })
	await change({ id: a.documentId, field: 'status', value: 'later' })
	await change({ id: a.documentId, field: 'trashed', value: true })
	await change({ id: a.documentId, field: 'status', value: 'archive' })
	expect(
		await a.records.readCapabilities.document(a.documentId, new AbortController().signal)
	).toMatchObject({ status: 'archive', trashed: true, favorite: true })
	await change({ id: a.documentId, field: 'trashed', value: false })
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toMatchObject({
		status: 'archive',
		favorite: true,
		trashed: false,
		attachmentId: before?.attachmentId,
		readingProgress: before?.readingProgress
	})
	const direct = await a.records.readCapabilities.document(
		a.documentId,
		new AbortController().signal
	)
	expect(direct).toMatchObject({ status: 'archive', favorite: true })
	const observed = Promise.withResolvers<import('../../contracts/articles.js').LibraryArticle[]>()
	const release = a.records.articles.subscribe(
		(rows) => observed.resolve(rows),
		() => observed.reject(new Error('Native observation failed'))
	)
	try {
		expect(await observed.promise).toEqual([
			expect.objectContaining({
				id: a.documentId,
				status: direct?.status,
				favorite: direct?.favorite,
				trashed: false
			})
		])
	} finally {
		release()
	}
	expect(await b.db.all(app.libraryDocuments.where({ libraryId: a.id }))).toEqual([])
	await expect(
		b.db
			.update(app.libraryDocuments, a.documentId, {
				status: 'inbox',
				favorite: false,
				trashed: true
			})
			.wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	await expect(
		a.db.update(app.libraryDocuments, a.documentId, { libraryId: b.id }).wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
})
it('blocks missing parents without issuing an operation', async () => {
	const a = await owner('organization-missing')
	const result = await toPromise(
		createActor(a.records.articles.organization.machine, {
			input: { id: crypto.randomUUID(), field: 'status', value: 'later' }
		}).start()
	)
	expect(result.kind).toBe('failed')
})
it('organizes a document through its native reference without altering the saved snapshot', async () => {
	const a = await owner('organization-legacy')
	const id = crypto.randomUUID()
	const input = {
		operationId: id,
		title: 'Saved document',
		text: 'Immutable saved text',
		bytes: new TextEncoder().encode('Immutable saved text'),
		mediaType: 'text/plain'
	} satisfies SaveRequest
	const saved = await toPromise(createActor(a.records.saveMachine, { input }).start())
	if (saved.kind !== 'saved') throw new Error('Expected legacy document')
	await Promise.all(saved.receipts.map((r) => r.global()))
	const before = await a.db.one(app.articles.where({ id }))
	const result = await toPromise(
		createActor(a.records.articles.organization.machine, {
			input: { id, field: 'status', value: 'archive' }
		}).start()
	)
	expect(result.kind).toBe('saved')
	if (result.kind !== 'saved') throw new Error('Expected organization')
	await Promise.all(result.receipts.map((r) => r.global()))
	expect(await a.db.one(app.libraryDocuments.where({ id }))).toMatchObject({
		status: 'archive'
	})
	expect(await a.db.one(app.articles.where({ id }))).toEqual(before)
})
