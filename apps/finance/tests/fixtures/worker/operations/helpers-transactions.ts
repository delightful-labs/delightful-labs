import { fixtureTransaction, fixtureTransactionTag } from '../classifications.js'
import { fixtureChangeMember } from '../authority.js'
import type { Page } from '@playwright/test'

import { fixtureWindow as window } from '../state.js'

export const operation19 = async (
	scenario:
		| 'manual'
		| 'imported'
		| 'imported-income'
		| 'archived'
		| 'viewer'
		| 'check'
		| 'expense-check'
		| 'transfer'
) => {
	// These provider rows represent already-synced endpoints. A later transaction's
	// permission checks cannot rely on unaccepted writes from this fixture.
	const tier = scenario === 'transfer' ? 'global' : 'local'

	const { app }: typeof import('#lib/queries.js') = await import('#lib/queries.js')
	const { getCurrentJazzSession }: typeof import('../session.js') = await import('../session.js')
	const snapshot = getCurrentJazzSession()?.getSnapshot()
	if (!snapshot?.client || !snapshot.user) throw new Error('Test session is not ready.')
	const db = snapshot.client.db
	const [organization] = await db.all(app.organizations)
	if (!organization) throw new Error('Missing organization.')
	const account = await db
		.insert(app.accounts, {
			organizationId: organization.id,
			name: 'Editable ledger',
			kind: 'cash',
			currency: 'USD'
		})
		.wait({ tier })
	const destination =
		scenario === 'check' || scenario === 'transfer'
			? await db
					.insert(app.accounts, {
						organizationId: organization.id,
						name: 'Destination ledger',
						kind: 'cash',
						currency: 'USD'
					})
					.wait({ tier })
			: null
	const category = await db
		.insert(app.categories, {
			organizationId: organization.id,
			name: 'Editable category',
			kind: scenario === 'check' || scenario === 'imported-income' ? 'income' : 'expense',
			isSystem: false
		})
		.wait({ tier })
	const base = {
		organizationId: organization.id,
		accountId: account.id,
		categoryId: category.id,
		amountMinor: scenario === 'transfer' ? 100 : 1234,
		currency: 'USD',
		bookedOn: scenario === 'transfer' ? '2026-10-25' : '2026-10-18',
		memo: 'Original memo'
	}
	const isIncome = scenario === 'check' || scenario === 'imported-income'
	const check =
		scenario === 'check' || scenario === 'expense-check'
			? await db
					.insert(app.checks, {
						organizationId: organization.id,
						accountId: account.id,
						checkNumber: '100',
						checkDate: base.bookedOn
					})
					.wait({ tier })
			: null
	const destinationCategory =
		scenario === 'transfer'
			? await db
					.insert(app.categories, {
						organizationId: organization.id,
						name: 'Destination category',
						kind: 'income',
						isSystem: false
					})
					.wait({ tier })
			: null
	const saved = await fixtureTransaction(
		db,
		{
			...base,
			kind: isIncome ? 'income' : 'expense',
			source:
				scenario === 'imported' || scenario === 'imported-income' || scenario === 'transfer'
					? 'simplefin'
					: 'manual',
			...(scenario === 'imported' || scenario === 'imported-income' || scenario === 'transfer'
				? { externalId: 'imported-edit-test' }
				: {}),
			...(check ? { paymentMethod: 'check', checkId: check.id } : {})
		},
		undefined,
		{ tier }
	)
	const counterpart =
		destination && destinationCategory
			? await fixtureTransaction(
					db,
					{
						...base,
						accountId: destination.id,
						categoryId: destinationCategory.id,
						kind: 'income',
						source: 'simplefin',
						externalId: 'imported-transfer-counterpart'
					},
					undefined,
					{ tier }
				)
			: null
	if (scenario === 'transfer' && destination && destinationCategory) {
		await fixtureTransaction(
			db,
			{
				...base,
				amountMinor: 101,
				accountId: destination.id,
				categoryId: destinationCategory.id,
				kind: 'income',
				source: 'manual'
			},
			undefined,
			{ tier }
		)
	}
	const tag = await db
		.insert(app.tags, {
			organizationId: organization.id,
			kind: isIncome ? 'income' : 'expense',
			name: 'Historical',
			categoryId: category.id
		})
		.wait({ tier })
	const link = await fixtureTransactionTag(
		db,
		{
			organizationId: organization.id,
			accountId: account.id,
			transactionId: saved.id,
			tagId: tag.id
		},
		undefined,
		{ tier }
	)
	await db.update(app.tags, link.tagId, { archivedAt: new Date() }).wait({ tier })
	if (scenario === 'archived')
		await db.update(app.accounts, account.id, { archivedAt: new Date() }).wait({ tier })
	if (scenario === 'viewer') {
		const [member] = await db.all(
			app.organizationMembers.where({
				organizationId: organization.id,
				userId: snapshot.user.accountId
			})
		)
		if (!member) throw new Error('Missing membership')
		await fixtureChangeMember(member.id, { role: 'viewer' })
	}
	return {
		id: saved.id,
		counterpartId: counterpart?.id,
		accountId: account.id,
		destinationAccountId: destination?.id,
		categoryId: category.id,
		linkId: link.id,
		tagId: link.tagId
	}
}

export const operation172 = async (id: string) => {
	const { app }: typeof import('#lib/queries.js') = await import('#lib/queries.js')
	const { getCurrentJazzSession }: typeof import('../session.js') = await import('../session.js')
	const db = getCurrentJazzSession()?.getSnapshot().client?.db
	if (!db) throw new Error('Missing database')
	const [row] = await db.all(app.transactions.where({ id }))
	const links = await db.all(app.transactionTags.where({ transactionId: id }))
	const transfers = await db.all(app.internalTransfers.where({ expenseTransactionId: id }))
	const check = row?.checkId
		? await db.one(app.checks.where({ id: row.checkId }), { tier: 'local-first' })
		: null
	return {
		accountId: row?.accountId,
		amountMinor: row?.amountMinor,
		internalTransferId: row?.internalTransferId,
		memo: row?.memo,
		description: row?.description,
		categoryId: row?.categoryId,
		source: row?.source,
		externalId: row?.externalId,
		paymentMethod: row?.paymentMethod,
		checkId: row?.checkId,
		links: links.filter((link) => link.assigned).map(({ id, tagId }) => ({ id, tagId })),
		transfers: transfers.map(({ expenseTransactionId, incomeTransactionId }) => ({
			expenseTransactionId,
			incomeTransactionId
		})),
		checkNumber: check?.checkNumber,
		checkAccountId: check?.accountId
	}
}
