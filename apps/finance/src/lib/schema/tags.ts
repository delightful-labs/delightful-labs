import { tagFields } from 'delightful-tags/schema'
import { INCOME, EXPENSE } from '#lib/domain/transaction-kind.js'
import { schema as s } from 'jazz-tools'

export const tagsSchema = {
	tags: s.table(
		{
			organizationId: s.uuid(),
			// Immutable upgrade provenance; never assigned by new writes.
			catalogAccountId: s.uuid().optional(),
			initialAvailabilityId: s.uuid().optional(),
			name: tagFields(s).name.transform('entityName', s.string()),
			kind: s.enum(EXPENSE, INCOME),
			categoryId: s.uuid().optional(),
			archivedAt: tagFields(s).archivedAt
		},
		{
			organization: s.rel('organizations', 'organizationId'),
			catalogAccount: s.rel('accounts', 'catalogAccountId'),
			initialAvailability: s.rel('accountTags', 'initialAvailabilityId'),
			availability: s.reverse('accountTags', 'tag'),
			category: s.rel('categories', 'categoryId'),
			transactionTags: s.reverse('transactionTags', 'tag')
		}
	),
	accountTags: s.table(
		{ organizationId: s.uuid(), accountId: s.uuid(), tagId: s.uuid() },
		{
			organization: s.rel('organizations', 'organizationId'),
			account: s.rel('accounts', 'accountId'),
			tag: s.rel('tags', 'tagId')
		}
	)
}
