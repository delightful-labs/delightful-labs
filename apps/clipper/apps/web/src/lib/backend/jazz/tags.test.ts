import schemaFile from './jazz.app.json' with { type: 'json' }
import { runTagContract } from 'delightful-tags/testing'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createActor, toPromise } from 'xstate'
import {
	testApp,
	createPolicyTestApp,
	type PolicyTestApp,
	type PolicyTestSession
} from 'jazz-tools/testing'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { createLibraryRecords } from './records.js'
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

async function add(a: Awaited<ReturnType<typeof owner>>, name: string) {
	const tagId = crypto.randomUUID()
	await change(a, { id: a.documentId, field: 'tag', value: tagId, name, assigned: true })
	const membership = await a.db.one(app.documentTags.where({ documentId: a.documentId, tagId }))
	if (!membership) throw new Error('Missing assignment')
	return { tagId, membershipId: membership.id }
}
it('uses opaque IDs, reuses assignments and enforces native owner and same-library references', async () => {
	const a = await owner('tag-owner'),
		b = await owner('tag-foreign')
	const tag = await add(a, 'Straße')
	await change(a, { id: a.documentId, field: 'tag', value: tag.tagId, assigned: false })
	await change(a, { id: a.documentId, field: 'tag', value: tag.tagId, assigned: true })
	expect(await a.db.all(app.documentTags.where({ documentId: a.documentId }))).toEqual([
		expect.objectContaining({ id: tag.membershipId, tagId: tag.tagId, assigned: true })
	])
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
it('refuses Unicode-equivalent names and a restore collision', async () => {
	const a = await owner('tag-collisions'),
		first = await add(a, 'Straße'),
		second = await add(a, 'Other')
	const run = (request: OrganizationRequest) =>
		toPromise(createActor(a.records.articles.organization.machine, { input: request }).start())
	expect(await run({ id: second.tagId, field: 'tagName', value: 'STRASSE' })).toMatchObject({
		kind: 'blocked',
		reason: 'duplicateName'
	})
	expect(
		await run({ id: crypto.randomUUID(), field: 'tagCreate', value: 'STRASSE' })
	).toMatchObject({ kind: 'blocked', reason: 'duplicateName' })
	await change(a, { id: first.tagId, field: 'tagArchived', value: true })
	await change(a, { id: second.tagId, field: 'tagName', value: 'STRASSE' })
	expect(await run({ id: first.tagId, field: 'tagArchived', value: false })).toMatchObject({
		kind: 'blocked',
		reason: 'duplicateName'
	})
})
it.each(['rename', 'archive', 'delete'])(
	'preserves existing relationships when a name is reused after %s',
	async (action) => {
		const a = await owner('name-reuse-' + action),
			first = await add(a, 'Work')
		if (action === 'rename') await change(a, { id: first.tagId, field: 'tagName', value: 'Travel' })
		else
			await change(
				a,
				action === 'archive'
					? { id: first.tagId, field: 'tagArchived', value: true }
					: { id: first.tagId, field: 'tagDeleted', value: true }
			)
		const old = await a.db.one(app.documentTags.where({ id: first.membershipId }))
		const replacement = await add(a, 'Work')
		expect(replacement.tagId).not.toBe(first.tagId)
		expect(replacement.membershipId).not.toBe(first.membershipId)
		expect(await a.db.one(app.documentTags.where({ id: first.membershipId }))).toEqual(old)
		await change(a, { id: a.documentId, field: 'tag', value: replacement.tagId, assigned: false })
		await change(a, { id: a.documentId, field: 'tag', value: replacement.tagId, assigned: true })
		expect(await a.db.one(app.documentTags.where({ id: replacement.membershipId }))).toMatchObject({
			tagId: replacement.tagId,
			assigned: true
		})
	}
)

it('satisfies the shared native tagging contract', async () => {
	const a = await owner('shared-contract')
	await runTagContract(
		{
			change: async (command) => {
				const request: OrganizationRequest =
					command.action === 'create'
						? { id: command.id, field: 'tagCreate', value: command.name }
						: command.action === 'rename'
							? { id: command.id, field: 'tagName', value: command.name }
							: command.action === 'delete'
								? { id: command.id, field: 'tagDeleted', value: true }
								: { id: command.id, field: 'tagArchived', value: command.action === 'archive' }
				const result = await toPromise(
					createActor(a.records.articles.organization.machine, { input: request }).start()
				)
				if (result.kind !== 'saved') return false
				await Promise.all(result.receipts.map((receipt) => receipt.global()))
				return true
			},
			select: async (ids) => {
				const previous = await a.db.all(app.documentTags.where({ documentId: a.documentId }))
				for (const id of new Set([
					...previous.filter((link) => link.assigned).map((link) => link.tagId),
					...ids
				]))
					await change(a, { id: a.documentId, field: 'tag', value: id, assigned: ids.includes(id) })
				return true
			},
			tags: () => a.db.all(app.tags.where({ libraryId: a.id })),
			assignments: () => a.db.all(app.documentTags.where({ documentId: a.documentId })),
			itemExists: async () => !!(await a.db.one(app.libraryDocuments.where({ id: a.documentId })))
		},
		(actual, expected) => expect(actual).toEqual(expected)
	)
})

it('keeps old-schema tag and relationship IDs while removing the old comparison-key field', async () => {
	const a = await owner('legacy-tag-data')
	const previous = testApp(schemaFile.history.cf210234ffe9)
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
