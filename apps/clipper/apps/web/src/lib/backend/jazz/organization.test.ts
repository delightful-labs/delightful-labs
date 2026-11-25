import type { SaveRequest } from '../../contracts/storage.js'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createPolicyTestApp } from 'jazz-tools/testing'
import type { PolicyTestApp, PolicyTestSession } from 'jazz-tools/testing'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { createLibraryRecords } from './records.js'
import { organizationOperationSchema } from '../../capture/legacy-organization.js'
import { documentsQuery } from './queries.js'
import { documentRecord } from './document-record.js'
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
	).toMatchObject({ status: 'trashed', previousStatus: 'archive', favorite: true })
	await change({ id: a.documentId, field: 'trashed', value: false })
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toMatchObject({
		readingStatus: 'archive',
		isFavorite: true,
		trashed: false,
		status: before?.status,
		favorite: before?.favorite,
		previousStatus: before?.previousStatus,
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
	expect(await a.db.all(app.organizationOperations.where({ libraryId: a.id }))).toEqual([])
	expect(await b.db.all(app.libraryDocuments.where({ libraryId: a.id }))).toEqual([])
	await expect(
		b.db
			.update(app.libraryDocuments, a.documentId, {
				readingStatus: 'inbox',
				isFavorite: false,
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
	expect(await a.db.all(app.organizationOperations.where({ libraryId: a.id }))).toEqual([])
})
it('organizes a legacy document through its native reference without altering the saved snapshot', async () => {
	const a = await owner('organization-legacy')
	const id = crypto.randomUUID()
	const input = {
		operationId: id,
		title: 'Legacy document',
		text: 'Immutable legacy text',
		bytes: new TextEncoder().encode('Immutable legacy text'),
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
	expect(await a.db.all(app.organizationOperations.where({ libraryId: a.id }))).toEqual([])
	expect(await a.db.one(app.libraryDocuments.where({ id }))).toMatchObject({
		readingStatus: 'archive'
	})
	expect(await a.db.one(app.articles.where({ id }))).toEqual(before)
})

it('persists canonical tag memberships and independent Trash, enforcing private immutable history', async () => {
	const a = await owner('tag-owner'),
		b = await owner('tag-foreign')
	const change = async (request: OrganizationRequest) => {
		const result = await toPromise(
			createActor(a.records.articles.organization.machine, { input: request }).start()
		)
		expect(result.kind).toBe('saved')
		if (result.kind !== 'saved') throw new Error('Expected saved change')
		await Promise.all(result.receipts.map((receipt) => receipt.global()))
	}
	await change({ id: a.documentId, field: 'tag', value: 'Straße', assigned: true })
	await change({ id: a.documentId, field: 'tag', value: 'STRASSE', assigned: false })
	await change({ id: a.documentId, field: 'trashed', value: true })
	const tags = await a.db.all(app.tagOperations.where({ libraryId: a.id }))
	expect(tags).toHaveLength(2)
	expect(new Set(tags.map((tag) => tag.key)).size).toBe(1)
	const removed = tags.find((tag) => !tag.assigned)!
	expect(JSON.parse(removed.parents)).toContain(tags.find((tag) => tag.assigned)?.id)
	expect(await b.db.all(app.tagOperations.where({ libraryId: a.id }))).toEqual([])
	await expect(
		a.db.update(app.tagOperations, removed.id, { assigned: true }).wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	await expect(a.db.delete(app.tagOperations, removed.id).wait({ tier: 'global' })).rejects.toThrow(
		/denied|rejected/i
	)
	await expect(
		b.db
			.insert(app.tagOperations, {
				libraryId: b.id,
				documentId: a.documentId,

				key: removed.key,
				name: removed.name,
				assigned: true,
				parents: '[]'
			})
			.wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	await change({ id: a.documentId, field: 'trashed', value: false })
	expect(await a.db.all(app.organizationOperations.where({ libraryId: a.id }))).toEqual([])
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toMatchObject({
		readingStatus: 'inbox',
		isFavorite: false,
		trashed: false
	})
})

async function initialize(a: Awaited<ReturnType<typeof owner>>) {
	const id = crypto.randomUUID()
	const result = await toPromise(
		createActor(a.records.articles.organization.initialize, {
			input: {
				attempt: { operationId: id, workspaceId: id, membershipId: id, draft: { libraryId: a.id } }
			}
		}).start()
	)
	if (result.settlement.kind === 'locallyPersisted') await result.settlement.workspace.global()
	return result
}
it('imports effective causal heads into missing fields and preserves selected native values and immutable legacy rows', async () => {
	const a = await owner('organization-import')
	await a.db
		.update(app.libraryDocuments, a.documentId, {
			readingStatus: null,
			isFavorite: false,
			trashed: null
		})
		.wait({ tier: 'global' })
	const first = '00000000-0000-4000-8000-000000000009',
		winner = '00000000-0000-4000-8000-000000000001'
	const row = {
		libraryId: a.id,
		documentId: a.documentId,
		field: 'status',
		value: 'later',
		parents: '[]'
	}
	await a.db.insert(app.organizationOperations, row, { id: first }).wait({ tier: 'global' })
	await a.db
		.insert(
			app.organizationOperations,
			{ ...row, value: 'archive', parents: JSON.stringify([first]) },
			{ id: winner }
		)
		.wait({ tier: 'global' })
	await a.db
		.insert(app.organizationOperations, { ...row, field: 'favorite', value: 'true' })
		.wait({ tier: 'global' })
	await a.db
		.insert(app.organizationOperations, { ...row, field: 'trashed', value: 'true' })
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('succeeded')
	const document = documentRecord(await a.db.one(documentsQuery.where({ id: a.documentId })), a.id)
	expect(document).toMatchObject({ status: 'trashed', previousStatus: 'archive', favorite: false })
	expect(
		organizationOperationSchema.parse(
			await a.db.one(app.organizationOperations.where({ id: first }))
		)
	).toMatchObject({ id: first, value: 'later' })
	await a.db
		.update(app.libraryDocuments, a.documentId, { readingStatus: 'inbox', trashed: false })
		.wait({ tier: 'global' })
	await a.db
		.insert(app.organizationOperations, {
			...row,
			value: 'later',
			parents: JSON.stringify([winner])
		})
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('blocked')
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toMatchObject({
		readingStatus: 'inbox',
		isFavorite: false,
		trashed: false
	})
	await expect(
		a.db.update(app.organizationOperations, first, { value: 'inbox' }).wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
})
it('leaves absent history unset, imports later-known fields, and adopts the old concurrent-head winner once', async () => {
	const a = await owner('organization-partial')
	await a.db
		.update(app.libraryDocuments, a.documentId, {
			readingStatus: null,
			isFavorite: null,
			trashed: null
		})
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('blocked')
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toMatchObject({
		readingStatus: null,
		isFavorite: null,
		trashed: null
	})
	for (const { id, value } of [
		{ id: '00000000-0000-4000-8000-000000000101', value: 'later' },
		{ id: '00000000-0000-4000-8000-000000000109', value: 'archive' }
	]) {
		await a.db
			.insert(
				app.organizationOperations,
				{ libraryId: a.id, documentId: a.documentId, field: 'status', value, parents: '[]' },
				{ id }
			)
			.wait({ tier: 'global' })
	}
	await initialize(a)
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toMatchObject({
		readingStatus: 'archive',
		isFavorite: null,
		trashed: null
	})
})

it('skips malformed legacy history for native documents and refuses an uncertain import without issuing a patch', async () => {
	const a = await owner('organization-malformed')
	await a.db
		.insert(app.organizationOperations, {
			libraryId: a.id,
			documentId: a.documentId,
			field: 'status',
			value: 'archive',
			parents: '{'
		})
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('blocked')
	await a.db
		.update(app.libraryDocuments, a.documentId, { readingStatus: null })
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('failed')
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toMatchObject({
		readingStatus: null,
		isFavorite: false,
		trashed: false
	})
})
