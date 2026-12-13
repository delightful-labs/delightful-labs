import type { Db, Transaction } from 'jazz-tools'
import { relatedRead, settledReads } from 'delightful-local-first/transactions/snapshot'
import { organizationMembershipQuery } from '../domain/organization-membership-query.js'
import { required } from '../domain/required.js'
import { app, type Account } from '../queries.js'
import { ACCOUNT_CURRENCY, type AccountCurrency } from '../domain/account-currency.js'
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
	db: Pick<Db, 'insert'>,
	organizationId: string,
	name: string,
	kind: Account['kind'],
	currency: AccountCurrency = ACCOUNT_CURRENCY.USD
) {
	const account = appAccountSchema.parse({ organizationId, name, kind, currency })
	return db.insert(app.accounts, account).wait({ tier: 'local' })
}

export function archiveAccount(db: Pick<Db, 'update'>, accountId: Account['id']) {
	return db.update(app.accounts, accountId, { archivedAt: new Date() }).wait({ tier: 'local' })
}
