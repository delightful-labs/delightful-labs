import type {
	InvitationAuthorityAssessment,
	InvitationAuthorityRecords
} from 'delightful-local-first/workspace/invitations/authority-contracts'
import type { Account, AccountMembership, OrganizationMember } from '../queries.js'
import type { AccountSharingBundle } from '../validation/accounts.js'
import { canManageSharing, canWriteAccount } from './organization-permissions.js'
import {
	isWorkspacePublished,
	type WorkspacePublication,
	type WorkspacePublicationRestore
} from './workspace-publication.js'

export type AccountSharingFacts = Readonly<{
	workspace: (WorkspacePublication & { deletionRequestedBy: string | null }) | null
	restore: WorkspacePublicationRestore | null
	account: Pick<Account, 'id' | 'organizationId' | 'name'> | null
	financialAccountId: string | null
	member: Pick<
		OrganizationMember,
		'id' | 'organizationId' | 'role' | 'accountAccessMode' | 'profileId'
	> | null
	profileId: string | null
	inviter: Pick<OrganizationMember, 'id' | 'organizationId' | 'userId' | 'role'> | null
	inviterId: string | null
	inviterMembershipId: string | null
	grant: Pick<
		AccountMembership,
		'id' | 'organizationId' | 'accountId' | 'userId' | 'membershipId' | 'access'
	> | null
	evidenceGrantId: string | null
}>
type Records = InvitationAuthorityRecords<AccountSharingBundle, AccountSharingFacts>
export function isWorkspaceAvailableForSharing(
	workspace: AccountSharingFacts['workspace'],
	restore: WorkspacePublicationRestore | null
) {
	return isWorkspacePublished(workspace, restore) && workspace?.deletionRequestedBy === null
}
function matchesScope(records: Records) {
	const facts = records.policy
	const workspaceId = records.invitation?.workspaceId ?? records.evidence?.workspaceId
	return (
		isWorkspaceAvailableForSharing(facts.workspace, facts.restore) &&
		workspaceId !== undefined &&
		facts.workspace?.id === workspaceId &&
		facts.account?.id === facts.financialAccountId &&
		facts.account?.organizationId === workspaceId
	)
}
function matchesGrant(records: Records, userId: string) {
	const facts = records.policy,
		grant = facts.grant
	const workspaceId = records.invitation?.workspaceId ?? records.evidence?.workspaceId
	if (!grant || !records.membership || facts.member?.role === 'viewer') return false
	if (
		grant.organizationId !== workspaceId ||
		grant.accountId !== facts.financialAccountId ||
		grant.userId !== userId ||
		grant.access !== 'write'
	)
		return false
	if (grant.membershipId === records.membership.id) return true
	return records.evidence === null && grant.membershipId === null
}
function hasAcceptedAccess(records: Records, userId: string) {
	const facts = records.policy
	if (!matchesScope(records) || !facts.member || !facts.account) return false
	const grantMatches = matchesGrant(records, userId)
	// Reconciliation is about this operation's exact grant, including after removal.
	if (records.evidence) return grantMatches && facts.grant?.id === facts.evidenceGrantId
	return canWriteAccount(
		facts.member,
		facts.account.organizationId,
		facts.account.id,
		grantMatches && facts.grant ? [facts.grant] : []
	)
}
function canCreateGrant(records: Records) {
	const facts = records.policy
	const workspaceId = records.invitation?.workspaceId ?? records.evidence?.workspaceId
	return (
		matchesScope(records) &&
		facts.member?.role !== 'viewer' &&
		facts.grant === null &&
		facts.inviterId !== null &&
		facts.inviterMembershipId !== null &&
		facts.inviter?.id === facts.inviterMembershipId &&
		facts.inviter.organizationId === workspaceId &&
		facts.inviter.userId === facts.inviterId &&
		canManageSharing(facts.inviter)
	)
}
/** One Finance assessment used by the shared invitation domain chart. It reads
 * only the admitted transaction snapshot; it performs no I/O or mutation. */
export function assessFinanceAccountSharing(
	records: Records,
	userId: string
): InvitationAuthorityAssessment {
	return {
		access: hasAcceptedAccess(records, userId) ? 'accepted' : 'missing',
		authority: canCreateGrant(records) ? 'allowed' : 'denied'
	}
}
