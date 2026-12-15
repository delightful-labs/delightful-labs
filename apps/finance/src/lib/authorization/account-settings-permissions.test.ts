import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPolicyTestApp, type PolicyTestApp, type TestDb } from 'jazz-tools/testing'
import { app } from '../queries.js'
import permissions from '../jazz.permissions.json' with { type: 'json' }
import type { AccountSharingBundle } from '../validation/accounts.js'

let fixture: PolicyTestApp
let collaborator: TestDb
let userId: string
let membershipId: string
let grantId: string
const organizationId = crypto.randomUUID()
const accountId = crypto.randomUUID()
const otherAccountId = crypto.randomUUID()
const categoryId = crypto.randomUUID()
const session = {
	user_id: 'settings-collaborator',
	authMode: 'device-account',
	claims: {}
} satisfies import('jazz-tools/testing').PolicyTestSession

beforeEach(async () => {
	fixture = await createPolicyTestApp(app, permissions, expect)
	collaborator = fixture.as(session)
	userId = fixture.accountFor(session)
	membershipId = crypto.randomUUID()
	grantId = crypto.randomUUID()
	await fixture.seed((seed) =>
		seed.insert(
			app.organizations,
			{
				name: 'Settings fixture',
				ownerId: crypto.randomUUID(),
				kind: 'personal',
				defaultCurrency: 'USD'
			},
			{ id: organizationId }
		)
	)
	for (const id of [accountId, otherAccountId])
		await fixture.seed((seed) =>
			seed.insert(
				app.accounts,
				{ organizationId, name: 'Ledger', kind: 'cash', currency: 'USD' },
				{ id }
			)
		)
	await fixture.seed((seed) =>
		seed.insert(
			app.categories,
			{ organizationId, name: 'Expense', kind: 'expense', isSystem: false },
			{ id: categoryId }
		)
	)
	await fixture.seed((seed) =>
		seed.insert(app.accountCategories, { organizationId, accountId, categoryId })
	)
	await fixture.seed((seed) =>
		seed.insert(
			app.organizationMembers,
			{ organizationId, userId, role: 'member', accountAccessMode: 'selected' },
			{ id: membershipId }
		)
	)
	await fixture.seed((seed) =>
		seed.insert(
			app.accountMemberships,
			{ organizationId, accountId, userId, access: 'write', canDelete: false },
			{ id: grantId }
		)
	)
}, 30000)
afterEach(async () => {
	await fixture?.shutdown()
})

async function bundle(sharingBundle: AccountSharingBundle) {
	await fixture.seed((seed) => seed.update(app.accountMemberships, grantId, { sharingBundle }))
}

describe('native account settings are distinct from transaction writing', () => {
	it('keeps a compatibility grant settings-off while permitting transaction entry', async () => {
		const transaction = await collaborator
			.insert(app.transactions, {
				organizationId,
				accountId,
				categoryId,
				kind: 'expense',
				amountMinor: 125,
				currency: 'USD',
				bookedOn: '2026-12-12',
				source: 'manual'
			})
			.wait({ tier: 'global' })
		expect(transaction.amountMinor).toBe(125)
		await expect(
			collaborator.expectDenied((writer) =>
				writer.update(app.accounts, accountId, { name: 'Denied' })
			)
		).resolves.toBeUndefined()
		await expect(
			collaborator.expectDenied((writer) =>
				writer.update(app.accounts, accountId, { archivedAt: new Date() })
			)
		).resolves.toBeUndefined()
	})
	it('keeps the default collaborator bundle settings-off', async () => {
		await bundle('collaborator')
		await expect(
			collaborator.expectDenied((writer) =>
				writer.update(app.accounts, accountId, { name: 'Denied' })
			)
		).resolves.toBeUndefined()
	})
	it('permits settings only for an explicitly enabled matching write grant', async () => {
		await bundle('collaboratorWithSettings')
		await collaborator.update(app.accounts, accountId, { name: 'Renamed' }).wait({ tier: 'global' })
		expect(
			(await collaborator.one(app.accounts.where({ id: accountId }), { tier: 'remote' }))?.name
		).toBe('Renamed')
		await expect(
			collaborator.expectDenied((writer) =>
				writer.update(app.accounts, otherAccountId, { name: 'Denied' })
			)
		).resolves.toBeUndefined()
		await collaborator
			.update(app.accounts, accountId, { archivedAt: new Date() })
			.wait({ tier: 'global' })
		expect(
			(await collaborator.one(app.accounts.where({ id: accountId }), { tier: 'remote' }))
				?.archivedAt
		).toBeInstanceOf(Date)
	})
	it('cannot self-enable settings or manufacture another grant', async () => {
		await expect(
			collaborator.expectDenied((writer) =>
				writer.update(app.accountMemberships, grantId, {
					sharingBundle: 'collaboratorWithSettings'
				})
			)
		).resolves.toBeUndefined()
		await expect(
			collaborator.expectDenied((writer) =>
				writer.insert(app.accountMemberships, {
					organizationId,
					userId,
					accountId: otherAccountId,
					access: 'write',
					canDelete: false,
					sharingBundle: 'collaboratorWithSettings'
				})
			)
		).resolves.toBeUndefined()
	})
	it('requires current membership even when a settings-enabled grant remains', async () => {
		await bundle('collaboratorWithSettings')
		await fixture.seed((seed) => seed.delete(app.organizationMembers, membershipId))
		await expect(
			collaborator.expectDenied((writer) =>
				writer.update(app.accounts, accountId, { name: 'Denied' })
			)
		).resolves.toBeUndefined()
	})
	it('does not let a malformed read grant opt into settings', async () => {
		await fixture.seed((seed) =>
			seed.update(app.accountMemberships, grantId, {
				access: 'read',
				sharingBundle: 'collaboratorWithSettings'
			})
		)
		await expect(
			collaborator.expectDenied((writer) =>
				writer.update(app.accounts, accountId, { name: 'Denied' })
			)
		).resolves.toBeUndefined()
	})
	it.each(['owner', 'admin'] satisfies ('owner' | 'admin')[])(
		'preserves existing %s settings access',
		async (role) => {
			await fixture.seed((seed) =>
				seed.update(app.organizationMembers, membershipId, { role, accountAccessMode: 'all' })
			)
			await collaborator
				.update(app.accounts, otherAccountId, { name: 'Managed' })
				.wait({ tier: 'global' })
			expect(
				(await collaborator.one(app.accounts.where({ id: otherAccountId }), { tier: 'remote' }))
					?.name
			).toBe('Managed')
		}
	)
})
