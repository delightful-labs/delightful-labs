import type { Jazz } from 'jazz-tools/backend'
import type { SerializableWriteHandle, Transaction } from 'jazz-tools'
import {
	createJazzInvitationAuthority,
	verifyInvitationCode
} from 'delightful-local-first/backend/jazz/invitation-authority'
import { createInvitationAuthorityMachine } from 'delightful-local-first/workspace/invitations/authority-workflow'
import type {
	DetachedTransaction,
	InvitationAuthorityCapability,
	InvitationAuthorityEvidence,
	InvitationAuthorityMember,
	InvitationAuthorityRecords
} from 'delightful-local-first/workspace/invitations/authority-contracts'
import { required } from '../domain/required.js'
import { app, type OrganizationMember } from '../queries.js'
import type { AccountSharingBundle } from '../validation/accounts.js'

type Tx = Transaction<'serializable'>
type Credentials = Pick<Request, 'url' | 'method' | 'headers'>
type Grant = Readonly<{
	id: string
	organizationId: string
	accountId: string
	userId: string
	membershipId: string | null
	access: 'read' | 'write'
}>
type Facts = Readonly<{
	workspace: Readonly<{ id: string; restoreOperationId: string | null }> | null
	restoreStatus: 'active' | 'incomplete' | null
	account: Readonly<{ id: string; organizationId: string; name: string }> | null
	financialAccountId: string | null
	member: Pick<OrganizationMember, 'id' | 'role' | 'accountAccessMode' | 'profileId'> | null
	profileId: string | null
	inviter: Pick<OrganizationMember, 'id' | 'organizationId' | 'userId' | 'role'> | null
	inviterId: string | null
	inviterMembershipId: string | null
	grant: Grant | null
	evidenceGrantId: string | null
}>
type Capability = InvitationAuthorityCapability<
	Credentials,
	Tx,
	SerializableWriteHandle,
	AccountSharingBundle,
	Facts
>
type Scope = Readonly<{
	organizationId: string
	accountId: string
	inviterId: string | null
	inviterMembershipId: string | null
	evidenceGrantId: string | null
}>

/** Related native snapshot reads and scalar projection only. All access decisions
 * and lifecycle sequencing are selected by the shared owner and pure assessment. */
async function readScope(
	tx: Tx,
	scope: Scope,
	userId: string
): Promise<{
	membership: InvitationAuthorityMember | null
	policy: Facts
} | null> {
	const [workspace, account, members, grants, inviter, profiles] = await Promise.all([
		tx.one(app.organizations.where({ id: scope.organizationId })),
		tx.one(app.accounts.where({ id: scope.accountId })),
		tx.all(app.organizationMembers.where({ organizationId: scope.organizationId, userId })),
		tx.all(
			app.accountMemberships.where({
				organizationId: scope.organizationId,
				accountId: scope.accountId,
				userId
			})
		),
		scope.inviterMembershipId
			? tx.one(app.organizationMembers.where({ id: scope.inviterMembershipId }))
			: null,
		tx.all(app.profiles.where({ userId }).select('id'))
	])
	if (members.length > 1 || grants.length > 1) return null
	const restore = workspace?.restoreOperationId
		? await tx.one(app.restoreOperations.where({ id: workspace.restoreOperationId }))
		: null
	const member = members[0],
		grant = grants[0]
	return {
		membership: member
			? { id: member.id, workspaceId: member.organizationId, accountId: member.userId }
			: null,
		policy: {
			workspace: workspace
				? { id: workspace.id, restoreOperationId: workspace.restoreOperationId }
				: null,
			restoreStatus: restore?.workspaceId === scope.organizationId ? restore.status : null,
			account: account
				? { id: account.id, organizationId: account.organizationId, name: account.name }
				: null,
			financialAccountId: scope.accountId,
			member: member
				? {
						id: member.id,
						role: member.role,
						accountAccessMode: member.accountAccessMode,
						profileId: member.profileId
					}
				: null,
			profileId: profiles.length === 1 ? (profiles[0]?.id ?? null) : null,
			inviter: inviter
				? {
						id: inviter.id,
						organizationId: inviter.organizationId,
						userId: inviter.userId,
						role: inviter.role
					}
				: null,
			inviterId: scope.inviterId,
			inviterMembershipId: scope.inviterMembershipId,
			grant: grant
				? {
						id: grant.id,
						organizationId: grant.organizationId,
						accountId: grant.accountId,
						userId: grant.userId,
						membershipId: grant.membershipId,
						access: grant.access
					}
				: null,
			evidenceGrantId: scope.evidenceGrantId
		}
	}
}
function evidence(proof: {
	operationId: string
	invitationId: string
	organizationId: string
	userId: string
	membershipId: string
}): InvitationAuthorityEvidence {
	return {
		operationId: proof.operationId,
		invitationId: proof.invitationId,
		workspaceId: proof.organizationId,
		accountId: proof.userId,
		membershipId: proof.membershipId
	}
}
const emptyFacts: Facts = {
	workspace: null,
	restoreStatus: null,
	account: null,
	financialAccountId: null,
	member: null,
	profileId: null,
	inviter: null,
	inviterId: null,
	inviterMembershipId: null,
	grant: null,
	evidenceGrantId: null
}

/** Pure Finance policy. The same public owner invokes this in its assessment state. */
function assess(records: InvitationAuthorityRecords<AccountSharingBundle, Facts>, userId: string) {
	const facts = records.policy
	const workspaceId = records.invitation?.workspaceId ?? records.evidence?.workspaceId
	const published =
		facts.workspace !== null &&
		(facts.workspace.restoreOperationId === null || facts.restoreStatus === 'active')
	const scopeMatches =
		published &&
		workspaceId !== undefined &&
		facts.workspace?.id === workspaceId &&
		facts.account?.id === facts.financialAccountId &&
		facts.account?.organizationId === workspaceId
	const grant = facts.grant
	const grantMatches =
		!!grant &&
		grant.organizationId === workspaceId &&
		grant.accountId === facts.financialAccountId &&
		grant.userId === userId &&
		facts.member?.role !== 'viewer' &&
		grant.access === 'write' &&
		records.membership !== null &&
		(grant.membershipId === records.membership.id ||
			(!records.evidence && grant.membershipId === null))
	const wholeWorkspace =
		facts.member?.role === 'owner' ||
		facts.member?.role === 'admin' ||
		(facts.member?.role === 'member' && facts.member.accountAccessMode === 'all')
	const access =
		scopeMatches &&
		facts.member !== null &&
		(records.evidence
			? grantMatches && grant?.id === facts.evidenceGrantId
			: wholeWorkspace || grantMatches)
	const authority =
		scopeMatches &&
		facts.member?.role !== 'viewer' &&
		facts.grant === null &&
		facts.inviterId !== null &&
		facts.inviterMembershipId !== null &&
		facts.inviter?.id === facts.inviterMembershipId &&
		facts.inviter.organizationId === workspaceId &&
		facts.inviter.userId === facts.inviterId &&
		facts.inviter.role === 'owner'
	return {
		access: access ? 'accepted' : 'missing',
		authority: authority ? 'allowed' : 'denied'
	} satisfies ReturnType<Capability['assess']>
}

export function createFinanceAccountSharingOwner(capability: Capability) {
	return createInvitationAuthorityMachine<
		Credentials,
		Tx,
		SerializableWriteHandle,
		AccountSharingBundle,
		Facts
	>(capability)
}

/** Bind a ready host backend; do not create sessions, close its database or install routes here. */
export function createFinanceAccountSharingAuthority(
	jazz: Jazz,
	retain: (
		accountId: string,
		custody: DetachedTransaction<Tx, { write: SerializableWriteHandle }>
	) => void
) {
	const native = createJazzInvitationAuthority(jazz, retain)
	const capability: Capability = {
		admit: native.admit,
		read: async (tx, identity, userId, purpose) => {
			const proofQuery =
				purpose === 'status'
					? app.accountShareRedemptions.where({
							operationId: identity.operationId,
							invitationId: identity.invitationId,
							userId
						})
					: app.accountShareRedemptions.where({ operationId: identity.operationId, userId })
			const proofs = await tx.all(proofQuery)
			if (proofs.length > 1) return { outcome: 'unavailable' }
			const proof = proofs[0]
			if (purpose === 'status') {
				if (!proof)
					return {
						outcome: 'observed',
						records: { invitation: null, membership: null, evidence: null, policy: emptyFacts }
					}
				const scope = await readScope(
					tx,
					{
						organizationId: proof.organizationId,
						accountId: proof.accountId,
						inviterId: null,
						inviterMembershipId: null,
						evidenceGrantId: proof.grantId
					},
					userId
				)
				return scope
					? {
							outcome: 'observed',
							records: { invitation: null, evidence: evidence(proof), ...scope }
						}
					: { outcome: 'unavailable' }
			}
			const offer = await tx.one(app.accountShareOffers.where({ id: identity.invitationId }))
			if (!offer)
				return {
					outcome: 'observed',
					records: { invitation: null, membership: null, evidence: null, policy: emptyFacts }
				}
			const consumed =
				offer.consumedUserId !== null &&
				offer.consumedOperationId !== null &&
				offer.consumedMembershipId !== null
			const pending =
				offer.consumedUserId === null &&
				offer.consumedOperationId === null &&
				offer.consumedMembershipId === null
			if (!consumed && !pending) return { outcome: 'unavailable' }
			const scope = await readScope(
				tx,
				{
					organizationId: offer.organizationId,
					accountId: offer.accountId,
					inviterId: offer.inviterId,
					inviterMembershipId: offer.inviterMembershipId,
					evidenceGrantId: proof?.grantId ?? null
				},
				userId
			)
			if (!scope) return { outcome: 'unavailable' }
			return {
				outcome: 'observed',
				records: {
					...scope,
					evidence: proof ? evidence(proof) : null,
					invitation: {
						id: offer.id,
						workspaceId: offer.organizationId,
						role: offer.bundle,
						codeDigest: offer.codeDigest,
						expiresAt: offer.expiresAt.getTime(),
						revoked: offer.revoked,
						consumed:
							offer.consumedUserId !== null &&
							offer.consumedOperationId !== null &&
							offer.consumedMembershipId !== null
								? {
										accountId: offer.consumedUserId,
										operationId: offer.consumedOperationId,
										membershipId: offer.consumedMembershipId
									}
								: null
					}
				}
			}
		},
		assess,
		describe: (records) =>
			records.policy.account
				? { scopeId: records.policy.account.id, subjectName: records.policy.account.name }
				: null,
		verifyCode: verifyInvitationCode,
		now: () => Date.now(),
		newMembershipId: () => crypto.randomUUID(),
		stage: (tx, plan) => {
			const financialAccountId = required(plan.policy.financialAccountId ?? undefined)
			if (plan.membership === 'create')
				tx.insert(
					app.organizationMembers,
					{
						organizationId: plan.workspaceId,
						userId: plan.accountId,
						profileId: plan.policy.profileId,
						role: 'member',
						accountAccessMode: 'selected'
					},
					{ id: plan.membershipId }
				)
			else if (plan.policy.member?.profileId === null && plan.policy.profileId)
				tx.update(app.organizationMembers, plan.membershipId, { profileId: plan.policy.profileId })
			const grant = tx.insert(app.accountMemberships, {
				organizationId: plan.workspaceId,
				accountId: financialAccountId,
				userId: plan.accountId,
				membershipId: plan.membershipId,
				access: 'write',
				canDelete: true,
				sharingBundle: plan.role
			})
			tx.update(app.accountShareOffers, plan.invitationId, {
				consumedUserId: plan.accountId,
				consumedOperationId: plan.operationId,
				consumedMembershipId: plan.membershipId
			})
			tx.insert(app.accountShareRedemptions, {
				organizationId: plan.workspaceId,
				accountId: financialAccountId,
				invitationId: plan.invitationId,
				userId: plan.accountId,
				operationId: plan.operationId,
				membershipId: plan.membershipId,
				grantId: grant.id,
				acceptedAt: new Date(plan.acceptedAt)
			})
		}
	}
	return { capability, machine: createFinanceAccountSharingOwner(capability) }
}
