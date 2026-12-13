import { ACCOUNT_ACCESS } from '#lib/domain/account-access.js'
import { ORGANIZATION_ROLE } from '#lib/domain/organization-role.js'
import type { AccountSharingBundle } from '../validation/accounts.js'
import type { OrganizationMember } from '../queries.js'

type AccountAccessMember = Pick<
	OrganizationMember,
	'id' | 'organizationId' | 'role' | 'accountAccessMode'
>

/** Nullable references retain the native pre-sharing grant behavior. */
function matchesGrantMembership(
	grant: { membershipId?: string | null | undefined },
	membershipId: string
) {
	return !grant.membershipId || grant.membershipId === membershipId
}

export function canManageSharing<Member extends Pick<OrganizationMember, 'role'>>(
	membership: Member | null | undefined
): membership is Member {
	return membership?.role === ORGANIZATION_ROLE.OWNER
}

export function canManageBankCredentials(
	membership: OrganizationMember | null | undefined,
	organizationId: string
): boolean {
	return (
		membership?.organizationId === organizationId &&
		(membership.role === ORGANIZATION_ROLE.OWNER || membership.role === ORGANIZATION_ROLE.ADMIN)
	)
}

export function canWriteAccount(
	membership: AccountAccessMember | null | undefined,
	organizationId: string | null,
	accountId: string,
	grants: readonly {
		accountId: string
		access: 'read' | 'write'
		membershipId?: string | null | undefined
	}[]
): boolean {
	if (membership?.organizationId !== organizationId) return false
	if (membership.role === ORGANIZATION_ROLE.OWNER || membership.role === ORGANIZATION_ROLE.ADMIN)
		return true
	return (
		membership.role === ORGANIZATION_ROLE.MEMBER &&
		(membership.accountAccessMode === ACCOUNT_ACCESS.ALL ||
			(membership.accountAccessMode === ACCOUNT_ACCESS.SELECTED &&
				grants.some(
					(grant) =>
						grant.accountId === accountId &&
						grant.access === 'write' &&
						matchesGrantMembership(grant, membership.id)
				)))
	)
}

export function canDeleteAccount(
	membership: OrganizationMember | null | undefined,
	organizationId: string | null,
	accountId: string,
	grants: readonly {
		accountId: string
		canDelete?: boolean | undefined
		membershipId?: string | null | undefined
	}[]
): boolean {
	if (membership?.organizationId !== organizationId) return false
	if (membership.role === ORGANIZATION_ROLE.OWNER || membership.role === ORGANIZATION_ROLE.ADMIN)
		return true
	return (
		membership.role === ORGANIZATION_ROLE.MEMBER &&
		grants.some(
			(grant) =>
				grant.accountId === accountId &&
				grant.canDelete === true &&
				matchesGrantMembership(grant, membership.id)
		)
	)
}

export function canEditCategoriesAndTags(
	membership: OrganizationMember | null | undefined,
	organizationId: string | null
): boolean {
	return (
		membership?.organizationId === organizationId &&
		(membership.role === ORGANIZATION_ROLE.OWNER ||
			membership.role === ORGANIZATION_ROLE.ADMIN ||
			(membership.role === ORGANIZATION_ROLE.MEMBER &&
				membership.accountAccessMode === ACCOUNT_ACCESS.ALL))
	)
}

export function canWriteAccounts(
	membership: Parameters<typeof canWriteAccount>[0],
	organizationId: Parameters<typeof canWriteAccount>[1],
	accountIds: readonly string[],
	grants: Parameters<typeof canWriteAccount>[3]
) {
	return accountIds.every((accountId) =>
		canWriteAccount(membership, organizationId, accountId, grants)
	)
}

export function canEditCatalog(
	membership: OrganizationMember | null | undefined,
	organizationId: string | null,
	catalogAccountId: string | null,
	grants: Parameters<typeof canWriteAccount>[3]
) {
	return catalogAccountId === null
		? canEditCategoriesAndTags(membership, organizationId)
		: canWriteAccount(membership, organizationId, catalogAccountId, grants)
}

/** Local eligibility only; native Jazz policies enforce the corresponding write. */
export function canEditAccountSettings(
	membership: OrganizationMember | null | undefined,
	organizationId: string | null,
	accountId: string,
	grants: readonly {
		accountId: string
		access: 'read' | 'write'
		sharingBundle?: AccountSharingBundle | null
		membershipId?: string | null | undefined
	}[]
): boolean {
	if (membership?.organizationId !== organizationId) return false
	if (membership.role === ORGANIZATION_ROLE.OWNER || membership.role === ORGANIZATION_ROLE.ADMIN)
		return true
	return (
		membership.role === ORGANIZATION_ROLE.MEMBER &&
		grants.some(
			(grant) =>
				grant.accountId === accountId &&
				grant.access === 'write' &&
				grant.sharingBundle === 'collaboratorWithSettings' &&
				matchesGrantMembership(grant, membership.id)
		)
	)
}
