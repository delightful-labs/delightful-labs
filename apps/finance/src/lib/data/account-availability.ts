import type { Transaction } from 'jazz-tools'
import { app } from '../queries.js'
import type { AccountAvailabilityPlan } from '../domain/account-availability.js'

/** One selected additive batch; the caller owns admission, transaction and settlement. */
export function stageAccountAvailability(
	tx: Pick<Transaction<'mergeable'>, 'insert'>,
	plan: AccountAvailabilityPlan
) {
	for (const categoryId of plan.categoryIds)
		tx.insert(app.accountCategories, {
			organizationId: plan.organizationId,
			accountId: plan.accountId,
			categoryId
		})
	for (const tagId of plan.tagIds)
		tx.insert(app.accountTags, {
			organizationId: plan.organizationId,
			accountId: plan.accountId,
			tagId
		})
}
