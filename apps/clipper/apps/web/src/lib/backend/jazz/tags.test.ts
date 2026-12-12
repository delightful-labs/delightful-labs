import schemaFile from './jazz.app.json' with { type: 'json' }
import { createClipperPolicyFixture, createLibraryOwner } from './policy.test-support.js'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { testApp, type PolicyTestApp } from 'jazz-tools/testing'
import { app } from './jazz.generated.js'
import { createLibraryRecords } from './records.js'
import { newDocument } from '../../capture/document-schema.js'
import { documentValues } from './document-values.js'
import type { OrganizationRequest } from '../../capture/organization.js'
let fixture: PolicyTestApp
beforeAll(async () => {
	fixture = await createClipperPolicyFixture()
})
afterAll(async () => {
	await fixture?.shutdown()
})
async function owner(name: string) {
	const { db, id } = await createLibraryOwner(fixture, name)
	const documentId = crypto.randomUUID()
	await db
		.insert(
			app.libraryDocuments,
			documentValues({
				...newDocument(documentId, id, null),
				libraryId: id,
				operationId: null,
				failure: null,
				createdAt: new Date()
			}),
			{ id: documentId }
		)
		.wait({ tier: 'global' })
	return { db, id, documentId, records: createLibraryRecords(db, id, () => true) }
}
async function change(a: Awaited<ReturnType<typeof owner>>, request: OrganizationRequest) {
	const result = await toPromise(
		createActor(a.records.articles.organization.machine, { input: request }).start()
	)
	if (result.kind !== 'saved') throw new Error('Expected saved membership')
	await Promise.all(result.receipts.map((receipt) => receipt.global()))
}

async function add(a: Awaited<ReturnType<typeof owner>>, name: string) {
	const tagId = crypto.randomUUID()
	await change(a, { id: a.documentId, field: 'tag', value: tagId, name, assigned: true })
	const membership = await a.db.one(app.documentTags.where({ documentId: a.documentId, tagId }))
	if (!membership) throw new Error('Missing assignment')
	return { tagId, membershipId: membership.id }
}
it('enforces native owner and same-library tag references', async () => {
	const a = await owner('tag-owner'),
		b = await owner('tag-foreign')
	const tag = await add(a, 'Straße')
	expect(await b.db.all(app.tags.where({ libraryId: a.id }))).toEqual([])
	await expect(
		b.db.update(app.documentTags, tag.membershipId, { assigned: false }).wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	await expect(
		a.db
			.update(app.documentTags, tag.membershipId, { documentId: b.documentId })
			.wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	const foreign = await add(b, 'Private')
	await expect(
		a.db
			.update(app.documentTags, tag.membershipId, { tagId: foreign.tagId })
			.wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	await expect(b.db.delete(app.tags, tag.tagId).wait({ tier: 'global' })).rejects.toThrow(
		/denied|rejected/i
	)
})
it('preserves IDs through rename/archive/restore and deletes only the tag and assignments', async () => {
	const a = await owner('tag-lifecycle'),
		tag = await add(a, 'Original')
	const before = await a.db.one(app.libraryDocuments.where({ id: a.documentId }))
	await change(a, { id: tag.tagId, field: 'tagName', value: 'Renamed' })
	expect(await a.db.one(app.tags.where({ id: tag.tagId }))).toMatchObject({ name: 'Renamed' })
	await change(a, { id: tag.tagId, field: 'tagArchived', value: true })
	expect(await a.db.one(app.documentTags.where({ id: tag.membershipId }))).toMatchObject({
		tagId: tag.tagId,
		assigned: true
	})
	await change(a, { id: a.documentId, field: 'tag', value: tag.tagId, assigned: false })
	const refused = await toPromise(
		createActor(a.records.articles.organization.machine, {
			input: { id: a.documentId, field: 'tag', value: tag.tagId, assigned: true }
		}).start()
	)
	expect(refused).toMatchObject({ kind: 'blocked', reason: 'unavailableReference' })
	await change(a, { id: tag.tagId, field: 'tagArchived', value: false })
	await change(a, { id: a.documentId, field: 'tag', value: tag.tagId, assigned: true })
	expect(await a.db.one(app.documentTags.where({ id: tag.membershipId }))).toMatchObject({
		tagId: tag.tagId,
		assigned: true
	})
	await change(a, { id: tag.tagId, field: 'tagDeleted', value: true })
	expect(await a.db.all(app.tags.where({ libraryId: a.id }))).toEqual([])
	expect(await a.db.all(app.documentTags.where({ libraryId: a.id }))).toEqual([])
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toEqual(before)
})
it('keeps old-schema tag and relationship IDs while removing the old comparison-key field', async () => {
	const a = await owner('legacy-tag-data')
	const previous = testApp(schemaFile.history.d2c88f38884b)
	const tagId = '00000000-0000-4000-8000-000000000123',
		linkId = crypto.randomUUID()
	await a.db
		.insert(previous.tags, { libraryId: a.id, name: 'Work', key: 'cf-1.1.2:work' }, { id: tagId })
		.wait({ tier: 'global' })
	await a.db
		.insert(
			previous.documentTags,
			{ libraryId: a.id, documentId: a.documentId, tagId, assigned: true },
			{ id: linkId }
		)
		.wait({ tier: 'global' })
	expect(await a.db.one(app.tags.where({ id: tagId }))).toMatchObject({ id: tagId, name: 'Work' })
	await change(a, { id: tagId, field: 'tagName', value: 'Travel' })
	await change(a, { id: a.documentId, field: 'tag', value: tagId, assigned: false })
	await change(a, { id: a.documentId, field: 'tag', value: tagId, assigned: true })
	expect(await a.db.one(app.tags.where({ id: tagId }))).toMatchObject({ id: tagId, name: 'Travel' })
	expect(await a.db.all(app.documentTags.where({ documentId: a.documentId }))).toEqual([
		expect.objectContaining({ id: linkId, tagId, assigned: true })
	])
})
