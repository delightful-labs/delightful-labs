import { stageAccountAvailability } from './account-availability.js'
import type { Db, Transaction } from 'jazz-tools'
import { relatedRead, settledReads } from 'delightful-local-first/transactions/snapshot'
import { organizationMembershipQuery } from '../domain/organization-membership-query.js'
import { required } from '../domain/required.js'
import { app, type Account } from '../queries.js'
import { type AccountCurrency } from '../domain/account-currency.js'
import { appAccountSchema } from '../validation/accounts.js'

/** Read membership and grants through the operation’s admitted native reader. */
export async function readAccountAccess(
	tx: Pick<Transaction<'mergeable'>, 'one' | 'all'>,
	scope: { organizationId: string; identityId: string }
) {
	const [membership, grants] = await settledReads([
		relatedRead(() =>
			tx.one(required(organizationMembershipQuery(scope.organizationId, scope.identityId)))
		),
		relatedRead(() =>
			tx.all(
				app.accountMemberships.where({
					organizationId: scope.organizationId,
					userId: scope.identityId
				})
			)
		)
	])
	return { membership, grants }
}

export function createAccount(
	db: Pick<Db, 'transaction'>,
	organizationId: string,
	name: string,
	kind: Account['kind'],
	currency: AccountCurrency,
	categoryIds: readonly string[]
) {
	const account = appAccountSchema.parse({ organizationId, name, kind, currency })
	return db
		.transaction((tx) => {
			const row = tx.insert(app.accounts, account)
			stageAccountAvailability(tx, { organizationId, accountId: row.id, categoryIds, tagIds: [] })
			return row
		})
		.then((write) => write.wait({ tier: 'local' }))
}

export function archiveAccount(db: Pick<Db, 'update'>, accountId: Account['id']) {
	return db.update(app.accounts, accountId, { archivedAt: new Date() }).wait({ tier: 'local' })
}
