import { afterEach, expect, it } from 'vitest'
import { createPolicyTestApp, type PolicyTestApp } from 'jazz-tools/testing'
import { createActor, toPromise } from 'xstate'
import { app } from '../../queries.js'
import permissions from '../../jazz.permissions.json' with { type: 'json' }
import { createInternalTransferCreateMachine } from './internal-transfer-create.js'

let fixture: PolicyTestApp | undefined
const owner = {
	user_id: 'transfer-owner',
	authMode: 'device-account',
	claims: {}
} satisfies import('jazz-tools/testing').PolicyTestSession
const member = {
	user_id: 'transfer-member',
	authMode: 'device-account',
	claims: {}
} satisfies import('jazz-tools/testing').PolicyTestSession
const reader = {
	user_id: 'transfer-reader',
	authMode: 'device-account',
	claims: {}
} satisfies import('jazz-tools/testing').PolicyTestSession
const viewer = {
	user_id: 'transfer-viewer',
	authMode: 'device-account',
	claims: {}
} satisfies import('jazz-tools/testing').PolicyTestSession

afterEach(async () => {
	await fixture?.shutdown()
	fixture = undefined
})

async function seed() {
	fixture = await createPolicyTestApp(app, permissions, expect)
	const organizationId = crypto.randomUUID(),
		expenseAccountId = crypto.randomUUID(),
		incomeAccountId = crypto.randomUUID()
	const ownerId = fixture.accountFor(owner)
	await fixture.seed((db) => {
		return db.insert(
			app.organizations,
			{ name: 'Existing workspace', ownerId, kind: 'personal', defaultCurrency: 'USD' },
			{ id: organizationId }
		)
	})
	for (const [identity, role] of [
		[owner, 'owner'],
		[member, 'member'],
		[reader, 'member'],
		[viewer, 'viewer']
	] satisfies [typeof owner, 'owner' | 'member' | 'viewer'][]) {
		const userId = fixture.accountFor(identity)
		await fixture.seed((db) => {
			return db.insert(app.organizationMembers, {
				organizationId,
				userId,
				role,
				accountAccessMode: role === 'owner' ? 'all' : 'selected'
			})
		})
	}
	for (const id of [expenseAccountId, incomeAccountId])
		await fixture.seed((db) => {
			return db.insert(
				app.accounts,
				{ organizationId, name: id, kind: 'bank', currency: 'USD' },
				{ id }
			)
		})
	for (const identity of [member, reader, viewer]) {
		const userId = fixture.accountFor(identity)
		for (const accountId of identity === reader
			? [expenseAccountId]
			: [expenseAccountId, incomeAccountId])
			await fixture.seed((db) => {
				return db.insert(app.accountMemberships, {
					organizationId,
					userId,
					accountId,
					access: identity === member ? 'write' : 'read',
					canDelete: false
				})
			})
	}
	return { organizationId, expenseAccountId, incomeAccountId }
}

it.each([owner, member])(
	'creates and reuses protected Transfer categories with independently authorized image copies for $user_id',
	async (identity) => {
		const scope = await seed()
		if (!fixture) throw new Error('Missing fixture')
		const db = fixture.as(identity)
		const bytes = new Uint8Array([0, 1, 2, 255])
		const input = {
			db,
			identityId: fixture.accountFor(identity),
			...scope,
			expenseAmountMinor: 100,
			incomeAmountMinor: 100,
			expenseCurrency: 'USD',
			incomeCurrency: 'USD',
			bookedOn: '2026-12-24',
			description: 'Savings',
			attachments: [new File([bytes], 'receipt.png', { type: 'image/png' })]
		}
		const first = await toPromise(
			createActor(createInternalTransferCreateMachine(), { input }).start()
		)
		expect(first).toMatchObject({ outcome: 'succeeded' })
		if (first.outcome !== 'succeeded') throw new Error('Transfer failed')
		const transactions = await db.all(app.transactions, { tier: 'remote' })
		const categories = await db.all(app.categories, { tier: 'remote' })
		expect(transactions).toHaveLength(2)
		expect(categories).toHaveLength(2)
		for (const transaction of transactions)
			expect(categories.find((category) => category.id === transaction.categoryId)).toMatchObject({
				kind: transaction.kind,
				isSystem: true,
				systemPurpose: 'transfer',
				name: 'Transfer'
			})
		const files = await db.all(app.files, { tier: 'remote' })
		expect(files).toHaveLength(2)
		for (const file of files)
			expect(file).toMatchObject({ fileName: 'receipt.png', mimeType: 'image/png', data: bytes })
		expect(new Set(files.map((file) => file.transactionId)).size).toBe(2)
		const restricted = fixture.as(reader)
		const readable = await restricted.all(app.files, { tier: 'remote' })
		expect(readable).toHaveLength(1)
		expect(readable[0]?.transactionId).toBe(first.expenseTransactionId)
		await expect(
			db.expectDenied((writer) =>
				writer.update(app.categories, categories[0]?.id ?? '', { name: 'Changed' })
			)
		).resolves.toBeUndefined()
		const second = await toPromise(
			createActor(createInternalTransferCreateMachine(), { input }).start()
		)
		expect(second).toMatchObject({ outcome: 'succeeded' })
		expect(await db.all(app.categories, { tier: 'remote' })).toHaveLength(2)
	},
	30_000
)

it('refuses read-only creation before writing categories, images or transactions', async () => {
	const scope = await seed()
	if (!fixture) throw new Error('Missing fixture')
	const result = await toPromise(
		createActor(createInternalTransferCreateMachine(), {
			input: {
				db: fixture.as(viewer),
				identityId: fixture.accountFor(viewer),
				...scope,
				expenseAmountMinor: 100,
				incomeAmountMinor: 100,
				expenseCurrency: 'USD',
				incomeCurrency: 'USD',
				bookedOn: '2026-12-24'
			}
		}).start()
	)
	expect(result).toMatchObject({ outcome: 'denied', settlement: 'notStarted' })
	expect(await fixture.as(owner).all(app.transactions, { tier: 'remote' })).toHaveLength(0)
	expect(await fixture.as(owner).all(app.categories, { tier: 'remote' })).toHaveLength(0)
}, 30_000)
