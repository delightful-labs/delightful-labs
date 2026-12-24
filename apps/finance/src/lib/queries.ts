import type { RowOf } from 'jazz-tools'
import { app } from './jazz.generated.js'
export { app } from './jazz.generated.js'

// Workspace business data excludes restore and bootstrap provenance.
export type Organization = Omit<
	RowOf<typeof app.organizations>,
	'restoreOperationId' | 'initialMembershipId' | 'deletionRequestedBy'
>
export type OrganizationMember = RowOf<typeof app.organizationMembers>
export type AccountMembership = RowOf<typeof app.accountMemberships>
export type Account = RowOf<typeof app.accounts>
export type Category = Omit<
	RowOf<typeof app.categories>,
	'initialAvailabilityId' | 'systemPurpose'
> & {
	systemPurpose?: RowOf<typeof app.categories>['systemPurpose'] | undefined
}
export type AccountCategory = RowOf<typeof app.accountCategories>
export type AccountTag = RowOf<typeof app.accountTags>
export type Tag = Omit<RowOf<typeof app.tags>, 'initialAvailabilityId'>
export type TransactionRow = RowOf<typeof app.transactions>
export type InternalTransfer = RowOf<typeof app.internalTransfers>
export type Check = RowOf<typeof app.checks>
export type SyncAttempt = RowOf<typeof app.simplefinSyncAttempts>
export type SyncAccountResult = RowOf<typeof app.simplefinSyncAccountResults>

// Current domain projections omit bootstrap and migration provenance.
export const accountQuery = app.accounts.select(
	'id',
	'organizationId',
	'name',
	'kind',
	'currency',
	'archivedAt'
)
export const categoryQuery = app.categories.select(
	'id',
	'organizationId',
	'name',
	'kind',
	'isSystem',
	'systemPurpose',
	'deleted',
	'archivedAt'
)
export const tagQuery = app.tags.select(
	'id',
	'organizationId',
	'name',
	'kind',
	'categoryId',
	'archivedAt'
)

export const transactionSummaryQuery = app.transactions.select(
	'id',
	'accountId',
	'categoryId',
	'amountMinor',
	'currency',
	'kind'
)

export const transactionDetailQuery = app.transactions
	.select('*', '$createdBy', '$createdAt', '$updatedBy', '$updatedAt')
	.include({
		account: true,
		category: true,
		tags: { tag: true },
		check: true,
		attachments: { file: true }
	})
export type TransactionDetail = RowOf<typeof transactionDetailQuery>
