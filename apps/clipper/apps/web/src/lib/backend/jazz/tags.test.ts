import { afterAll, beforeAll, expect, it, vi } from 'vitest'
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
async function initialize(a: Awaited<ReturnType<typeof owner>>) {
	const operationId = crypto.randomUUID()
	const result = await toPromise(
		createActor(a.records.articles.organization.initialize, {
			input: {
				attempt: {
					operationId,
					workspaceId: operationId,
					membershipId: operationId,
					draft: { libraryId: a.id }
				}
			}
		}).start()
	)
	if (result.settlement.kind === 'locallyPersisted') await result.settlement.workspace.global()
	return result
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
	expect(await a.db.all(app.tagOperations.where({ libraryId: a.id }))).toEqual([])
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
it('imports effective legacy membership and all historical vocabulary once without replacing observed native selections', async () => {
	const a = await owner('native-tag-import')
	const first = '00000000-0000-4000-8000-000000000009',
		next = '00000000-0000-4000-8000-000000000001'
	const row = {
		libraryId: a.id,
		documentId: a.documentId,
		key: 'cf-1.1.2:strasse',
		name: 'Straße',
		assigned: true,
		parents: '[]'
	}
	await a.db.insert(app.tagOperations, row, { id: first }).wait({ tier: 'global' })
	await a.db
		.insert(
			app.tagOperations,
			{ ...row, name: 'STRASSE', assigned: false, parents: JSON.stringify([first]) },
			{ id: next }
		)
		.wait({ tier: 'global' })
	const unknown = crypto.randomUUID()
	await a.db
		.insert(
			app.libraryDocuments,
			documentValues({
				...newDocument(unknown, a.id, null),
				libraryId: a.id,
				operationId: null,
				failure: null,
				createdAt: new Date()
			}),
			{ id: unknown }
		)
		.wait({ tier: 'global' })
	await a.db
		.insert(app.tagOperations, { ...row, documentId: unknown, name: 'Work', key: 'cf-1.1.2:work' })
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('succeeded')
	const identity = await tagIdentity(a.id, a.documentId, 'Straße')
	expect(await a.db.one(app.documentTags.where({ id: identity.membershipId }))).toMatchObject({
		assigned: false
	})
	// Historical spelling is the legacy vocabulary winner, not the last assignment spelling.
	expect(await a.db.one(app.tags.where({ id: identity.tagId }))).toMatchObject({ name: 'STRASSE' })
	await change(a, { id: a.documentId, field: 'tag', value: 'Straße', assigned: true })
	await a.db.update(app.tags, identity.tagId, { name: 'Straße' }).wait({ tier: 'global' })
	await a.db
		.insert(app.tagOperations, { ...row, assigned: false, parents: JSON.stringify([next]) })
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('blocked')
	expect(await a.db.one(app.documentTags.where({ id: identity.membershipId }))).toMatchObject({
		assigned: true
	})
	expect(await a.db.one(app.tags.where({ id: identity.tagId }))).toMatchObject({ name: 'Straße' })
	expect(await a.db.all(app.tagOperations.where({ libraryId: a.id }))).toHaveLength(4)
	// A newly known normalized association can still import on a later binding.
	await a.db
		.insert(app.tagOperations, { ...row, name: 'Later', key: 'cf-1.1.2:later' })
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('succeeded')
	expect(await a.db.all(app.tags.where({ libraryId: a.id }))).toHaveLength(3)
})
it('refuses malformed legacy evidence without staging partial native tags', async () => {
	const a = await owner('native-tag-malformed')
	await a.db
		.insert(app.tagOperations, {
			libraryId: a.id,
			documentId: a.documentId,
			key: 'cf-1.1.2:work',
			name: 'Work',
			assigned: true,
			parents: '{'
		})
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('failed')
	expect(await a.db.all(app.tags.where({ libraryId: a.id }))).toEqual([])
	expect(await a.db.all(app.documentTags.where({ libraryId: a.id }))).toEqual([])
})

it('keeps vocabulary when a local parent observation is incomplete and imports membership when that parent becomes known', async () => {
	const a = await owner('native-tag-partial-parent')
	await a.db
		.insert(app.tagOperations, {
			libraryId: a.id,
			documentId: a.documentId,
			key: 'cf-1.1.2:work',
			name: 'Work',
			assigned: true,
			parents: '[]'
		})
		.wait({ tier: 'global' })
	const begin = a.db.beginTransaction.bind(a.db)
	// Native storage/policies remain real; model one incomplete local document observation.
	vi.spyOn(a.db, 'beginTransaction').mockImplementationOnce(() => {
		const tx = begin()
		vi.spyOn(tx, 'all').mockResolvedValueOnce([])
		return tx
	})
	expect((await initialize(a)).outcome).toBe('succeeded')
	expect(await a.db.all(app.tags.where({ libraryId: a.id }))).toHaveLength(1)
	expect(await a.db.all(app.documentTags.where({ libraryId: a.id }))).toEqual([])
	expect((await initialize(a)).outcome).toBe('succeeded')
	expect(await a.db.all(app.documentTags.where({ libraryId: a.id }))).toEqual([
		expect.objectContaining({ documentId: a.documentId, assigned: true })
	])
})
