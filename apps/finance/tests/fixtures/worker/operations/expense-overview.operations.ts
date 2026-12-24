import { fixtureTransaction, fixtureTransactionTag } from '../classifications.js'
import { fixtureWindow as window } from '../state.js'

export const operation8 = async () => {
	const { app }: typeof import('#lib/queries.js') = await import('#lib/queries.js')
	const { getCurrentJazzSession }: typeof import('../session.js') = await import('../session.js')
	const db = getCurrentJazzSession()?.getSnapshot().client?.db
	if (!db) throw new Error('Missing database')
	const [org] = await db.all(app.organizations)
	if (!org) throw new Error('Missing workspace')
	const account = await db
		.insert(app.accounts, {
			organizationId: org.id,
			name: 'Overview ledger',
			kind: 'cash',
			currency: 'USD'
		})
		.wait({ tier: 'local' })
	const tzsAccount = await db
		.insert(app.accounts, {
			organizationId: org.id,
			name: 'TZS ledger',
			kind: 'cash',
			currency: 'TZS'
		})
		.wait({ tier: 'local' })

	const food = await db
		.insert(app.categories, {
			organizationId: org.id,
			name: 'Overview food',
			kind: 'expense',
			isSystem: false
		})
		.wait({ tier: 'local' })
	const travel = await db
		.insert(app.categories, {
			organizationId: org.id,
			name: 'Overview travel',
			kind: 'expense',
			isSystem: false
		})
		.wait({ tier: 'local' })
	function date(days: number) {
		const d = new Date()
		d.setDate(d.getDate() - days)
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
	}
	const transactions = new Map<string, string>()
	for (const row of [
		{
			description: 'Recent food',
			categoryId: food.id,
			amountMinor: 1000,
			bookedOn: date(0),
			currency: 'USD'
		},
		{
			description: 'Boundary food',
			categoryId: food.id,
			amountMinor: 2000,
			bookedOn: date(6),
			currency: 'USD'
		},
		{
			description: 'Older travel',
			categoryId: travel.id,
			amountMinor: 9000,
			bookedOn: date(29),
			currency: 'USD'
		},
		{
			description: 'Outside range',
			categoryId: food.id,
			amountMinor: 99999,
			bookedOn: date(30),
			currency: 'USD'
		},
		{
			description: 'TZS expense',
			categoryId: food.id,
			amountMinor: 500,
			bookedOn: date(0),
			currency: 'TZS'
		}
	]) {
		const transaction = await fixtureTransaction(
			db,
			{
				...row,
				organizationId: org.id,
				accountId: row.currency === 'TZS' ? tzsAccount.id : account.id,
				kind: 'expense',
				source: 'manual'
			},
			undefined,
			{ tier: 'local' }
		)
		transactions.set(row.description, transaction.id)
	}
	const salary = await db
		.insert(app.categories, {
			organizationId: org.id,
			name: 'Overview salary',
			kind: 'income',
			isSystem: false
		})
		.wait({ tier: 'local' })
	const other = await db
		.insert(app.accounts, {
			organizationId: org.id,
			name: 'Other ledger',
			kind: 'cash',
			currency: 'USD'
		})
		.wait({ tier: 'local' })
	const tracked = await db
		.insert(app.tags, {
			organizationId: org.id,
			name: 'Tracked',
			kind: 'expense',
			categoryId: food.id
		})
		.wait({ tier: 'local' })
	const payday = await db
		.insert(app.tags, {
			organizationId: org.id,
			name: 'Payday',
			kind: 'income',
			categoryId: salary.id
		})
		.wait({ tier: 'local' })
	const emptyTag = await db
		.insert(app.tags, {
			organizationId: org.id,
			name: 'Unused tag',
			kind: 'expense',
			categoryId: food.id
		})
		.wait({ tier: 'local' })
	const emptyCategory = await db
		.insert(app.categories, {
			organizationId: org.id,
			name: 'Unused category',
			kind: 'expense',
			isSystem: false
		})
		.wait({ tier: 'local' })
	for (const item of [
		{ accountId: account.id, description: 'Recent salary', amountMinor: 50000 },
		{ accountId: other.id, description: 'Other salary', amountMinor: 25000 }
	]) {
		const transaction = await fixtureTransaction(
			db,
			{
				...item,
				organizationId: org.id,
				categoryId: salary.id,
				kind: 'income',
				source: 'manual',
				currency: 'USD',
				bookedOn: date(0)
			},
			undefined,
			{ tier: 'local' }
		)
		transactions.set(item.description, transaction.id)
		await fixtureTransactionTag(
			db,
			{
				organizationId: org.id,
				accountId: item.accountId,
				transactionId: transaction.id,
				tagId: payday.id
			},
			undefined,
			{ tier: 'local' }
		)
	}
	const recent = transactions.get('Recent food')
	if (!recent) throw new Error('Missing seeded food')
	await fixtureTransactionTag(
		db,
		{ organizationId: org.id, accountId: account.id, transactionId: recent, tagId: tracked.id },
		undefined,
		{ tier: 'local' }
	)
	// Empty definitions are intentionally available to the account, so links can show an empty result.
	const { stageAccountAvailability } = await import('#lib/data/account-availability.js')
	const availability = await db.transaction((tx) =>
		stageAccountAvailability(tx, {
			organizationId: org.id,
			accountId: account.id,
			categoryIds: [emptyCategory.id],
			tagIds: [emptyTag.id]
		})
	)
	await availability.wait({ tier: 'local' })
	return {
		workspaceId: org.id,
		accountId: account.id,
		otherAccountId: other.id,
		foodId: food.id,
		travelId: travel.id,
		salaryId: salary.id,
		trackedId: tracked.id,
		paydayId: payday.id,
		emptyTagId: emptyTag.id,
		emptyCategoryId: emptyCategory.id,
		expenseId: recent,
		incomeId: transactions.get('Recent salary')
	}
}
