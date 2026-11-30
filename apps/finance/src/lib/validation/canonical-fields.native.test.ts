import { ZodError } from 'zod'
import { afterEach, expect, it } from 'vitest'
import {
	createPolicyTestApp,
	testApp,
	type PolicyTestApp,
	type PolicyTestSession
} from 'jazz-tools/testing'
import { app } from '../queries.js'
import appFile from '../jazz.app.json' with { type: 'json' }
import permissions from '../jazz.permissions.json' with { type: 'json' }
import { transforms } from '../jazz.computed.js'
import { MAX_AVATAR_BYTES } from './identity.js'

let authority: PolicyTestApp | undefined
afterEach(async () => {
	await authority?.shutdown()
	authority = undefined
})
async function fixture() {
	authority = await createPolicyTestApp(app, permissions, expect)
	const session = {
		user_id: 'canonical-native-owner',
		authMode: 'device-account',
		claims: {}
	} satisfies PolicyTestSession
	const userId = authority.accountFor(session),
		organizationId = crypto.randomUUID(),
		accountId = crypto.randomUUID(),
		categoryId = crypto.randomUUID()
	await authority.seed((db) =>
		db.insert(
			app.organizations,
			{ ownerId: userId, name: 'Canonical native', kind: 'personal', defaultCurrency: 'USD' },
			{ id: organizationId }
		)
	)
	await authority.seed((db) =>
		db.insert(app.organizationMembers, {
			organizationId,
			userId,
			role: 'owner',
			accountAccessMode: 'all'
		})
	)
	await authority.seed((db) =>
		db.insert(
			app.accounts,
			{ organizationId, name: 'Wallet', kind: 'cash', currency: 'USD' },
			{ id: accountId }
		)
	)
	await authority.seed((db) =>
		db.insert(
			app.categories,
			{ organizationId, name: 'Food', kind: 'expense', isSystem: false },
			{ id: categoryId }
		)
	)
	return { db: authority.as(session), organizationId, userId, accountId, categoryId }
}
it('normalizes native entity writes and preserves nullable profile clearing', async () => {
	const f = await fixture()
	const category = await f.db
		.insert(app.categories, {
			organizationId: f.organizationId,
			name: '  Native category  ',
			kind: 'expense',
			isSystem: false
		})
		.wait({ tier: 'global' })
	const tag = await f.db
		.insert(app.tags, { organizationId: f.organizationId, name: '  Native tag  ', kind: 'expense' })
		.wait({ tier: 'global' })
	await f.db
		.update(app.organizations, f.organizationId, { name: '  Native workspace  ' })
		.wait({ tier: 'global' })
	const profile = await f.db
		.insert(app.profiles, {
			userId: f.userId,
			displayName: '  Native profile  ',
			avatarData: new Uint8Array([1]),
			avatarMimeType: 'image/png'
		})
		.wait({ tier: 'global' })
	expect(category.name).toBe('Native category')
	expect(tag.name).toBe('Native tag')
	expect(profile.displayName).toBe('Native profile')
	expect(
		(await f.db.one(app.organizations.where({ id: f.organizationId }), { tier: 'remote' }))?.name
	).toBe('Native workspace')
	await f.db
		.update(app.profiles, profile.id, {
			displayName: null,
			avatarData: null,
			avatarMimeType: null
		})
		.wait({ tier: 'global' })
	expect(await f.db.one(app.profiles.where({ id: profile.id }), { tier: 'remote' })).toMatchObject({
		displayName: null,
		avatarData: null,
		avatarMimeType: null
	})
})
it('rejects blank names, unsupported workspace currency and out-of-bound avatars before issuing writes', async () => {
	const f = await fixture()
	expect(() =>
		f.db.insert(app.categories, {
			organizationId: f.organizationId,
			name: '  ',
			kind: 'expense',
			isSystem: false
		})
	).toThrow(ZodError)
	expect(() =>
		f.db.insert(app.tags, { organizationId: f.organizationId, name: '  ', kind: 'expense' })
	).toThrow(ZodError)
	expect(() => f.db.update(app.organizations, f.organizationId, { name: '  ' })).toThrow(ZodError)
	expect(() =>
		f.db.update(app.organizations, f.organizationId, { defaultCurrency: 'EUR' })
	).toThrow(ZodError)
	for (const avatarData of [new Uint8Array(), new Uint8Array(MAX_AVATAR_BYTES + 1)])
		expect(() => f.db.insert(app.profiles, { userId: f.userId, avatarData })).toThrow(ZodError)
	expect(() => f.db.insert(app.profiles, { userId: f.userId, displayName: '  ' })).toThrow(ZodError)
	expect(
		(await f.db.one(app.organizations.where({ id: f.organizationId }), { tier: 'remote' }))
			?.defaultCurrency
	).toBe('USD')
})
it('does not commit an earlier staged row when a later native transform rejects', async () => {
	const f = await fixture(),
		tx = f.db.beginTransaction(),
		id = crypto.randomUUID()
	tx.insert(
		app.accounts,
		{
			organizationId: f.organizationId,
			name: 'Staged valid account',
			kind: 'cash',
			currency: 'USD'
		},
		{ id }
	)
	expect(() =>
		tx.insert(app.categories, {
			organizationId: f.organizationId,
			name: ' ',
			kind: 'expense',
			isSystem: false
		})
	).toThrow(ZodError)
	tx.rollback()
	expect(await f.db.one(app.accounts.where({ id }), { tier: 'remote' })).toBeNull()
})
it('preserves historical names on read without retroactively normalizing stored rows', async () => {
	const f = await fixture()
	// A separate public test binding represents an older client without name normalization.
	const oldClient = testApp(JSON.stringify(appFile), {
		transforms: {
			...transforms,
			entityName: { from: (value: string) => value, to: (value: string) => value }
		}
	})
	const id = crypto.randomUUID(),
		categories = oldClient.categories
	if (!categories) throw new Error('Missing raw category binding')
	await f.db
		.insert(
			categories,
			{
				organizationId: f.organizationId,
				name: '  Legacy name  ',
				kind: 'expense',
				isSystem: false
			},
			{ id }
		)
		.wait({ tier: 'global' })
	expect((await f.db.one(app.categories.where({ id }), { tier: 'remote' }))?.name).toBe(
		'  Legacy name  '
	)
	await f.db.update(app.categories, id, { name: '  Future write  ' }).wait({ tier: 'global' })
	expect((await f.db.one(app.categories.where({ id }), { tier: 'remote' }))?.name).toBe(
		'Future write'
	)
})
for (const amountMinor of [-1, Number.MAX_SAFE_INTEGER + 1]) {
	it(`authority rejects raw minor units ${amountMinor} when a client bypasses application validation`, async () => {
		const f = await fixture()
		// Public SDK binding with an intentionally unchecked app transform; no SDK patches.
		const unchecked = testApp(JSON.stringify(appFile), {
			transforms: {
				...transforms,
				amountMinor: {
					from: (value: bigint) => Number(value),
					to: (value: number) => BigInt(value)
				}
			}
		})
		const values = {
			organizationId: f.organizationId,
			accountId: f.accountId,
			categoryId: f.categoryId,
			kind: 'expense',
			source: 'manual',
			bookedOn: '2026-11-26',
			currency: 'USD',
			amountMinor
		}
		const transactions = unchecked.transactions
		if (!transactions) throw new Error('Missing raw transaction binding')
		await f.db.expectDenied((db) => db.insert(transactions, values))
		const id = crypto.randomUUID()
		await f.db
			.insert(
				app.transactions,
				{ ...values, kind: 'expense', source: 'manual', amountMinor: 1 },
				{ id }
			)
			.wait({ tier: 'global' })
		await f.db.expectDenied((db) => db.update(transactions, id, { amountMinor }))
		expect((await f.db.one(app.transactions.where({ id }), { tier: 'remote' }))?.amountMinor).toBe(
			1
		)
	})
}
it('authority accepts zero and the maximum safe minor unit without rounding', async () => {
	const f = await fixture()
	for (const amountMinor of [0, Number.MAX_SAFE_INTEGER]) {
		const row = await f.db
			.insert(app.transactions, {
				organizationId: f.organizationId,
				accountId: f.accountId,
				categoryId: f.categoryId,
				kind: 'expense',
				source: 'manual',
				bookedOn: '2026-11-26',
				currency: 'USD',
				amountMinor
			})
			.wait({ tier: 'global' })
		expect(row.amountMinor).toBe(amountMinor)
	}
})
