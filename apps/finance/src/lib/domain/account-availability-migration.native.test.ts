import type { BackendClientSession } from 'jazz-tools/backend'
import { getJazzBackendClient } from 'delightful-local-first/backend/jazz/hosted-client'
import { afterEach, expect, it } from 'vitest'
import { startTestJazz, testApp, type TestJazz } from 'jazz-tools/testing'
import { createActor, toPromise } from 'xstate'
import {
	captureAccountAvailabilitySource,
	createAccountAvailabilityMigrationMachine
} from '../machines/workspaces/account-availability-migration.js'
import { app } from '../queries.js'
import previousSchema from '../../../tests/fixtures/availability/before-availability.app.json' with { type: 'json' }
import { transforms } from '../jazz.computed.js'
import permissions from '../jazz.permissions.json' with { type: 'json' }
import previousPermissions from '../../../tests/fixtures/availability/before-availability.permissions.json' with { type: 'json' }
import {
	prepareLegacyAccountAvailability,
	type LegacyAvailabilitySource
} from './account-availability-migration.js'

let server: TestJazz | undefined
let backend: BackendClientSession

afterEach(async () => {
	await server?.stop()
	server = undefined
})

it('upgrades production history without rewriting financial identities or exposing unused definitions', async () => {
	const previous = testApp(previousSchema, { transforms })
	server = await startTestJazz({ app: previous, permissions: previousPermissions })
	backend = await getJazzBackendClient(server.jazz)
	const ownerId = await server.jazz.createAccountFor('upgrade-owner')
	const userId = await server.jazz.createAccountFor('upgrade-collaborator')
	const organizationId = crypto.randomUUID(),
		accountId = crypto.randomUUID(),
		privateAccountId = crypto.randomUUID()
	const categoryId = crypto.randomUUID(),
		unusedCategoryId = crypto.randomUUID(),
		privateCategoryId = crypto.randomUUID(),
		tagId = crypto.randomUUID(),
		membershipId = crypto.randomUUID()
	const tx = backend.db.beginTransaction()
	tx.insert(
		previous.organizations,
		{ name: 'Upgrade', ownerId, kind: 'personal', defaultCurrency: 'USD' },
		{ id: organizationId }
	)
	tx.insert(previous.organizationMembers, {
		organizationId,
		userId: ownerId,
		role: 'owner',
		accountAccessMode: 'all'
	})
	tx.insert(
		previous.organizationMembers,
		{ organizationId, userId, role: 'member', accountAccessMode: 'selected' },
		{ id: membershipId }
	)
	tx.insert(
		previous.accounts,
		{ organizationId, name: 'Shared', kind: 'bank', currency: 'USD' },
		{ id: accountId }
	)
	tx.insert(
		previous.accounts,
		{ organizationId, name: 'Private', kind: 'bank', currency: 'USD' },
		{ id: privateAccountId }
	)
	tx.insert(previous.accountMemberships, {
		organizationId,
		userId,
		accountId,
		access: 'write',
		canDelete: true
	})
	for (const id of [categoryId, unusedCategoryId])
		tx.insert(
			previous.categories,
			{
				organizationId,
				name: 'Same name',
				kind: 'expense',
				isSystem: false
			},
			{ id }
		)
	tx.insert(
		previous.categories,
		{ organizationId, name: 'Private', kind: 'expense', isSystem: false },
		{ id: privateCategoryId }
	)
	for (const kind of ['expense', 'income'])
		tx.insert(previous.categories, {
			organizationId,
			name: kind,
			kind,
			isSystem: true
		})
	tx.insert(
		previous.tags,
		{
			organizationId,
			name: 'Used shared tag',
			kind: 'expense',
			categoryId
		},
		{ id: tagId }
	)
	const financial = tx.insert(previous.transactions, {
		organizationId,
		accountId,
		categoryId,
		amountMinor: 325,
		currency: 'USD',
		kind: 'expense',
		bookedOn: '2026-12-15',
		source: 'manual'
	})
	tx.insert(previous.transactionTags, {
		organizationId,
		transactionId: financial.id,
		tagId,
		assigned: true
	})
	await tx.commit().wait({ tier: 'global' })
	const capture = await backend.db.serializableTransaction(async (tx) => {
		const [accounts, categories, tags, transactions, transactionTags] = await Promise.all([
			tx.all(previous.accounts),
			tx.all(previous.categories),
			tx.all(previous.tags),
			tx.all(previous.transactions),
			tx.all(previous.transactionTags)
		])
		const source: LegacyAvailabilitySource = {
			accounts: accounts.map(({ id, organizationId }) => ({ id, organizationId })),
			categories: categories.map(({ id, organizationId, isSystem }) => ({
				id,
				organizationId,
				isSystem
			})),
			tags: tags.map(({ id, organizationId, categoryId }) => ({ id, organizationId, categoryId })),
			transactions: transactions.map(({ id, accountId, categoryId }) => ({
				id,
				accountId,
				categoryId
			})),
			transactionTags: transactionTags.map(({ id, transactionId, tagId, assigned }) => ({
				id,
				transactionId,
				tagId,
				assigned
			}))
		}
		return source
	})
	const prepared = await prepareLegacyAccountAvailability(capture.value)
	expect(
		prepared.accountCategories.some(
			(link) => link.categoryId === unusedCategoryId && link.accountId === accountId
		)
	).toBe(false)
	expect(await prepareLegacyAccountAvailability(capture.value)).toEqual(prepared)
	await server.redeploy({ app, permissions })
	backend = await getJazzBackendClient(server.jazz)
	// The additive release preserves the production graph before explicit availability staging.
	const retained = await captureAccountAvailabilitySource(backend.db, organizationId)
	expect(retained).toEqual(capture.value)
	const migration = createAccountAvailabilityMigrationMachine(backend.db)
	const input = {
		source: capture.value,
		operationId: crypto.randomUUID(),
		workspaceId: organizationId
	}
	const applied = await toPromise(createActor(migration, { input }).start())
	expect(applied).toMatchObject({
		outcome: 'completed',
		result: { outcome: 'succeeded', settlement: { kind: 'authorityAccepted' } }
	})
	const replay = await toPromise(createActor(migration, { input }).start())
	expect(replay).toMatchObject({
		outcome: 'completed',
		result: { outcome: 'observed', settlement: { kind: 'notStarted' } }
	})
	const recipient = await backend.forUser({ userId: 'upgrade-collaborator' })

	expect(
		(await recipient.all(app.categories, { tier: 'remote' })).map((category) => category.id)
	).toContain(categoryId)
	expect(
		(await recipient.all(app.categories, { tier: 'remote' })).map((category) => category.id)
	).not.toContain(unusedCategoryId)
	expect(
		(await recipient.all(app.categories, { tier: 'remote' })).map((category) => category.id)
	).not.toContain(privateCategoryId)
	expect((await recipient.all(app.tags, { tier: 'remote' })).map((tag) => tag.id)).toEqual([tagId])
	expect(
		(await recipient.all(app.accounts, { tier: 'remote' })).map((account) => account.id)
	).toEqual([accountId])
	expect(
		await recipient.one(app.transactions.where({ id: financial.id }), { tier: 'remote' })
	).toMatchObject({ id: financial.id, accountId, categoryId, amountMinor: 325, currency: 'USD' })
	await recipient
		.update(app.categories, categoryId, { name: 'Still editable' })
		.wait({ tier: 'global' })
	expect(
		(await backend.db.all(app.categories.where({ organizationId }))).filter(
			(category) => category.id === categoryId || category.id === unusedCategoryId
		)
	).toHaveLength(2)
	// A retained source is refused when its association inputs change.
	await backend.db
		.update(app.tags, tagId, { categoryId: unusedCategoryId })
		.wait({ tier: 'global' })
	expect(await toPromise(createActor(migration, { input }).start())).toMatchObject({
		outcome: 'completed',
		result: { outcome: 'blocked', reason: 'sourceChanged' }
	})
	expect(await backend.db.all(app.accountCategories.where({ organizationId }))).toHaveLength(
		prepared.accountCategories.length
	)
	expect(await backend.db.all(app.accountTags.where({ organizationId }))).toHaveLength(
		prepared.accountTags.length
	)
}, 30_000)
