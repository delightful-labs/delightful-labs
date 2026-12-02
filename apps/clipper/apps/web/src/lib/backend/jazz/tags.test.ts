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
	await expect(b.db.delete(app.tags, identity.tagId).wait({ tier: 'global' })).rejects.toThrow(
		/denied|rejected/i
	)
	await expect(
		b.db.delete(app.documentTags, identity.membershipId).wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
})

it('renames a stable vocabulary and membership, archives without changing content, and removes all assignments on global delete', async () => {
	const a = await owner('global-tag-management')
	await change(a, { id: a.documentId, field: 'tag', value: 'Original', assigned: true })
	const identity = await tagIdentity(a.id, a.documentId, 'Original')
	const before = await a.db.one(app.libraryDocuments.where({ id: a.documentId }))
	await change(a, { id: identity.tagId, field: 'tagName', value: 'Renamed' })
	expect(await a.db.one(app.tags.where({ id: identity.tagId }))).toMatchObject({
		name: 'Renamed',
		key: 'cf-1.1.2:renamed'
	})
	await change(a, { id: a.documentId, field: 'tag', value: 'RENAMED', assigned: false })
	expect(await a.db.all(app.documentTags.where({ libraryId: a.id }))).toEqual([
		expect.objectContaining({ id: identity.membershipId, tagId: identity.tagId, assigned: false })
	])
	await change(a, { id: a.documentId, field: 'tag', value: 'Renamed', assigned: true })
	await change(a, { id: identity.tagId, field: 'tagArchived', value: true })
	expect(await a.db.one(app.tags.where({ id: identity.tagId }))).toMatchObject({
		archivedAt: expect.any(Date)
	})
	expect(await a.db.one(app.documentTags.where({ id: identity.membershipId }))).toMatchObject({
		assigned: true
	})
	await change(a, { id: a.documentId, field: 'tag', value: 'Renamed', assigned: false })
	await change(a, { id: identity.tagId, field: 'tagArchived', value: false })
	await change(a, { id: identity.tagId, field: 'tagDeleted', value: true })
	expect(await a.db.all(app.tags.where({ libraryId: a.id }))).toEqual([])
	expect(await a.db.all(app.documentTags.where({ libraryId: a.id }))).toEqual([])
	const staleRemoval = await toPromise(
		createActor(a.records.articles.organization.machine, {
			input: { id: a.documentId, field: 'tag', value: 'Renamed', assigned: false }
		}).start()
	)
	expect(staleRemoval.kind).toBe('failed')
	expect(await a.db.all(app.tags.where({ libraryId: a.id }))).toEqual([])
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toEqual(before)
})
it('refuses normalized rename/create collisions and restoring an archived namesake', async () => {
	const a = await owner('tag-collisions')
	const first = (await tagIdentity(a.id, a.documentId, 'Straße')).tagId,
		second = (await tagIdentity(a.id, a.documentId, 'Other')).tagId
	await change(a, { id: first, field: 'tagCreate', value: 'Straße' })
	await change(a, { id: second, field: 'tagCreate', value: 'Other' })
	const refused = await toPromise(
		createActor(a.records.articles.organization.machine, {
			input: { id: second, field: 'tagName', value: 'STRASSE' }
		}).start()
	)
	expect(refused).toMatchObject({ kind: 'blocked', reason: 'duplicateName' })
	expect(await a.db.one(app.tags.where({ id: second }))).toMatchObject({ name: 'Other' })
	await change(a, { id: first, field: 'tagArchived', value: true })
	await change(a, { id: second, field: 'tagName', value: 'STRASSE' })
	const restoration = await toPromise(
		createActor(a.records.articles.organization.machine, {
			input: { id: first, field: 'tagArchived', value: false }
		}).start()
	)
	expect(restoration).toMatchObject({ kind: 'blocked', reason: 'duplicateName' })
})

it.each(['rename', 'archive', 'delete'])(
	'preserves membership identity when reusing a name after %s',
	async (action) => {
		const a = await owner(`tag-name-reuse-${action}`)
		await change(a, { id: a.documentId, field: 'tag', value: 'Work', assigned: true })
		const original = await tagIdentity(a.id, a.documentId, 'Work')
		const before = await a.db.one(app.libraryDocuments.where({ id: a.documentId }))
		if (action === 'rename')
			await change(a, { id: original.tagId, field: 'tagName', value: 'Travel' })
		else if (action === 'archive')
			await change(a, { id: original.tagId, field: 'tagArchived', value: true })
		else await change(a, { id: original.tagId, field: 'tagDeleted', value: true })
		const previousMembership = await a.db.one(app.documentTags.where({ id: original.membershipId }))
		await change(a, { id: original.tagId, field: 'tagCreate', value: 'Work' })
		const replacement = await a.db.one(
			app.tags.where({ libraryId: a.id, name: 'Work', archivedAt: null })
		)
		if (!replacement) throw new Error('Expected a new active vocabulary identity')
		expect(replacement.id).not.toBe(original.tagId)
		await change(a, { id: a.documentId, field: 'tag', value: 'Work', assigned: true })
		const memberships = await a.db.all(app.documentTags.where({ libraryId: a.id }))
		expect(memberships).toHaveLength(action === 'delete' ? 1 : 2)
		const replacementMembership = memberships.find((item) => item.tagId === replacement.id)
		if (!replacementMembership) throw new Error('Expected a separate membership')
		expect(replacementMembership).toMatchObject({ assigned: true })
		expect(replacementMembership.id).not.toBe(original.membershipId)
		expect(await a.db.one(app.documentTags.where({ id: original.membershipId }))).toEqual(
			previousMembership
		)
		await change(a, { id: a.documentId, field: 'tag', value: 'Work', assigned: false })
		await change(a, { id: a.documentId, field: 'tag', value: 'Work', assigned: true })
		expect(await a.db.one(app.documentTags.where({ id: replacementMembership.id }))).toMatchObject({
			tagId: replacement.id,
			assigned: true
		})
		if (action === 'rename')
			expect(await a.db.one(app.documentTags.where({ id: original.membershipId }))).toEqual(
				previousMembership
			)
		expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toEqual(before)
	}
)
