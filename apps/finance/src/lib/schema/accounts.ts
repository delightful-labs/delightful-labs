import { schema as s } from 'jazz-tools'
import {
	accountGrantAccessSchema,
	accountSharingBundleSchema,
	appAccountSchema
} from '../validation/accounts.js'

const accountTypes = appAccountSchema.shape.kind.enum
const grantAccess = accountGrantAccessSchema.enum
const sharingBundles = accountSharingBundleSchema.enum

export const accountsSchema = {
	accounts: s.table(
		{
			organizationId: s.uuid(),
			// Immutable upgrade provenance; availability links own current behavior.
			catalogScope: s.enum('account').optional(),
			name: s.string().transform('accountName', s.string()),
			kind: s.enum(accountTypes.cash, accountTypes.bank, accountTypes.card),
			currency: s.string().transform('accountCurrency', s.string()),
			archivedAt: s.timestamp().optional()
		},
		{
			organization: s.rel('organizations', 'organizationId'),
			transactions: s.reverse('transactions', 'account'),
			memberships: s.reverse('accountMemberships', 'account'),
			categoryLinks: s.reverse('accountCategories', 'account'),
			tagLinks: s.reverse('accountTags', 'account')
		}
	),
	accountMemberships: s.table(
		{
			organizationId: s.uuid(),
			userId: s.uuid(),
			accountId: s.uuid(),
			access: s.enum(grantAccess.read, grantAccess.write),
			canDelete: s.boolean(),
			membershipId: s.uuid().optional(),
			// Absent compatibility values confer no account-settings access.
			sharingBundle: s
				.enum(sharingBundles.collaborator, sharingBundles.collaboratorWithSettings)
				.optional()
		},
		{
			organization: s.rel('organizations', 'organizationId'),
			account: s.rel('accounts', 'accountId'),
			membership: s.rel('organizationMembers', 'membershipId')
		}
	)
}
