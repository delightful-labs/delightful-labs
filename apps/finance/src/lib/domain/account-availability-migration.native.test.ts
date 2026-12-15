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

afterEach(async () => {
	await server?.stop()
	server = undefined
})

it('upgrades from a pre-cutover snapshot without losing unused scoped entries or rewriting financial identities', async () => {
	const previous = testApp(previousSchema, { transforms })
	server = await startTestJazz({ app: previous, permissions: previousPermissions })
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
	const tx = server.jazz.db.beginTransaction()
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
		{ organizationId, name: 'Shared', kind: 'bank', currency: 'USD', catalogScope: 'account' },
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
		membershipId,
		access: 'write',
		canDelete: true,
		sharingBundle: 'collaborator'
	})
	for (const id of [categoryId, unusedCategoryId])
		tx.insert(
			previous.categories,
			{
				organizationId,
				catalogAccountId: accountId,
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
			catalogAccountId: accountId,
			name: kind,
			kind,
			isSystem: true
		})
	tx.insert(
		previous.tags,
		{
			organizationId,
			catalogAccountId: accountId,
			name: 'Unused shared tag',
			kind: 'expense',
			categoryId: unusedCategoryId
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
	await tx.commit().wait({ tier: 'global' })
	const capture = await server.jazz.db.serializableTransaction(async (tx) => {
		const [accounts, categories, tags, transactions, transactionTags] = await Promise.all([
			tx.all(previous.accounts),
			tx.all(previous.categories),
			tx.all(previous.tags),
			tx.all(previous.transactions),
			tx.all(previous.transactionTags)
		])
		const source: LegacyAvailabilitySource = {
			accounts: accounts.map(({ id, organizationId, catalogScope }) => ({
				id,
				organizationId,
				catalogScope: catalogScope === 'account' ? 'account' : null
			})),
			categories: categories.map(({ id, organizationId, catalogAccountId, isSystem }) => ({
				id,
				organizationId,
				catalogAccountId,
				isSystem
			})),
			tags: tags.map(({ id, organizationId, catalogAccountId, categoryId }) => ({
				id,
				organizationId,
				catalogAccountId,
				categoryId
			})),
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
	expect(
		capture.value.categories.find((row) => row.id === unusedCategoryId)?.catalogAccountId
	).toBe(accountId)
	const prepared = await prepareLegacyAccountAvailability(capture.value)
	expect(
		prepared.accountCategories.some(
			(link) => link.categoryId === unusedCategoryId && link.accountId === accountId
		)
	).toBe(true)
	expect(await prepareLegacyAccountAvailability(capture.value)).toEqual(prepared)
	await server.redeploy({ app, permissions })
	// The additive release retains old metadata until explicit migration is confirmed.
	const retained = await captureAccountAvailabilitySource(server.jazz.db, organizationId)
	expect(retained).toEqual(capture.value)
	const migration = createAccountAvailabilityMigrationMachine(server.jazz.db)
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
	const recipient = await server.jazz.forReqUser(
		new Request(server.url + '/upgrade', {
			headers: { authorization: `Bearer ${server.bearer('upgrade-collaborator')}` }
		})
	)
	expect(
		(await recipient.all(app.categories, { tier: 'remote' })).map((category) => category.id)
	).toContain(unusedCategoryId)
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
		.update(app.categories, unusedCategoryId, { name: 'Still editable' })
		.wait({ tier: 'global' })
	expect(
		(await server.jazz.db.all(app.categories.where({ organizationId }))).filter(
			(category) => category.id === categoryId || category.id === unusedCategoryId
		)
	).toHaveLength(2)
	// A retained source is refused when its association inputs change.
	await server.jazz.db.update(app.tags, tagId, { categoryId }).wait({ tier: 'global' })
	expect(await toPromise(createActor(migration, { input }).start())).toMatchObject({
		outcome: 'completed',
		result: { outcome: 'blocked', reason: 'sourceChanged' }
	})
	expect(await server.jazz.db.all(app.accountCategories.where({ organizationId }))).toHaveLength(
		prepared.accountCategories.length
	)
	expect(await server.jazz.db.all(app.accountTags.where({ organizationId }))).toHaveLength(
		prepared.accountTags.length
	)
}, 30_000)
