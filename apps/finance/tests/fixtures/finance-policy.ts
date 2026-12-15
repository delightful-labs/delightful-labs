import { expect } from 'vitest'
import { createPolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { app } from '../../src/lib/queries.js'
import permissions from '../../src/lib/jazz.permissions.json' with { type: 'json' }

/** Disposable Finance tenancy/ledger setup; each caller owns shutdown. */
export async function createFinancePolicyFixture(subject: string) {
	const authority = await createPolicyTestApp(app, permissions, expect)
	const session = {
		user_id: subject,
		authMode: 'device-account',
		claims: {}
	} satisfies PolicyTestSession
	const userId = authority.accountFor(session),
		organizationId = crypto.randomUUID(),
		accountId = crypto.randomUUID(),
		categoryId = crypto.randomUUID()
	try {
		await authority.seed((db) => {
			const tx = db.beginTransaction()
			tx.insert(
				app.organizations,
				{
					ownerId: userId,
					name: 'Native policy fixture',
					kind: 'personal',
					defaultCurrency: 'USD'
				},
				{ id: organizationId }
			)
			tx.insert(app.organizationMembers, {
				organizationId,
				userId,
				role: 'owner',
				accountAccessMode: 'all'
			})
			tx.insert(
				app.accounts,
				{
					organizationId,
					name: 'Wallet',
					kind: 'cash',
					currency: 'USD'
				},
				{ id: accountId }
			)
			tx.insert(
				app.categories,
				{
					organizationId,
					name: 'Food',
					kind: 'expense',
					isSystem: false
				},
				{ id: categoryId }
			)
			tx.insert(app.accountCategories, { organizationId, accountId, categoryId })
			return tx.commit()
		})
		return { authority, db: authority.as(session), userId, organizationId, accountId, categoryId }
	} catch (error) {
		await authority.shutdown()
		throw error
	}
}
