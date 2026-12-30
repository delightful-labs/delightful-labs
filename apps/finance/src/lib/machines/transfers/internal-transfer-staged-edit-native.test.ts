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
					access: identity === member || identity === reader ? 'write' : 'read',
					canDelete: false
				})
			})
	}
	return { organizationId, expenseAccountId, incomeAccountId }
}

async function paired(crossCurrency = false) {
	const scope = await seed()
	if (!fixture) throw new Error('Missing fixture')
	const db = fixture.as(owner)
	if (crossCurrency)
		await fixture.seed((seed) =>
			seed.update(app.accounts, scope.incomeAccountId, { currency: 'TZS' })
		)
	const created = await toPromise(
		createActor(createInternalTransferCreateMachine(), {
			input: {
				db,
				identityId: fixture.accountFor(owner),
				...scope,
				expenseAmountMinor: 100,
				incomeAmountMinor: crossCurrency ? 6500000 : 100,
				expenseCurrency: 'USD',
				incomeCurrency: crossCurrency ? 'TZS' : 'USD',
				bookedOn: '2026-12-24',
				description: 'Original'
			}
		}).start()
	)
	if (created.outcome !== 'succeeded') throw new Error('Could not seed pair')
	return { ...scope, db, created }
}

it.each(
	[owner, member].flatMap((identity) =>
		[false, true].flatMap((provider) =>
			[false, true].map((crossCurrency) => ({ identity, provider, crossCurrency }))
		)
	)
)(
	'accepts staged unlink/edit/relink under unchanged policies ($identity.user_id, provider=$provider, crossCurrency=$crossCurrency)',
	async ({ identity, provider, crossCurrency }) => {
		const f = await paired(crossCurrency)
		if (!fixture) throw new Error('Missing fixture')
		// Establish that the original creation has been accepted by the authority.
		expect(
			await f.db.one(app.internalTransfers.where({ id: f.created.transferId }), { tier: 'remote' })
		).not.toBeNull()
		if (provider) {
			for (const id of [f.created.expenseTransactionId, f.created.incomeTransactionId])
				await fixture.seed((seed) =>
					seed.update(app.transactions, id, { source: 'simplefin', externalId: `provider-${id}` })
				)
		}
		const db = fixture.as(identity)
		const replacementId = crypto.randomUUID()
		const old = await db.one(app.internalTransfers.where({ id: f.created.transferId }), {
			tier: 'remote'
		})
		if (!old) throw new Error('Missing original transfer')
		const clear = await db.transaction((tx) => {
			tx.update(app.transactions, old.expenseTransactionId, { internalTransferId: null })
			tx.update(app.transactions, old.incomeTransactionId, { internalTransferId: null })
		})
		await clear.wait({ tier: 'local' })
		const remove = db.delete(app.internalTransfers, old.id)
		await remove.wait({ tier: 'local' })
		const edit = await db.transaction((tx) => {
			tx.update(app.transactions, old.expenseTransactionId, {
				amountMinor: 125,
				description: 'Edited transfer'
			})
			tx.update(app.transactions, old.incomeTransactionId, {
				amountMinor: crossCurrency ? 6500000 : 125,
				description: 'Edited transfer'
			})
		})
		await edit.wait({ tier: 'local' })
		const relink = await db.transaction((tx) => {
			tx.insert(
				app.internalTransfers,
				{
					organizationId: old.organizationId,
					expenseTransactionId: old.expenseTransactionId,
					incomeTransactionId: old.incomeTransactionId,
					expenseAccountId: old.expenseAccountId,
					incomeAccountId: old.incomeAccountId,
					expenseAmountMinor: 125,
					incomeAmountMinor: crossCurrency ? 6500000 : 125,
					expenseCurrency: 'USD',
					incomeCurrency: crossCurrency ? 'TZS' : 'USD'
				},
				{ id: replacementId }
			)
			tx.update(app.transactions, old.expenseTransactionId, { internalTransferId: replacementId })
			tx.update(app.transactions, old.incomeTransactionId, { internalTransferId: replacementId })
		})
		await relink.wait({ tier: 'local' })
		// The workflow uses local receipts; qualification independently confirms every phase at the authority.
		for (const write of [clear, remove, edit, relink]) await write.wait({ tier: 'global' })
		const rows = await db.all(app.transactions.where({ organizationId: f.organizationId }), {
			tier: 'remote'
		})
		expect(rows).toHaveLength(2)
		expect(rows.map((row) => row.id).sort()).toEqual(
			[old.expenseTransactionId, old.incomeTransactionId].sort()
		)
		for (const row of rows)
			expect(row).toMatchObject({
				amountMinor: row.kind === 'income' && crossCurrency ? 6500000 : 125,
				description: 'Edited transfer',
				internalTransferId: replacementId,
				source: provider ? 'simplefin' : 'manual',
				...(provider ? { externalId: `provider-${row.id}` } : {})
			})
		expect(
			await db.one(app.internalTransfers.where({ id: replacementId }), { tier: 'remote' })
		).toMatchObject({ expenseAmountMinor: 125, incomeAmountMinor: crossCurrency ? 6500000 : 125 })
	},
	30_000
)
