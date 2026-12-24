import { authPermissions } from 'delightful-local-first/backend/jazz/auth-schema'
import type { schema as s } from 'jazz-tools'
import { schema } from './schema.js'

const {
	definePermissions,
	exists,
	allowedTo,
	session,
	anyOf,
	allOf,
	eq,
	ne,
	gte,
	lte,
	typed,
	from,
	outer
} = schema

const validAmountMinor = (value: s.ValueHandle<unknown, 'bigint'>) =>
	allOf(gte(value, 0n), lte(value, BigInt(Number.MAX_SAFE_INTEGER)))
const validOptionalAmountMinor = (value: s.ValueHandle<unknown, 'bigint'>) =>
	anyOf(eq(value, null), validAmountMinor(value))

const mine = { userId: session.user }

const activeWorkspace = (organizationId: s.Uuid) =>
	exists.organizations({ id: organizationId, deletionRequestedBy: null })
const deletingOwner = { ownerId: session.user, deletionRequestedBy: session.user }
const isDeletingWorkspaceOwner = (organizationId: s.Uuid) =>
	exists.organizations({ id: organizationId, ...deletingOwner })
const isWorkspaceOwner = (organizationId: s.Uuid) =>
	allOf(
		exists.organizations({ id: organizationId, ownerId: session.user }),
		exists.organizationMembers({ organizationId, userId: session.user, role: 'owner' })
	)
const isDeletingFile = (fileId: s.Uuid) =>
	anyOf(
		exists.files({ id: fileId }).hop('organization', deletingOwner),
		exists.files({ id: fileId }).hop('transaction').hop('organization', deletingOwner),
		exists.files({ id: fileId }).hop('account').hop('organization', deletingOwner)
	)

const isOrganizationMemberWithRole = (
	organizationId: s.Uuid,
	role: 'owner' | 'admin' | 'member' | 'viewer'
) =>
	allOf(
		activeWorkspace(organizationId),
		exists.organizationMembers({ organizationId, userId: session.user, role })
	)

const isAdmin = (organizationId: s.Uuid) =>
	anyOf(
		isOrganizationMemberWithRole(organizationId, 'owner'),
		isOrganizationMemberWithRole(organizationId, 'admin')
	)

const canReadMembership = (organizationId: s.Uuid) =>
	anyOf(mine, isAdmin(organizationId), isDeletingWorkspaceOwner(organizationId))

const hasMembershipScope = (
	organizationId: s.Uuid,
	role: 'owner' | 'admin' | 'member' | 'viewer',
	accountAccessMode: 'all' | 'selected'
) =>
	allOf(
		activeWorkspace(organizationId),
		exists.organizationMembers({ organizationId, userId: session.user, role, accountAccessMode })
	)

const isOrganizationMember = (organizationId: s.Uuid) =>
	allOf(
		activeWorkspace(organizationId),
		exists.organizationMembers({ organizationId, userId: session.user })
	)

const ownsIncompleteRestore = (workspaceId: s.Uuid) =>
	exists.restoreOperations({ workspaceId, ownerId: session.user, status: 'incomplete' })

// Grants issued by sharing are bound to the accepted membership, not just a user.
// Null references preserve pre-sharing grants without changing their stored scope.
const boundAccountGrants = (organizationId: s.Uuid, accountId: s.Uuid) =>
	from
		.accountMemberships()
		.join(from.organizationMembers('grantMember'), {
			on: [
				['accountMemberships.membershipId', 'grantMember.id'],
				['accountMemberships.organizationId', 'grantMember.organizationId'],
				['accountMemberships.userId', 'grantMember.userId']
			]
		})
		.where({
			'accountMemberships.organizationId': organizationId,
			'accountMemberships.accountId': accountId,
			'accountMemberships.userId': session.user
		})

const hasAccountReadGrant = (organizationId: s.Uuid, accountId: s.Uuid) =>
	anyOf(
		exists.accountMemberships({
			organizationId,
			accountId,
			userId: session.user,
			membershipId: null
		}),
		exists(boundAccountGrants(organizationId, accountId))
	)

const canReadAccountOrRestore = (organizationId: s.Uuid, accountId: s.Uuid) =>
	anyOf(
		anyOf(
			isAdmin(organizationId),
			anyOf(
				hasMembershipScope(organizationId, 'member', 'all'),
				hasMembershipScope(organizationId, 'viewer', 'all')
			),
			allOf(isOrganizationMember(organizationId), hasAccountReadGrant(organizationId, accountId))
		),
		ownsIncompleteRestore(organizationId),
		isDeletingWorkspaceOwner(organizationId)
	)

const canWriteAllAccounts = (organizationId: s.Uuid) =>
	anyOf(
		isOrganizationMemberWithRole(organizationId, 'owner'),
		isOrganizationMemberWithRole(organizationId, 'admin'),
		hasMembershipScope(organizationId, 'member', 'all')
	)

const hasSelectedAccountScope = (organizationId: s.Uuid) =>
	exists.organizationMembers({
		organizationId,
		userId: session.user,
		accountAccessMode: 'selected'
	})

const hasAccountWriteGrant = (organizationId: s.Uuid, accountId: s.Uuid) =>
	anyOf(
		exists.accountMemberships({
			organizationId,
			accountId,
			userId: session.user,
			access: 'write',
			membershipId: null
		}),
		exists(
			boundAccountGrants(organizationId, accountId).where({
				'accountMemberships.access': typed.text('write'),
				'grantMember.role': typed.text('member')
			})
		)
	)

const hasAccountDeleteGrant = (organizationId: s.Uuid, accountId: s.Uuid) =>
	anyOf(
		exists.accountMemberships({
			organizationId,
			accountId,
			userId: session.user,
			canDelete: true,
			membershipId: null
		}),
		exists(
			boundAccountGrants(organizationId, accountId).where({
				'accountMemberships.canDelete': true,
				'grantMember.role': typed.text('member')
			})
		)
	)

const hasAccountSettingsGrant = (organizationId: s.Uuid, accountId: s.Uuid) =>
	anyOf(
		exists.accountMemberships({
			organizationId,
			accountId,
			userId: session.user,
			access: 'write',
			sharingBundle: 'collaboratorWithSettings',
			membershipId: null
		}),
		exists(
			boundAccountGrants(organizationId, accountId).where({
				'accountMemberships.access': typed.text('write'),
				'accountMemberships.sharingBundle': typed.text('collaboratorWithSettings'),
				'grantMember.role': typed.text('member')
			})
		)
	)

const canWriteAccount = (organizationId: s.Uuid, accountId: s.Uuid) =>
	anyOf(
		canWriteAllAccounts(organizationId),
		allOf(
			isOrganizationMemberWithRole(organizationId, 'member'),
			hasSelectedAccountScope(organizationId),
			hasAccountWriteGrant(organizationId, accountId)
		)
	)

const canEditAccountSettings = (organizationId: s.Uuid, accountId: s.Uuid) =>
	anyOf(
		isAdmin(organizationId),
		allOf(
			isOrganizationMemberWithRole(organizationId, 'member'),
			hasAccountSettingsGrant(organizationId, accountId)
		)
	)

const canReadWholeWorkspaceOrRestore = (organizationId: s.Uuid) =>
	anyOf(
		isDeletingWorkspaceOwner(organizationId),
		isAdmin(organizationId),
		hasMembershipScope(organizationId, 'member', 'all'),
		hasMembershipScope(organizationId, 'viewer', 'all'),
		ownsIncompleteRestore(organizationId)
	)

const canWriteAllAccountsOrRestore = (organizationId: s.Uuid) =>
	anyOf(canWriteAllAccounts(organizationId), ownsIncompleteRestore(organizationId))

const activeAccountMatches = (accountId: s.Uuid, organizationId: s.Uuid) =>
	exists.accounts({ id: accountId, organizationId, archivedAt: null })

const accountMatches = (accountId: s.Uuid, organizationId: s.Uuid) =>
	exists.accounts({ id: accountId, organizationId })

/** Native account access over an availability/history relation. One source per
 * join keeps the policy compiler's correlation explicit. */
function accountEntryAccess(
	source: ReturnType<typeof from.accountCategories>,
	accountColumn: string,
	organizationColumn: string,
	write: boolean
) {
	const roles = write ? [typed.text('member')] : [typed.text('member'), typed.text('viewer')]
	const allAccounts = source
		.join(from.organizationMembers('entryMember'), {
			on: [[organizationColumn, 'entryMember.organizationId']]
		})
		.where({
			'entryMember.userId': session.user,
			'entryMember.role': roles,
			'entryMember.accountAccessMode': typed.text('all')
		})
	const grants = source
		.join(from.accountMemberships('entryGrant'), {
			on: [
				[accountColumn, 'entryGrant.accountId'],
				[organizationColumn, 'entryGrant.organizationId']
			]
		})
		.where({ 'entryGrant.userId': session.user })
	const selectedGrants = write ? grants.where({ 'entryGrant.access': typed.text('write') }) : grants
	const selectedMember = {
		'entryMember.userId': session.user,
		'entryMember.role': roles,
		'entryMember.accountAccessMode': typed.text('selected')
	}
	const bound = selectedGrants
		.join(from.organizationMembers('entryMember'), {
			on: [
				['entryGrant.membershipId', 'entryMember.id'],
				['entryGrant.organizationId', 'entryMember.organizationId'],
				['entryGrant.userId', 'entryMember.userId']
			]
		})
		.where(selectedMember)
	const legacy = selectedGrants
		.where({ 'entryGrant.membershipId': null })
		.join(from.organizationMembers('entryMember'), {
			on: [
				['entryGrant.organizationId', 'entryMember.organizationId'],
				['entryGrant.userId', 'entryMember.userId']
			]
		})
		.where(selectedMember)
	return anyOf(exists(allAccounts), exists(bound), exists(legacy))
}

function definitionAvailability(
	table: 'accountCategories' | 'accountTags',
	column: 'categoryId' | 'tagId',
	organizationId: s.Uuid,
	definitionId: s.Uuid,
	write = false
) {
	return accountEntryAccess(
		from[table]().where({
			[`${table}.organizationId`]: organizationId,
			[`${table}.${column}`]: definitionId
		}),
		`${table}.accountId`,
		`${table}.organizationId`,
		write
	)
}

const categoryHistoryAccess = (organizationId: s.Uuid, categoryId: s.Uuid) =>
	accountEntryAccess(
		from.transactions().where({
			'transactions.organizationId': organizationId,
			'transactions.categoryId': categoryId
		}),
		'transactions.accountId',
		'transactions.organizationId',
		false
	)

const tagHistoryAccess = (organizationId: s.Uuid, tagId: s.Uuid) =>
	accountEntryAccess(
		from
			.transactionTags()
			.join(from.transactions(), {
				on: [
					['transactionTags.transactionId', 'transactions.id'],
					['transactionTags.organizationId', 'transactions.organizationId']
				]
			})
			.where({
				'transactionTags.organizationId': organizationId,
				'transactionTags.tagId': tagId,
				'transactionTags.assigned': true
			}),
		'transactions.accountId',
		'transactions.organizationId',
		false
	)

const definitionAdmin = (organizationId: s.Uuid) =>
	anyOf(isAdmin(organizationId), ownsIncompleteRestore(organizationId))

const canCreateDefinition = (organizationId: s.Uuid) =>
	anyOf(
		definitionAdmin(organizationId),
		accountEntryAccess(
			from.accounts().where({ 'accounts.organizationId': organizationId }),
			'accounts.id',
			'accounts.organizationId',
			true
		)
	)

const canManageCategory = (organizationId: s.Uuid, categoryId: s.Uuid) =>
	anyOf(
		definitionAdmin(organizationId),
		definitionAvailability('accountCategories', 'categoryId', organizationId, categoryId, true)
	)
const canManageTag = (organizationId: s.Uuid, tagId: s.Uuid) =>
	anyOf(
		definitionAdmin(organizationId),
		definitionAvailability('accountTags', 'tagId', organizationId, tagId, true)
	)

const ownedRestoreSource = (sourceFileId: s.Uuid, workspaceId: s.Uuid) =>
	allOf(
		{ transactionId: null, accountId: null },
		exists.restoreOperations({
			sourceFileId,
			workspaceId,
			ownerId: session.user,
			status: 'incomplete'
		})
	)

const canUpdateTransactionFile = (file: s.Row<typeof schema, 'files'>) =>
	allOf(
		{ transactionId: ne(null) },
		allowedTo.update(file.transaction),
		exists.transactions({ id: file.transactionId })
	)

const transactionMatches = (transactionId: s.Uuid, organizationId: s.Uuid) =>
	exists.transactions({ id: transactionId, organizationId })

const transferEndpointsFinancialsMatch = (
	expenseTransactionId: s.Uuid,
	organizationId: s.Uuid,
	accountId: s.Uuid,
	amountMinor: s.Value<'bigint'>,
	currency: s.Value<'string'>,
	internalTransferId: s.Uuid,
	amountMinor2: s.Value<'bigint'>,
	currency2: s.Value<'string'>,
	incomeTransactionId: s.Uuid,
	accountId2: s.Uuid,
	amountMinor3: s.Value<'bigint'>,
	currency3: s.Value<'string'>
) =>
	allOf(
		anyOf(
			exists.transactions({
				id: expenseTransactionId,
				organizationId,
				accountId,
				kind: 'expense',
				amountMinor,
				currency,
				internalTransferId
			}),
			exists.transactions({
				id: expenseTransactionId,
				organizationId,
				accountId,
				kind: 'expense',
				amountMinor: amountMinor2,
				currency: currency2,
				internalTransferId
			})
		),
		anyOf(
			exists.transactions({
				id: incomeTransactionId,
				organizationId,
				accountId: accountId2,
				kind: 'income',
				amountMinor: amountMinor3,
				currency: currency3,
				internalTransferId
			}),
			exists.transactions({
				id: incomeTransactionId,
				organizationId,
				accountId: accountId2,
				kind: 'income',
				amountMinor: amountMinor2,
				currency: currency2,
				internalTransferId
			})
		)
	)

const detachedTransactionMatches = (expenseTransactionId: s.Uuid, organizationId: s.Uuid) =>
	exists.transactions({ id: expenseTransactionId, organizationId, internalTransferId: null })

const linkedEndpointFinancialsMatch = (
	expenseTransactionId: s.Uuid,
	organizationId: s.Uuid,
	accountId: s.Uuid,
	kind: 'expense' | 'income',
	amountMinor: s.Value<'bigint'>,
	currency: s.Value<'string'>,
	kind2: 'expense' | 'income',
	amountMinor2: s.Value<'bigint'>,
	currency2: s.Value<'string'>
) =>
	anyOf(
		exists.transactions({
			id: expenseTransactionId,
			organizationId,
			accountId,
			kind,
			amountMinor,
			currency,
			internalTransferId: ne(null)
		}),
		exists.transactions({
			id: expenseTransactionId,
			organizationId,
			accountId,
			kind: kind2,
			amountMinor: amountMinor2,
			currency: currency2,
			internalTransferId: ne(null)
		})
	)

const detachedEndpointFinancialsMatch = (
	expenseTransactionId: s.Uuid,
	organizationId: s.Uuid,
	accountId: s.Uuid,
	kind: 'expense' | 'income',
	amountMinor: s.Value<'bigint'>,
	currency: s.Value<'string'>,
	kind2: 'expense' | 'income',
	amountMinor2: s.Value<'bigint'>,
	currency2: s.Value<'string'>
) =>
	anyOf(
		exists.transactions({
			id: expenseTransactionId,
			organizationId,
			accountId,
			kind,
			amountMinor,
			currency,
			internalTransferId: null
		}),
		exists.transactions({
			id: expenseTransactionId,
			organizationId,
			accountId,
			kind: kind2,
			amountMinor: amountMinor2,
			currency: currency2,
			internalTransferId: null
		})
	)

const canWriteBothAccounts = (organizationId: s.Uuid, accountId: s.Uuid, accountId2: s.Uuid) =>
	anyOf(
		canWriteAllAccounts(organizationId),
		allOf(
			hasMembershipScope(organizationId, 'member', 'selected'),
			hasAccountWriteGrant(organizationId, accountId),
			hasAccountWriteGrant(organizationId, accountId2)
		)
	)

const transactionMatchesWithKind = (
	expenseTransactionId: s.Uuid,
	organizationId: s.Uuid,
	accountId: s.Uuid,
	kind: 'expense' | 'income',
	internalTransferId: s.Uuid,
	amountMinor: s.Value<'bigint'>,
	currency: s.Value<'string'>
) =>
	exists.transactions({
		id: expenseTransactionId,
		organizationId,
		accountId,
		kind,
		internalTransferId,
		amountMinor,
		currency
	})

const ownerIsMe = { ownerId: session.user }

const workspacePublished = (organizationId: s.Uuid) =>
	anyOf(
		exists.organizations({ id: organizationId, restoreOperationId: null }),
		exists.restoreOperations({ workspaceId: organizationId, status: 'active' })
	)

const canImportProviderTransaction = (
	organizationId: s.Uuid,
	accountId: s.Uuid,
	connectionId: s.Uuid
) =>
	allOf(
		isAdmin(organizationId),
		activeAccountMatches(accountId, organizationId),
		exists.simplefinConnections({ id: connectionId, organizationId, status: 'active' })
	)

const ownsAdminConnection = (organizationId: s.Uuid) => allOf(isAdmin(organizationId), ownerIsMe)

const canAppendSyncAccountResult = (
	simplefinSyncAccountResult: s.Row<typeof schema, 'simplefinSyncAccountResults'>
) =>
	allOf(
		isAdmin(simplefinSyncAccountResult.organizationId),
		allowedTo.update(simplefinSyncAccountResult.attempt),
		exists.simplefinSyncAttempts({
			id: simplefinSyncAccountResult.attemptId,
			organizationId: simplefinSyncAccountResult.organizationId,
			initiatedBy: session.user,
			outcome: 'unfinished'
		}),
		accountMatches(simplefinSyncAccountResult.accountId, simplefinSyncAccountResult.organizationId)
	)

const canStartSyncAttempt = (organizationId: s.Uuid, connectionId: s.Uuid, ownerId: s.Uuid) =>
	allOf(
		isAdmin(organizationId),
		{ initiatedBy: session.user },
		exists.simplefinConnections({ id: connectionId, organizationId, ownerId })
	)

const categoryMatches = (
	categoryId: s.Uuid,
	organizationId: s.Uuid,
	kind: s.Operand<'expense' | 'income', 'enum'>
) => exists.categories({ id: categoryId, organizationId, kind })

const accountCategoryMatches = (
	categoryId: s.Uuid,
	organizationId: s.Uuid,
	accountId: s.Uuid,
	kind: s.Operand<'expense' | 'income', 'enum'>
) =>
	allOf(
		exists.categories({ id: categoryId, organizationId, kind }),
		exists.accountCategories({ categoryId, organizationId, accountId })
	)
const optionalCategoryMatches = (
	categoryId: s.ValueHandle<string, 'uuid'>,
	organizationId: s.Uuid,
	kind: s.Operand<'expense' | 'income', 'enum'>
) => anyOf(eq(categoryId, null), exists.categories({ id: categoryId, organizationId, kind }))

const fileMatches = (fileId: s.Uuid, transactionId: s.Uuid) =>
	exists.files({ id: fileId, transactionId })

const tagMatches = (tagId: s.Uuid, organizationId: s.Uuid) =>
	exists.tags({ id: tagId, organizationId })

const transactionTagTargetsMatch = (
	transactionId: s.Uuid,
	organizationId: s.Uuid,
	kind: 'expense' | 'income',
	tagId: s.Uuid,
	tagKind: 'expense' | 'income',
	accountId: s.Uuid
) =>
	allOf(
		exists.transactions({ id: transactionId, organizationId, kind, accountId }),
		exists.tags({ id: tagId, organizationId, kind: tagKind, archivedAt: null }),
		exists.accountTags({ organizationId, accountId, tagId })
	)

const validCheckReference = (checkId: s.Uuid, organizationId: s.Uuid, accountId: s.Uuid) =>
	anyOf(
		allOf(
			{ checkId: null },
			anyOf(
				{ paymentMethod: null },
				{ paymentMethod: 'cash' },
				{ paymentMethod: 'transfer' },
				{ paymentMethod: 'electronic' }
			)
		),
		allOf(
			{ paymentMethod: 'check', checkId: ne(null) },
			exists.checks({ id: checkId, organizationId, accountId })
		)
	)

const transactionWriteReferencesValid = (
	organizationId: s.Uuid,
	accountId: s.Uuid,
	categoryId: s.Uuid,
	kind: s.Operand<'expense' | 'income', 'enum'>,
	currency: s.Value<'string'>,
	checkId: s.Uuid
) =>
	allOf(
		canWriteAccount(organizationId, accountId),
		allOf(
			allOf(
				accountCategoryMatches(categoryId, organizationId, accountId, kind),
				exists.categories({ id: categoryId, archivedAt: null })
			),
			exists.accounts({ id: accountId, organizationId, currency, archivedAt: null })
		),
		{ checkDetailsId: null },
		validCheckReference(checkId, organizationId, accountId)
	)

const transferReferencesTransaction = (
	internalTransferId: s.Uuid,
	organizationId: s.Uuid,
	expenseTransactionId: s.Uuid,
	expenseAccountId: s.Uuid
) =>
	anyOf(
		exists.internalTransfers({
			id: internalTransferId,
			organizationId,
			expenseTransactionId,
			expenseAccountId
		}),
		exists.internalTransfers({
			id: internalTransferId,
			organizationId,
			incomeTransactionId: expenseTransactionId,
			incomeAccountId: expenseAccountId
		})
	)

export const permissions = definePermissions({
	...authPermissions,
	accountShareActions: { read: false, insert: false, update: false, delete: false },
	accountShareOffers: { read: false, insert: false, update: false, delete: false },
	accountShareRedemptions: { read: false, insert: false, update: false, delete: false },
	accountMemberships: {
		read: (accountMembership) => canReadMembership(accountMembership.organizationId),
		// Restored grant metadata is inert until publication and requires the restore owner.
		// Live access changes are owned by authenticated, authority-confirmed administration.
		insert: (accountMembership) => ownsIncompleteRestore(accountMembership.organizationId),
		update: false,
		delete: (accountMembership) => isDeletingWorkspaceOwner(accountMembership.organizationId)
	},
	accounts: {
		read: (account) => canReadAccountOrRestore(account.organizationId, account.id),
		insert: (account) =>
			anyOf(
				allOf(isAdmin(account.organizationId), { archivedAt: null }),
				ownsIncompleteRestore(account.organizationId)
			),
		updateIf: (account) => canEditAccountSettings(account.organizationId, account.id),
		updateTo: (account, old) =>
			allOf(canEditAccountSettings(account.organizationId, account.id), {
				organizationId: old.organizationId
			}),
		delete: (account) => isDeletingWorkspaceOwner(account.organizationId)
	},
	batchTemplates: {
		read: (batchTemplate) => canReadWholeWorkspaceOrRestore(batchTemplate.organizationId),
		insert: (batchTemplate) => canWriteAllAccountsOrRestore(batchTemplate.organizationId),
		update: (batchTemplate) => canWriteAllAccounts(batchTemplate.organizationId),
		delete: (batchTemplate) =>
			anyOf(
				isDeletingWorkspaceOwner(batchTemplate.organizationId),
				isAdmin(batchTemplate.organizationId)
			)
	},
	categories: {
		read: (category) =>
			anyOf(
				allOf(isOrganizationMember(category.organizationId), {
					isSystem: true,
					systemPurpose: 'transfer',
					deleted: false
				}),
				isDeletingWorkspaceOwner(category.organizationId),
				definitionAdmin(category.organizationId),
				definitionAvailability(
					'accountCategories',
					'categoryId',
					category.organizationId,
					category.id
				),
				categoryHistoryAccess(category.organizationId, category.id),
				allowedTo.read(category.tags)
			),
		insert: (category) =>
			allOf(
				anyOf(
					allOf(isAdmin(category.organizationId), { deleted: false }),
					allOf(canCreateDefinition(category.organizationId), {
						isSystem: true,
						systemPurpose: 'transfer',
						deleted: false
					}),
					allOf(
						canCreateDefinition(category.organizationId),
						{ isSystem: false, systemPurpose: null, deleted: false },
						ne(category.initialAvailabilityId, null)
					),
					ownsIncompleteRestore(category.organizationId)
				)
			),
		updateIf: (category) =>
			allOf(canManageCategory(category.organizationId, category.id), {
				isSystem: false,
				deleted: false
			}),
		updateTo: (category, old) =>
			allOf(canManageCategory(category.organizationId, category.id), {
				organizationId: old.organizationId,
				initialAvailabilityId: old.initialAvailabilityId,
				kind: old.kind,
				isSystem: old.isSystem,
				systemPurpose: old.systemPurpose,
				deleted: old.deleted
			}),
		delete: (category) => isDeletingWorkspaceOwner(category.organizationId)
	},
	accountCategories: {
		read: (link) =>
			allOf(
				canReadAccountOrRestore(link.organizationId, link.accountId),
				accountMatches(link.accountId, link.organizationId),
				exists.categories({ id: link.categoryId, organizationId: link.organizationId })
			),
		insert: (link) =>
			anyOf(
				ownsIncompleteRestore(link.organizationId),
				allOf(
					canWriteAccount(link.organizationId, link.accountId),
					activeAccountMatches(link.accountId, link.organizationId),
					exists.categories({ id: link.categoryId, organizationId: link.organizationId }),
					anyOf(
						isAdmin(link.organizationId),
						link.category.where({ initialAvailabilityId: link.id }),
						link.category.where({ isSystem: true, systemPurpose: 'transfer', deleted: false })
					)
				)
			),
		update: false,
		delete: (link) => isDeletingWorkspaceOwner(link.organizationId)
	},
	accountTags: {
		read: (link) =>
			allOf(
				canReadAccountOrRestore(link.organizationId, link.accountId),
				accountMatches(link.accountId, link.organizationId),
				exists.tags({ id: link.tagId, organizationId: link.organizationId })
			),
		insert: (link) =>
			anyOf(
				ownsIncompleteRestore(link.organizationId),
				allOf(
					canWriteAccount(link.organizationId, link.accountId),
					activeAccountMatches(link.accountId, link.organizationId),
					exists.tags({ id: link.tagId, organizationId: link.organizationId }),
					anyOf(isAdmin(link.organizationId), link.tag.where({ initialAvailabilityId: link.id }))
				)
			),
		update: false,
		delete: (link) => isDeletingWorkspaceOwner(link.organizationId)
	},
	checkDetails: {
		read: (checkDetails) => isDeletingWorkspaceOwner(checkDetails.organizationId),
		insert: false,
		update: false,
		delete: (checkDetails) => anyOf(isDeletingWorkspaceOwner(checkDetails.organizationId), false)
	},
	checks: {
		read: (check) => canReadAccountOrRestore(check.organizationId, check.accountId),
		insert: (check) =>
			anyOf(
				allOf(
					canWriteAccount(check.organizationId, check.accountId),
					activeAccountMatches(check.accountId, check.organizationId)
				),
				allOf(
					ownsIncompleteRestore(check.organizationId),
					accountMatches(check.accountId, check.organizationId)
				)
			),
		updateIf: (check) => canWriteAccount(check.organizationId, check.accountId),
		updateTo: (check, old) =>
			allOf(
				canWriteAccount(check.organizationId, check.accountId),
				activeAccountMatches(check.accountId, check.organizationId),
				{ organizationId: old.organizationId }
			),
		delete: (check) => anyOf(isDeletingWorkspaceOwner(check.organizationId), false)
	},
	files: {
		read: (file) =>
			anyOf(
				isDeletingFile(file.id),
				allOf(
					allowedTo.read(file.transaction),
					exists.transactionAttachments({ fileId: file.id, transactionId: file.transactionId })
				),
				ownedRestoreSource(file.id, file.organizationId),
				allOf(
					{ transactionId: null, accountId: null },
					exists(
						from
							.restoreOperations()
							.join(from.organizationMembers('__join_0'), {
								on: [['restoreOperations.workspaceId', '__join_0.organizationId']]
							})
							.where({
								'restoreOperations.sourceFileId': outer('id'),
								'restoreOperations.workspaceId': outer('organizationId'),
								'restoreOperations.status': typed.text('active'),
								'__join_0.userId': session.user,
								'__join_0.role': [typed.text('owner'), typed.text('admin')]
							})
					)
				)
			),
		insert: (file) =>
			anyOf(
				canUpdateTransactionFile(file),
				ownedRestoreSource(file.id, file.organizationId),
				allOf(
					exists(
						from
							.transactions()
							.join(from.restoreOperations('__join_0'), {
								on: [['transactions.organizationId', '__join_0.workspaceId']]
							})
							.where({
								'transactions.id': outer('transactionId'),
								'__join_0.ownerId': session.user,
								'__join_0.status': typed.text('incomplete')
							})
					),
					anyOf(
						{ organizationId: null },
						transactionMatches(file.transactionId, file.organizationId)
					),
					anyOf({ accountId: null }, file.transaction.where({ accountId: file.accountId }))
				)
			),
		update: false,
		delete: (file) => anyOf(isDeletingFile(file.id), canUpdateTransactionFile(file))
	},
	internalTransfers: {
		read: (internalTransfer) =>
			allOf(
				allowedTo.read(internalTransfer.expenseTransaction),
				allowedTo.read(internalTransfer.incomeTransaction),
				anyOf(
					transferEndpointsFinancialsMatch(
						internalTransfer.expenseTransactionId,
						internalTransfer.organizationId,
						internalTransfer.expenseAccountId,
						internalTransfer.expenseAmountMinor,
						internalTransfer.expenseCurrency,
						internalTransfer.id,
						internalTransfer.amountMinor,
						internalTransfer.currency,
						internalTransfer.incomeTransactionId,
						internalTransfer.incomeAccountId,
						internalTransfer.incomeAmountMinor,
						internalTransfer.incomeCurrency
					),
					allOf(
						detachedTransactionMatches(
							internalTransfer.expenseTransactionId,
							internalTransfer.organizationId
						),
						detachedTransactionMatches(
							internalTransfer.incomeTransactionId,
							internalTransfer.organizationId
						)
					),
					allOf(
						linkedEndpointFinancialsMatch(
							internalTransfer.expenseTransactionId,
							internalTransfer.organizationId,
							internalTransfer.expenseAccountId,
							'expense',
							internalTransfer.expenseAmountMinor,
							internalTransfer.expenseCurrency,
							'expense',
							internalTransfer.amountMinor,
							internalTransfer.currency
						),
						linkedEndpointFinancialsMatch(
							internalTransfer.incomeTransactionId,
							internalTransfer.organizationId,
							internalTransfer.incomeAccountId,
							'income',
							internalTransfer.incomeAmountMinor,
							internalTransfer.incomeCurrency,
							'income',
							internalTransfer.amountMinor,
							internalTransfer.currency
						)
					)
				)
			),
		insert: (internalTransfer) =>
			allOf(
				validOptionalAmountMinor(internalTransfer.expenseAmountMinor),
				validOptionalAmountMinor(internalTransfer.incomeAmountMinor),
				validOptionalAmountMinor(internalTransfer.amountMinor),
				anyOf(
					allOf(
						anyOf(
							transferEndpointsFinancialsMatch(
								internalTransfer.expenseTransactionId,
								internalTransfer.organizationId,
								internalTransfer.expenseAccountId,
								internalTransfer.expenseAmountMinor,
								internalTransfer.expenseCurrency,
								internalTransfer.id,
								internalTransfer.amountMinor,
								internalTransfer.currency,
								internalTransfer.incomeTransactionId,
								internalTransfer.incomeAccountId,
								internalTransfer.incomeAmountMinor,
								internalTransfer.incomeCurrency
							),
							allOf(
								detachedEndpointFinancialsMatch(
									internalTransfer.expenseTransactionId,
									internalTransfer.organizationId,
									internalTransfer.expenseAccountId,
									'expense',
									internalTransfer.expenseAmountMinor,
									internalTransfer.expenseCurrency,
									'expense',
									internalTransfer.amountMinor,
									internalTransfer.currency
								),
								detachedEndpointFinancialsMatch(
									internalTransfer.incomeTransactionId,
									internalTransfer.organizationId,
									internalTransfer.incomeAccountId,
									'income',
									internalTransfer.incomeAmountMinor,
									internalTransfer.incomeCurrency,
									'income',
									internalTransfer.amountMinor,
									internalTransfer.currency
								)
							)
						),
						canWriteBothAccounts(
							internalTransfer.organizationId,
							internalTransfer.expenseAccountId,
							internalTransfer.incomeAccountId
						)
					),
					allOf(
						ownsIncompleteRestore(internalTransfer.organizationId),
						anyOf(
							allOf(
								{ expenseAmountMinor: ne(null) },
								{ expenseCurrency: ne(null) },
								transactionMatchesWithKind(
									internalTransfer.expenseTransactionId,
									internalTransfer.organizationId,
									internalTransfer.expenseAccountId,
									'expense',
									internalTransfer.id,
									internalTransfer.expenseAmountMinor,
									internalTransfer.expenseCurrency
								)
							),
							allOf(
								{ expenseAmountMinor: ne(null) },
								{ expenseCurrency: null },
								transactionMatchesWithKind(
									internalTransfer.expenseTransactionId,
									internalTransfer.organizationId,
									internalTransfer.expenseAccountId,
									'expense',
									internalTransfer.id,
									internalTransfer.expenseAmountMinor,
									internalTransfer.currency
								)
							),
							allOf(
								{ expenseAmountMinor: null },
								{ expenseCurrency: ne(null) },
								transactionMatchesWithKind(
									internalTransfer.expenseTransactionId,
									internalTransfer.organizationId,
									internalTransfer.expenseAccountId,
									'expense',
									internalTransfer.id,
									internalTransfer.amountMinor,
									internalTransfer.expenseCurrency
								)
							),
							allOf(
								{ expenseAmountMinor: null },
								{ expenseCurrency: null },
								transactionMatchesWithKind(
									internalTransfer.expenseTransactionId,
									internalTransfer.organizationId,
									internalTransfer.expenseAccountId,
									'expense',
									internalTransfer.id,
									internalTransfer.amountMinor,
									internalTransfer.currency
								)
							)
						),
						anyOf(
							allOf(
								{ incomeAmountMinor: ne(null) },
								{ incomeCurrency: ne(null) },
								transactionMatchesWithKind(
									internalTransfer.incomeTransactionId,
									internalTransfer.organizationId,
									internalTransfer.incomeAccountId,
									'income',
									internalTransfer.id,
									internalTransfer.incomeAmountMinor,
									internalTransfer.incomeCurrency
								)
							),
							allOf(
								{ incomeAmountMinor: ne(null) },
								{ incomeCurrency: null },
								transactionMatchesWithKind(
									internalTransfer.incomeTransactionId,
									internalTransfer.organizationId,
									internalTransfer.incomeAccountId,
									'income',
									internalTransfer.id,
									internalTransfer.incomeAmountMinor,
									internalTransfer.currency
								)
							),
							allOf(
								{ incomeAmountMinor: null },
								{ incomeCurrency: ne(null) },
								transactionMatchesWithKind(
									internalTransfer.incomeTransactionId,
									internalTransfer.organizationId,
									internalTransfer.incomeAccountId,
									'income',
									internalTransfer.id,
									internalTransfer.amountMinor,
									internalTransfer.incomeCurrency
								)
							),
							allOf(
								{ incomeAmountMinor: null },
								{ incomeCurrency: null },
								transactionMatchesWithKind(
									internalTransfer.incomeTransactionId,
									internalTransfer.organizationId,
									internalTransfer.incomeAccountId,
									'income',
									internalTransfer.id,
									internalTransfer.amountMinor,
									internalTransfer.currency
								)
							)
						)
					)
				)
			),
		update: false,
		delete: (internalTransfer) =>
			anyOf(
				isDeletingWorkspaceOwner(internalTransfer.organizationId),
				canWriteBothAccounts(
					internalTransfer.organizationId,
					internalTransfer.expenseAccountId,
					internalTransfer.incomeAccountId
				)
			)
	},
	organizationMembers: {
		read: (organizationMember) => canReadMembership(organizationMember.organizationId),
		insert: (organizationMember) =>
			allOf(
				{ userId: session.user, role: 'owner', accountAccessMode: 'all' },
				// Only the initial private owner may bootstrap. Creator provenance cannot
				// re-enter an existing workspace after accepted ownership has changed.
				organizationMember.organization.where({
					ownerId: session.user,
					initialMembershipId: organizationMember.id
				}),
				workspacePublished(organizationMember.organizationId)
			),
		updateIf: mine,
		updateTo: (organizationMember, old) =>
			allOf(
				mine,
				{
					organizationId: old.organizationId,
					userId: old.userId,
					role: old.role,
					accountAccessMode: old.accountAccessMode
				},
				anyOf(
					{ profileId: null },
					exists.profiles({ id: organizationMember.profileId, userId: session.user })
				)
			),
		delete: (organizationMember) => isDeletingWorkspaceOwner(organizationMember.organizationId)
	},
	organizations: {
		read: (organization) =>
			anyOf(isOrganizationMember(organization.id), isDeletingWorkspaceOwner(organization.id)),
		insert: allOf(ownerIsMe, { deletionRequestedBy: null }),
		updateIf: (organization) =>
			anyOf(isAdmin(organization.id), isDeletingWorkspaceOwner(organization.id)),
		updateTo: (organization, old) =>
			anyOf(
				allOf(
					isAdmin(organization.id),
					{
						deletionRequestedBy: old.deletionRequestedBy,
						ownerId: old.ownerId,
						initialMembershipId: old.initialMembershipId
					},
					anyOf(allOf({ restoreOperationId: null }, workspacePublished(organization.id)), {
						restoreOperationId: old.restoreOperationId
					})
				),
				allOf(isWorkspaceOwner(organization.id), {
					deletionRequestedBy: session.user,
					ownerId: old.ownerId,
					initialMembershipId: old.initialMembershipId,
					name: old.name,
					kind: old.kind,
					defaultCurrency: old.defaultCurrency,
					restoreOperationId: old.restoreOperationId
				})
			),
		delete: (organization) =>
			allOf(isWorkspaceOwner(organization.id), { deletionRequestedBy: session.user })
	},
	profiles: {
		read: anyOf(
			mine,
			exists(
				from
					.organizationMembers()
					.join(from.organizationMembers('__join_0'), {
						on: [['organizationMembers.organizationId', '__join_0.organizationId']]
					})
					.where({ 'organizationMembers.profileId': outer('id'), '__join_0.userId': session.user })
					.where(
						anyOf(
							{ '__join_0.role': [typed.text('owner'), typed.text('admin')] },
							{ '__join_0.accountAccessMode': typed.text('all') }
						)
					)
			)
		),
		insert: mine,
		update: mine,
		delete: false
	},
	restoreOperations: {
		read: (restoreOperation) =>
			anyOf(
				isDeletingWorkspaceOwner(restoreOperation.workspaceId),
				{ ownerId: session.user, status: 'incomplete' },
				allOf(
					{ status: 'active' },
					exists.organizationMembers({
						organizationId: restoreOperation.workspaceId,
						userId: session.user,
						role: ['owner', 'admin']
					})
				)
			),
		insert: (restoreOperation) =>
			allOf(
				{ ownerId: session.user, status: 'incomplete' },
				restoreOperation.workspace.where({
					ownerId: session.user,
					restoreOperationId: restoreOperation.id,
					name: restoreOperation.workspaceName,
					kind: restoreOperation.workspaceKind,
					defaultCurrency: restoreOperation.workspaceCurrency
				})
			),
		updateIf: { ownerId: session.user, status: 'incomplete' },
		updateTo: (restoreOperation) =>
			allOf(
				{ ownerId: session.user, status: 'active' },
				exists.restoreOperations({
					id: restoreOperation.id,
					workspaceId: restoreOperation.workspaceId,
					sourceFileId: restoreOperation.sourceFileId,
					ownerId: restoreOperation.ownerId,
					payloadSha256: restoreOperation.payloadSha256,
					graphSha256: restoreOperation.graphSha256,
					workspaceName: restoreOperation.workspaceName,
					workspaceKind: restoreOperation.workspaceKind,
					workspaceCurrency: restoreOperation.workspaceCurrency,
					status: 'incomplete'
				})
			),
		delete: (restoreOperation) => isDeletingWorkspaceOwner(restoreOperation.workspaceId)
	},
	simplefinAccountLinks: {
		read: (simplefinAccountLink) => isAdmin(simplefinAccountLink.organizationId),
		insert: (simplefinAccountLink) =>
			canImportProviderTransaction(
				simplefinAccountLink.organizationId,
				simplefinAccountLink.accountId,
				simplefinAccountLink.connectionId
			),
		updateIf: (simplefinAccountLink) => isAdmin(simplefinAccountLink.organizationId),
		updateTo: (simplefinAccountLink) =>
			canImportProviderTransaction(
				simplefinAccountLink.organizationId,
				simplefinAccountLink.accountId,
				simplefinAccountLink.connectionId
			),
		delete: (simplefinAccountLink) => isAdmin(simplefinAccountLink.organizationId)
	},
	simplefinConnections: {
		read: (simplefinConnection) =>
			anyOf(
				isAdmin(simplefinConnection.organizationId),
				isDeletingWorkspaceOwner(simplefinConnection.organizationId)
			),
		insert: (simplefinConnection) =>
			allOf(ownsAdminConnection(simplefinConnection.organizationId), { accessUrl: '' }),
		updateIf: (simplefinConnection) => ownsAdminConnection(simplefinConnection.organizationId),
		updateTo: (simplefinConnection, old) =>
			allOf(
				ownsAdminConnection(simplefinConnection.organizationId),
				{ accessUrl: '' },
				{ organizationId: old.organizationId, ownerId: old.ownerId }
			),
		delete: (simplefinConnection) =>
			anyOf(
				isDeletingWorkspaceOwner(simplefinConnection.organizationId),
				ownsAdminConnection(simplefinConnection.organizationId)
			)
	},
	simplefinSyncAccountResults: {
		read: (simplefinSyncAccountResult) => allowedTo.read(simplefinSyncAccountResult.attempt),
		insert: (simplefinSyncAccountResult) => canAppendSyncAccountResult(simplefinSyncAccountResult),
		updateIf: (simplefinSyncAccountResult) =>
			canAppendSyncAccountResult(simplefinSyncAccountResult),
		updateTo: (simplefinSyncAccountResult, old) =>
			allOf(canAppendSyncAccountResult(simplefinSyncAccountResult), {
				attemptId: old.attemptId,
				organizationId: old.organizationId,
				accountId: old.accountId,
				accountName: old.accountName
			}),
		delete: (simplefinSyncAccountResult) =>
			anyOf(
				isDeletingWorkspaceOwner(simplefinSyncAccountResult.organizationId),
				allowedTo.delete(simplefinSyncAccountResult.attempt)
			)
	},
	simplefinSyncAttempts: {
		read: (simplefinSyncAttempt) =>
			anyOf(
				isAdmin(simplefinSyncAttempt.organizationId),
				isDeletingWorkspaceOwner(simplefinSyncAttempt.organizationId)
			),
		insert: (simplefinSyncAttempt) =>
			allOf(
				canStartSyncAttempt(
					simplefinSyncAttempt.organizationId,
					simplefinSyncAttempt.connectionId,
					simplefinSyncAttempt.initiatedBy
				),
				{ outcome: 'unfinished', finishedAt: null, importSettlement: 'notStarted' }
			),
		updateIf: (simplefinSyncAttempt) =>
			allOf(
				canStartSyncAttempt(
					simplefinSyncAttempt.organizationId,
					simplefinSyncAttempt.connectionId,
					simplefinSyncAttempt.initiatedBy
				),
				{ outcome: 'unfinished' }
			),
		updateTo: (simplefinSyncAttempt, old) =>
			allOf(
				canStartSyncAttempt(
					simplefinSyncAttempt.organizationId,
					simplefinSyncAttempt.connectionId,
					simplefinSyncAttempt.initiatedBy
				),
				{
					organizationId: old.organizationId,
					connectionId: old.connectionId,
					initiatedBy: old.initiatedBy,
					startedAt: old.startedAt
				}
			),
		delete: (simplefinSyncAttempt) =>
			anyOf(
				isDeletingWorkspaceOwner(simplefinSyncAttempt.organizationId),
				allOf(
					canStartSyncAttempt(
						simplefinSyncAttempt.organizationId,
						simplefinSyncAttempt.connectionId,
						simplefinSyncAttempt.initiatedBy
					),
					{ outcome: ne('unfinished'), finishedAt: ne(null) }
				)
			)
	},
	tags: {
		read: (tag) =>
			anyOf(
				isDeletingWorkspaceOwner(tag.organizationId),
				definitionAdmin(tag.organizationId),
				definitionAvailability('accountTags', 'tagId', tag.organizationId, tag.id),
				tagHistoryAccess(tag.organizationId, tag.id)
			),
		insert: (tag) =>
			allOf(
				canCreateDefinition(tag.organizationId),
				anyOf(definitionAdmin(tag.organizationId), ne(tag.initialAvailabilityId, null)),
				optionalCategoryMatches(tag.categoryId, tag.organizationId, tag.kind),
				anyOf(eq(tag.categoryId, null), allowedTo.read(tag.category))
			),
		updateIf: (tag) => canManageTag(tag.organizationId, tag.id),
		updateTo: (tag, old) =>
			allOf(
				canManageTag(tag.organizationId, tag.id),
				optionalCategoryMatches(tag.categoryId, tag.organizationId, tag.kind),
				anyOf(eq(tag.categoryId, null), allowedTo.read(tag.category)),
				{
					organizationId: old.organizationId,
					kind: old.kind,
					initialAvailabilityId: old.initialAvailabilityId
				}
			),
		delete: (tag) => isDeletingWorkspaceOwner(tag.organizationId)
	},
	transactionAttachments: {
		read: (transactionAttachment) => allowedTo.read(transactionAttachment.transaction),
		insert: (transactionAttachment) =>
			anyOf(
				allowedTo.update(transactionAttachment.transaction),
				allOf(
					allowedTo.insert(transactionAttachment.file),
					fileMatches(transactionAttachment.fileId, transactionAttachment.transactionId)
				)
			),
		updateIf: (transactionAttachment) => allowedTo.update(transactionAttachment.transaction),
		updateTo: (transactionAttachment) =>
			allOf(
				allowedTo.update(transactionAttachment.transaction),
				fileMatches(transactionAttachment.fileId, transactionAttachment.transactionId)
			),
		delete: (transactionAttachment) =>
			anyOf(
				allowedTo.update(transactionAttachment.transaction),
				exists
					.transactions({ id: transactionAttachment.transactionId })
					.hop('organization', deletingOwner)
			)
	},
	transactionBatches: {
		read: (transactionBatch) => canReadWholeWorkspaceOrRestore(transactionBatch.organizationId),
		insert: (transactionBatch) => canWriteAllAccountsOrRestore(transactionBatch.organizationId),
		update: (transactionBatch) => canWriteAllAccounts(transactionBatch.organizationId),
		delete: (transactionBatch) =>
			anyOf(
				isDeletingWorkspaceOwner(transactionBatch.organizationId),
				isAdmin(transactionBatch.organizationId)
			)
	},
	transactionTags: {
		read: (transactionTag) =>
			anyOf(
				isDeletingWorkspaceOwner(transactionTag.organizationId),
				allOf(
					allowedTo.read(transactionTag.transaction),
					transactionMatches(transactionTag.transactionId, transactionTag.organizationId),
					tagMatches(transactionTag.tagId, transactionTag.organizationId),
					// An inactive workspace link must not make its private tag readable
					// through tags.read inheritance. Scoped inactive links remain available
					// to their catalog editors for native reassignment.
					anyOf(
						{ assigned: true },
						definitionAvailability(
							'accountTags',
							'tagId',
							transactionTag.organizationId,
							transactionTag.tagId
						)
					),
					anyOf(
						{ accountId: null },
						transactionTag.transaction.where({ accountId: transactionTag.accountId }),
						canReadAccountOrRestore(transactionTag.organizationId, transactionTag.accountId)
					)
				)
			),
		insert: (transactionTag) =>
			anyOf(
				allOf(
					allowedTo.update(transactionTag.transaction),
					anyOf(
						transactionTagTargetsMatch(
							transactionTag.transactionId,
							transactionTag.organizationId,
							'expense',
							transactionTag.tagId,
							'expense',
							transactionTag.accountId
						),
						transactionTagTargetsMatch(
							transactionTag.transactionId,
							transactionTag.organizationId,
							'income',
							transactionTag.tagId,
							'income',
							transactionTag.accountId
						)
					)
				),
				allOf(
					ownsIncompleteRestore(transactionTag.organizationId),
					transactionMatches(transactionTag.transactionId, transactionTag.organizationId),
					tagMatches(transactionTag.tagId, transactionTag.organizationId)
				)
			),
		updateIf: (link) => allowedTo.update(link.transaction),
		updateTo: (link, old) =>
			allOf(
				allowedTo.update(link.transaction),
				{
					organizationId: old.organizationId,
					transactionId: old.transactionId,
					tagId: old.tagId,
					accountId: old.accountId
				},
				transactionMatches(link.transactionId, link.organizationId),
				tagMatches(link.tagId, link.organizationId),
				anyOf(
					{ assigned: false },
					transactionTagTargetsMatch(
						link.transactionId,
						link.organizationId,
						'expense',
						link.tagId,
						'expense',
						link.accountId
					),
					transactionTagTargetsMatch(
						link.transactionId,
						link.organizationId,
						'income',
						link.tagId,
						'income',
						link.accountId
					)
				)
			),
		delete: (transactionTag) =>
			anyOf(
				isDeletingWorkspaceOwner(transactionTag.organizationId),
				allOf(
					allowedTo.update(transactionTag.transaction),
					transactionMatches(transactionTag.transactionId, transactionTag.organizationId),
					tagMatches(transactionTag.tagId, transactionTag.organizationId)
				)
			)
	},
	transactions: {
		read: (transaction) =>
			canReadAccountOrRestore(transaction.organizationId, transaction.accountId),
		insert: (transaction) =>
			allOf(
				validAmountMinor(transaction.amountMinor),
				anyOf(
					allOf(
						transactionWriteReferencesValid(
							transaction.organizationId,
							transaction.accountId,
							transaction.categoryId,
							transaction.kind,
							transaction.currency,
							transaction.checkId
						),
						anyOf(
							{ internalTransferId: null },
							{ source: 'manual' },
							transferReferencesTransaction(
								transaction.internalTransferId,
								transaction.organizationId,
								transaction.id,
								transaction.accountId
							)
						)
					),
					allOf(
						ownsIncompleteRestore(transaction.organizationId),
						{ checkDetailsId: null },
						transaction.account.where({
							organizationId: transaction.organizationId,
							currency: transaction.currency
						}),
						categoryMatches(transaction.categoryId, transaction.organizationId, transaction.kind),
						validCheckReference(
							transaction.checkId,
							transaction.organizationId,
							transaction.accountId
						)
					)
				)
			),
		updateIf: (transaction) => canWriteAccount(transaction.organizationId, transaction.accountId),
		updateTo: (transaction, old) =>
			allOf(
				validAmountMinor(transaction.amountMinor),
				transactionWriteReferencesValid(
					transaction.organizationId,
					transaction.accountId,
					transaction.categoryId,
					transaction.kind,
					transaction.currency,
					transaction.checkId
				),
				anyOf(
					allOf(
						{ internalTransferId: null },
						anyOf(
							exists.transactions({ id: transaction.id, internalTransferId: null }),
							allOf(exists.transactions({ id: transaction.id, internalTransferId: ne(null) }), {
								organizationId: old.organizationId,
								accountId: old.accountId,
								kind: old.kind,
								amountMinor: old.amountMinor,
								currency: old.currency
							})
						)
					),
					allOf(
						transferReferencesTransaction(
							transaction.internalTransferId,
							transaction.organizationId,
							transaction.id,
							transaction.accountId
						),
						{
							organizationId: old.organizationId,
							accountId: old.accountId,
							kind: old.kind,
							amountMinor: old.amountMinor,
							currency: old.currency
						}
					)
				),
				{ organizationId: old.organizationId, kind: old.kind, source: old.source },
				anyOf(
					allOf(
						{ externalId: null },
						exists.transactions({ id: transaction.id, externalId: null })
					),
					{ externalId: old.externalId }
				)
			),
		delete: (transaction) =>
			anyOf(
				isDeletingWorkspaceOwner(transaction.organizationId),
				allOf(
					anyOf(
						isAdmin(transaction.organizationId),
						allOf(
							isOrganizationMemberWithRole(transaction.organizationId, 'member'),
							hasSelectedAccountScope(transaction.organizationId),
							hasAccountDeleteGrant(transaction.organizationId, transaction.accountId)
						)
					),
					{ internalTransferId: null }
				)
			)
	},
	uploads: {
		read: (upload) => isDeletingFile(upload.fileId),
		insert: false,
		update: false,
		delete: (upload) => isDeletingFile(upload.fileId)
	}
})
