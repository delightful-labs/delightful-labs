import type { Db, InsertOf, Transaction, WriteWaitOptions } from 'jazz-tools'
import { app } from '#lib/queries.js'
import { stageAccountAvailability } from '#lib/data/account-availability.js'

type Writer = Pick<Transaction<'mergeable'>, 'insert'>
type InsertOptions = Parameters<Db['insert']>[2]
type LedgerValues = InsertOf<typeof app.transactions>
type AssignmentValues = InsertOf<typeof app.transactionTags> & { accountId: string }

/** Explicit owner-created fixture data uses the same native relationship staging as the app. */
export function stageFixtureTransaction(tx: Writer, values: LedgerValues, options?: InsertOptions) {
	stageAccountAvailability(tx, {
		organizationId: values.organizationId,
		accountId: values.accountId,
		categoryIds: [values.categoryId],
		tagIds: []
	})
	return tx.insert(app.transactions, values, options)
}
export function stageFixtureTransactionTag(
	tx: Writer,
	values: AssignmentValues,
	options?: InsertOptions
) {
	stageAccountAvailability(tx, {
		organizationId: values.organizationId,
		accountId: values.accountId,
		categoryIds: [],
		tagIds: [values.tagId]
	})
	return tx.insert(app.transactionTags, values, options)
}
export async function fixtureTransaction(
	db: Pick<Db, 'transaction'>,
	values: LedgerValues,
	options: InsertOptions = undefined,
	durability: WriteWaitOptions = { tier: 'global' }
) {
	const write = await db.transaction((tx) => stageFixtureTransaction(tx, values, options))
	return write.wait(durability)
}
export async function fixtureTransactionTag(
	db: Pick<Db, 'transaction'>,
	values: AssignmentValues,
	options: InsertOptions = undefined,
	durability: WriteWaitOptions = { tier: 'global' }
) {
	const write = await db.transaction((tx) => stageFixtureTransactionTag(tx, values, options))
	return write.wait(durability)
}

export async function fixtureClassificationAccount(
	db: Pick<Db, 'transaction'>,
	organizationId: string,
	categoryIds: readonly string[],
	tagIds: readonly string[]
) {
	const write = await db.transaction((tx) => {
		const account = tx.insert(app.accounts, {
			organizationId,
			name: 'Classification access',
			kind: 'cash',
			currency: 'USD'
		})
		stageAccountAvailability(tx, { organizationId, accountId: account.id, categoryIds, tagIds })
		return account
	})
	return write.wait({ tier: 'global' })
}
