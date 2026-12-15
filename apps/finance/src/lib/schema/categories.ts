import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
import { schema as s } from 'jazz-tools'

export const categoriesSchema = {
	categories: s.table(
		{
			organizationId: s.uuid(),
			// Immutable upgrade provenance; never assigned by new writes.
			catalogAccountId: s.uuid().optional(),
			initialAvailabilityId: s.uuid().optional(),
			name: s.string().transform('entityName', s.string()),
			kind: s.enum(EXPENSE, INCOME),
			isSystem: s.boolean(),
			deleted: s.boolean().default(false),
			archivedAt: s.timestamp().optional()
		},
		{
			organization: s.rel('organizations', 'organizationId'),
			catalogAccount: s.rel('accounts', 'catalogAccountId'),
			initialAvailability: s.rel('accountCategories', 'initialAvailabilityId'),
			availability: s.reverse('accountCategories', 'category'),
			transactions: s.reverse('transactions', 'category'),
			tags: s.reverse('tags', 'category')
		}
	),
	accountCategories: s.table(
		{ organizationId: s.uuid(), accountId: s.uuid(), categoryId: s.uuid() },
		{
			organization: s.rel('organizations', 'organizationId'),
			account: s.rel('accounts', 'accountId'),
			category: s.rel('categories', 'categoryId')
		}
	)
}
