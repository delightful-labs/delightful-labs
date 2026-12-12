import { tagFields } from 'delightful-tags/schema'
import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
import { schema as s } from 'jazz-tools'

export const tagsSchema = {
	tags: s.table(
		{
			organizationId: s.uuid(),
			catalogAccountId: s.uuid().optional(),
			name: tagFields(s).name.transform('entityName', s.string()),
			kind: s.enum(EXPENSE, INCOME),
			categoryId: s.uuid().optional(),
			archivedAt: tagFields(s).archivedAt
		},
		{
			organization: s.rel('organizations', 'organizationId'),
			catalogAccount: s.rel('accounts', 'catalogAccountId'),
			category: s.rel('categories', 'categoryId'),
			transactionTags: s.reverse('transactionTags', 'tag')
		}
	)
}
