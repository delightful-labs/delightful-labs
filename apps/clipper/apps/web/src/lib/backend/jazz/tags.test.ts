import { afterAll, beforeAll, expect, it } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createPolicyTestApp, type PolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { createLibraryRecords } from './records.js'
import { tagIdentity } from '../../capture/tags.js'
import { newDocument } from '../../capture/document-schema.js'
import { documentValues } from './document-values.js'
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
		id = fixture.accountFor(session),
		documentId = crypto.randomUUID()
	await db
		.upsert(app.libraries, id, { ownerId: id, bootstrapVersion: '1' })
		.wait({ tier: 'global' })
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
it('upserts one canonical membership, preserves vocabulary and Trash independence, and enforces owner/same-library references', async () => {
	const a = await owner('native-tag-owner'),
		b = await owner('native-tag-foreign')
	await change(a, { id: a.documentId, field: 'tag', value: 'Straße', assigned: true })
	await change(a, { id: a.documentId, field: 'tag', value: 'STRASSE', assigned: false })
	const identity = await tagIdentity(a.id, a.documentId, 'Straße')
	expect(await a.db.all(app.tags.where({ libraryId: a.id }))).toEqual([
		expect.objectContaining({ id: identity.tagId, name: 'Straße', key: 'cf-1.1.2:strasse' })
	])
	expect(await a.db.all(app.documentTags.where({ libraryId: a.id }))).toEqual([
		expect.objectContaining({ id: identity.membershipId, assigned: false })
	])
	await change(a, { id: a.documentId, field: 'tag', value: 'Work', assigned: true })
	await change(a, { id: a.documentId, field: 'trashed', value: true })
	await change(a, { id: a.documentId, field: 'trashed', value: false })
	expect(await a.db.one(app.documentTags.where({ id: identity.membershipId }))).toMatchObject({
		assigned: false
	})
	expect(await a.db.all(app.tags.where({ libraryId: a.id }))).toHaveLength(2)
	expect(await b.db.all(app.tags.where({ libraryId: a.id }))).toEqual([])
	expect(await b.db.all(app.documentTags.where({ libraryId: a.id }))).toEqual([])
	await expect(
		b.db
			.upsert(app.documentTags, identity.membershipId, { assigned: true })
			.wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	await expect(
		a.db
			.update(app.documentTags, identity.membershipId, { documentId: b.documentId })
			.wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	const foreignTag = await tagIdentity(b.id, b.documentId, 'Private')
	await b.db
		.upsert(app.tags, foreignTag.tagId, { libraryId: b.id, key: foreignTag.key, name: 'Private' })
		.wait({ tier: 'global' })
	await expect(
		a.db
			.update(app.documentTags, identity.membershipId, { tagId: foreignTag.tagId })
			.wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	await expect(a.db.delete(app.tags, identity.tagId).wait({ tier: 'global' })).rejects.toThrow(
		/denied|rejected/i
	)
	await expect(
		a.db.delete(app.documentTags, identity.membershipId).wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
})
