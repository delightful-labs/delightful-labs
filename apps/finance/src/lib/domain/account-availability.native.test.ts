import type { BackendClientSession } from 'jazz-tools/backend'
import { getJazzBackendClient } from 'delightful-local-first/backend/jazz/hosted-client'
import { createCategory, createTag } from '../data/classification.js'
import { createAccount } from '../data/accounts.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startTestJazz, type TestJazz } from 'jazz-tools/testing'
import { app } from '../queries.js'
import permissions from '../jazz.permissions.json' with { type: 'json' }

let server: TestJazz
let backend: BackendClientSession
let ownerId: string
let collaboratorId: string
let workspaceId: string
let sharedAccountId: string
let privateAccountId: string
let membershipId: string
let categoryId: string
let privateCategoryId: string
let historyCategoryId: string
let tagId: string
let transactionId: string

async function client(user: 'owner' | 'collaborator') {
	return backend.forUser({ userId: user })
}

beforeEach(async () => {
	server = await startTestJazz({ app, permissions })
	backend = await getJazzBackendClient(server.jazz)
	ownerId = await server.jazz.createAccountFor('owner')
	collaboratorId = await server.jazz.createAccountFor('collaborator')
	workspaceId = crypto.randomUUID()
	sharedAccountId = crypto.randomUUID()
	privateAccountId = crypto.randomUUID()
	membershipId = crypto.randomUUID()
	categoryId = crypto.randomUUID()
	privateCategoryId = crypto.randomUUID()
	historyCategoryId = crypto.randomUUID()
	tagId = crypto.randomUUID()
	transactionId = crypto.randomUUID()
	const tx = backend.db.beginTransaction()
	tx.insert(
		app.organizations,
		{
			name: 'Availability',
			kind: 'personal',
			ownerId,
			defaultCurrency: 'USD'
		},
		{ id: workspaceId }
	)
	tx.insert(app.organizationMembers, {
		organizationId: workspaceId,
		userId: ownerId,
		role: 'owner',
		accountAccessMode: 'all'
	})
	tx.insert(
		app.organizationMembers,
		{
			organizationId: workspaceId,
			userId: collaboratorId,
			role: 'member',
			accountAccessMode: 'selected'
		},
		{ id: membershipId }
	)
	for (const [id, name] of [
		[sharedAccountId, 'Shared'],
		[privateAccountId, 'Private']
	]) {
		if (!id || !name) throw new Error('Missing account fixture')
		tx.insert(
			app.accounts,
			{ organizationId: workspaceId, name, kind: 'bank', currency: 'USD' },
			{ id }
		)
	}
	tx.insert(app.accountMemberships, {
		organizationId: workspaceId,
		accountId: sharedAccountId,
		userId: collaboratorId,
		access: 'write',
		canDelete: true,
		membershipId,
		sharingBundle: 'collaborator'
	})
	for (const [id, name] of [
		[categoryId, 'Groceries'],
		[privateCategoryId, 'Private medical'],
		[historyCategoryId, 'Historical']
	]) {
		if (!id || !name) throw new Error('Missing category fixture')
		tx.insert(
			app.categories,
			{ organizationId: workspaceId, name, kind: 'expense', isSystem: false },
			{ id }
		)
	}
	for (const accountId of [sharedAccountId, privateAccountId])
		tx.insert(app.accountCategories, { organizationId: workspaceId, accountId, categoryId })
	tx.insert(app.accountCategories, {
		organizationId: workspaceId,
		accountId: privateAccountId,
		categoryId: privateCategoryId
	})
	tx.insert(
		app.transactions,
		{
			organizationId: workspaceId,
			accountId: sharedAccountId,
			categoryId: historyCategoryId,
			amountMinor: 100,
			currency: 'USD',
			kind: 'expense',
			bookedOn: '2026-12-15',
			source: 'manual'
		},
		{ id: transactionId }
	)
	tx.insert(
		app.tags,
		{ organizationId: workspaceId, name: 'Holiday', kind: 'expense', categoryId },
		{ id: tagId }
	)
	tx.insert(app.accountTags, { organizationId: workspaceId, accountId: sharedAccountId, tagId })
	await tx.commit().wait({ tier: 'global' })
})

afterEach(async () => {
	await server?.stop()
})

describe('shared definitions with account availability', () => {
	it('limits definition and relationship reads without exposing private accounts', async () => {
		const owner = await client('owner'),
			collaborator = await client('collaborator')
		expect((await owner.all(app.categories)).map((row) => row.id).sort()).toEqual(
			[categoryId, privateCategoryId, historyCategoryId].sort()
		)
		expect((await collaborator.all(app.categories)).map((row) => row.id).sort()).toEqual(
			[categoryId, historyCategoryId].sort()
		)
		expect((await collaborator.all(app.accounts)).map((row) => row.id)).toEqual([sharedAccountId])
		expect((await collaborator.all(app.accountCategories)).map((row) => row.accountId)).toEqual([
			sharedAccountId
		])
	})

	it('shares edits and archive while preserving history and denying deletion', async () => {
		const owner = await client('owner'),
			collaborator = await client('collaborator')
		await collaborator
			.update(app.categories, categoryId, { name: 'Food', archivedAt: new Date() })
			.wait({ tier: 'global' })
		expect((await owner.one(app.categories.where({ id: categoryId })))?.name).toBe('Food')
		expect(
			(await collaborator.one(app.transactions.where({ id: transactionId })))?.categoryId
		).toBe(historyCategoryId)
		await expect(
			collaborator.delete(app.categories, categoryId).wait({ tier: 'global' })
		).rejects.toThrow()
		await expect(collaborator.delete(app.tags, tagId).wait({ tier: 'global' })).rejects.toThrow()
		await expect(
			collaborator.update(app.categories, categoryId, { deleted: true }).wait({ tier: 'global' })
		).rejects.toThrow()
	})

	it('cannot publish a guessed or history-only definition through its own new link', async () => {
		const collaborator = await client('collaborator')
		for (const id of [privateCategoryId, historyCategoryId])
			await expect(
				collaborator
					.insert(app.accountCategories, {
						organizationId: workspaceId,
						accountId: sharedAccountId,
						categoryId: id
					})
					.wait({ tier: 'global' })
			).rejects.toThrow()
		await expect(
			collaborator
				.update(app.categories, historyCategoryId, { name: 'Changed' })
				.wait({ tier: 'global' })
		).rejects.toThrow()
	})

	it('cannot disclose a private category by pointing a readable tag at it', async () => {
		const collaborator = await client('collaborator')
		const linkId = crypto.randomUUID()
		const tx = collaborator.beginTransaction()
		const tag = tx.insert(app.tags, {
			organizationId: workspaceId,
			name: 'Guessed parent',
			kind: 'expense',
			categoryId: privateCategoryId,
			initialAvailabilityId: linkId
		})
		tx.insert(
			app.accountTags,
			{ organizationId: workspaceId, accountId: sharedAccountId, tagId: tag.id },
			{ id: linkId }
		)
		await expect(tx.commit().wait({ tier: 'global' })).rejects.toThrow()
		await expect(
			collaborator
				.update(app.tags, tagId, { categoryId: privateCategoryId })
				.wait({ tier: 'global' })
		).rejects.toThrow()
		expect(
			await collaborator.one(app.categories.where({ id: privateCategoryId }), { tier: 'remote' })
		).toBeNull()
	})

	it('creates a category and tag with immutable first links in one native transaction', async () => {
		const collaborator = await client('collaborator')
		const categoryLinkId = crypto.randomUUID(),
			tagLinkId = crypto.randomUUID()
		const tx = collaborator.beginTransaction()
		const category = tx.insert(app.categories, {
			organizationId: workspaceId,
			name: 'New category',
			kind: 'expense',
			isSystem: false,
			initialAvailabilityId: categoryLinkId
		})
		tx.insert(
			app.accountCategories,
			{
				organizationId: workspaceId,
				accountId: sharedAccountId,
				categoryId: category.id
			},
			{ id: categoryLinkId }
		)
		const tag = tx.insert(app.tags, {
			organizationId: workspaceId,
			name: 'New tag',
			kind: 'expense',
			categoryId: category.id,
			initialAvailabilityId: tagLinkId
		})
		tx.insert(
			app.accountTags,
			{
				organizationId: workspaceId,
				accountId: sharedAccountId,
				tagId: tag.id
			},
			{ id: tagLinkId }
		)
		await tx.commit().wait({ tier: 'global' })
		expect((await collaborator.one(app.categories.where({ id: category.id })))?.name).toBe(
			'New category'
		)
		expect((await collaborator.one(app.tags.where({ id: tag.id })))?.categoryId).toBe(category.id)
		await expect(
			collaborator
				.update(app.categories, category.id, {
					initialAvailabilityId: crypto.randomUUID()
				})
				.wait({ tier: 'global' })
		).rejects.toThrow()
	})

	it('lets an admin reuse a workspace definition through an independent link', async () => {
		const owner = await client('owner'),
			collaborator = await client('collaborator')
		await owner
			.insert(app.accountCategories, {
				organizationId: workspaceId,
				accountId: sharedAccountId,
				categoryId: privateCategoryId
			})
			.wait({ tier: 'global' })
		expect((await collaborator.one(app.categories.where({ id: privateCategoryId })))?.name).toBe(
			'Private medical'
		)
		expect(
			(await collaborator.all(app.accountCategories.where({ categoryId: privateCategoryId }))).map(
				(row) => row.accountId
			)
		).toEqual([sharedAccountId])
	})

	it('rejects a stale membership-bound grant after replacement', async () => {
		const collaborator = await client('collaborator')
		const tx = backend.db.beginTransaction()
		tx.delete(app.organizationMembers, membershipId)
		tx.insert(app.organizationMembers, {
			organizationId: workspaceId,
			userId: collaboratorId,
			role: 'member',
			accountAccessMode: 'selected'
		})
		await tx.commit().wait({ tier: 'global' })
		expect(await collaborator.all(app.categories)).toEqual([])
		expect(await collaborator.all(app.accountCategories)).toEqual([])
	})
})

it('uses app creation adapters for normalized definitions and their first availability links', async () => {
	const collaborator = await client('collaborator')
	const category = await createCategory(
		collaborator,
		workspaceId,
		'  Household  ',
		'expense',
		sharedAccountId
	)
	const tag = await createTag(
		collaborator,
		workspaceId,
		'  Weekend  ',
		'expense',
		category.id,
		sharedAccountId
	)
	expect(category.name).toBe('Household')
	expect(tag.name).toBe('Weekend')
	expect(
		await collaborator.one(
			app.accountCategories.where({ id: category.initialAvailabilityId ?? '' })
		)
	).toMatchObject({ accountId: sharedAccountId, categoryId: category.id })
	expect(
		await collaborator.one(app.accountTags.where({ id: tag.initialAvailabilityId ?? '' }))
	).toMatchObject({ accountId: sharedAccountId, tagId: tag.id })
	await collaborator.update(app.tags, tag.id, { archivedAt: new Date() }).wait({ tier: 'global' })
	expect(await (await client('owner')).one(app.tags.where({ id: tag.id }))).toMatchObject({
		name: 'Weekend',
		archivedAt: expect.any(Date)
	})
})

it('creates an account with relationships to the existing system definitions', async () => {
	const owner = await client('owner')
	const systemCategories = await Promise.all(
		(['expense', 'income'] satisfies ('expense' | 'income')[]).map((kind) =>
			owner
				.insert(app.categories, { organizationId: workspaceId, name: kind, kind, isSystem: true })
				.wait({ tier: 'global' })
		)
	)
	const ids = systemCategories.map((category) => category.id)
	const account = await createAccount(owner, workspaceId, '  New account  ', 'bank', 'USD', ids)
	expect(account.name).toBe('New account')
	expect(
		(await owner.all(app.accountCategories.where({ accountId: account.id })))
			.map((link) => link.categoryId)
			.sort()
	).toEqual(ids.sort())
	expect(
		(await owner.all(app.categories))
			.filter((category) => category.isSystem)
			.map((category) => category.id)
			.sort()
	).toEqual(ids.sort())
})
