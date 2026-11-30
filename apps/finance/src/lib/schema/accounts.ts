import { ACCOUNT_MEMBERSHIP_ACCESS } from '../domain/account-access.js'
import { schema as s } from 'jazz-tools'
import { ACCOUNT_KIND } from '../domain/account-kind.js'

export const accountsSchema = {
	accounts: s.table(
		{
			organizationId: s.uuid(),
			name: s.string().transform('accountName', s.string()),
			kind: s.enum(ACCOUNT_KIND.CASH, ACCOUNT_KIND.BANK, ACCOUNT_KIND.CARD),
			currency: s.string().transform('accountCurrency', s.string()),
			archivedAt: s.timestamp().optional()
		},
		{
			organization: s.rel('organizations', 'organizationId'),
			transactions: s.reverse('transactions', 'account'),
			memberships: s.reverse('accountMemberships', 'account')
		}
	),
	accountMemberships: s.table(
		{
			organizationId: s.uuid(),
			userId: s.uuid(),
			accountId: s.uuid(),
			access: s.enum(ACCOUNT_MEMBERSHIP_ACCESS.READ, ACCOUNT_MEMBERSHIP_ACCESS.WRITE),
			canDelete: s.boolean()
		},
		{
			organization: s.rel('organizations', 'organizationId'),
			account: s.rel('accounts', 'accountId')
		}
	)
}
