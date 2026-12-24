import { relatedRead, settledReads } from 'delightful-local-first/transactions/snapshot'
import type { Transaction } from 'jazz-tools'
import type { AccountAvailabilityFacts } from '../machines/accounts/account-availability-policy.js'
import { app } from '../queries.js'

/** One snapshot owned by the invitation authority's serializable transaction. */
export async function readAccountAvailability(
	tx: Transaction<'serializable'>,
	organizationId: string,
	accountId: string
): Promise<AccountAvailabilityFacts | null> {
	const [account, categories, tags, transactions, categoryLinks, tagLinks] = await settledReads([
		relatedRead(() => tx.one(app.accounts.where({ id: accountId }))),
		relatedRead(() => tx.all(app.categories.where({ organizationId }))),
		relatedRead(() => tx.all(app.tags.where({ organizationId }))),
		relatedRead(() =>
			tx.all(app.transactions.where({ organizationId, accountId }).include({ tags: true }))
		),
		relatedRead(() => tx.all(app.accountCategories.where({ organizationId, accountId }))),
		relatedRead(() => tx.all(app.accountTags.where({ organizationId, accountId })))
	])
	if (!account || account.organizationId !== organizationId) return null
	return {
		organizationId,
		accountId,
		categories: categories.map(({ id, organizationId, kind, isSystem, deleted, archivedAt }) => ({
			id,
			organizationId,
			kind,
			isSystem,
			deleted,
			archivedAt: archivedAt?.getTime() ?? null
		})),
		tags: tags.map(({ id, organizationId, kind, categoryId }) => ({
			id,
			organizationId,
			kind,
			categoryId
		})),
		transactions: transactions.map(({ categoryId, kind }) => ({ categoryId, kind })),
		assignments: transactions.flatMap((row) =>
			row.tags.map(({ tagId, assigned }) => ({ tagId, assigned }))
		),
		categoryIds: categoryLinks.map((link) => link.categoryId),
		tagIds: tagLinks.map((link) => link.tagId)
	}
}

export { stageAccountAvailability } from '../data/account-availability.js'
