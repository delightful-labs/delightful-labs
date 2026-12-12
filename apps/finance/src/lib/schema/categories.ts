import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
import { schema as s } from 'jazz-tools'

export const categoriesSchema = {
	categories: s.table(
		{
			organizationId: s.uuid(),
			catalogAccountId: s.uuid().optional(),
			name: s.string().transform('entityName', s.string()),
			kind: s.enum(EXPENSE, INCOME),
			isSystem: s.boolean(),
			deleted: s.boolean().default(false),
			archivedAt: s.timestamp().optional()
		},
		{
			organization: s.rel('organizations', 'organizationId'),
			catalogAccount: s.rel('accounts', 'catalogAccountId'),
			transactions: s.reverse('transactions', 'category'),
			tags: s.reverse('tags', 'category')
		}
	)
}
