import { jazzRequestAuthority } from 'delightful-local-first/backend/jazz/hosted-client'
import { relatedRead, settledReads } from 'delightful-local-first/transactions/snapshot'
import type { Jazz } from 'jazz-tools/backend'
import type { Transaction, RowOf } from 'jazz-tools'
import {
	createJazzInvitationAuthority,
	type JazzInvitationAuthorityCapability,
	invitationConsumption,
	verifyInvitationCode
} from 'delightful-local-first/backend/jazz/invitation-authority'
import { createInvitationAuthorityMachine } from 'delightful-local-first/workspace/invitations/authority-workflow'
import type {
	InvitationAuthorityEvidence,
	InvitationAuthorityMember,
	InvitationAuthorityIdentity,
	InvitationAuthorityPurpose,
	InvitationAuthorityObservation,
	InvitationAuthorityPlan
} from 'delightful-local-first/workspace/invitations/authority-contracts'
import { required } from '../domain/required.js'
import { app } from '../queries.js'
import {
	assessFinanceAccountSharing,
	type AccountSharingFacts
} from '../domain/account-sharing-policy.js'
import type { AccountSharingBundle } from '../validation/accounts.js'

type Tx = Transaction<'serializable'>
type Facts = AccountSharingFacts
type Capability = JazzInvitationAuthorityCapability<AccountSharingBundle, Facts>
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
	const [workspace, account, members, grants, inviter, profiles] = await settledReads([
		relatedRead(() => tx.one(app.organizations.where({ id: scope.organizationId }))),
		relatedRead(() => tx.one(app.accounts.where({ id: scope.accountId }))),
		relatedRead(() =>
			tx.all(app.organizationMembers.where({ organizationId: scope.organizationId, userId }))
		),
		relatedRead(() =>
			tx.all(
				app.accountMemberships.where({
					organizationId: scope.organizationId,
					accountId: scope.accountId,
					userId
				})
			)
		),
		relatedRead(() =>
			scope.inviterMembershipId
				? tx.one(app.organizationMembers.where({ id: scope.inviterMembershipId }))
				: null
		),
		relatedRead(() => tx.all(app.profiles.where({ userId }).select('id')))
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
				? {
						id: workspace.id,
						restoreOperationId: workspace.restoreOperationId,
						deletionRequestedBy: workspace.deletionRequestedBy
					}
				: null,
			restore: restore ? { workspaceId: restore.workspaceId, status: restore.status } : null,
			account: account
				? { id: account.id, organizationId: account.organizationId, name: account.name }
				: null,
			financialAccountId: scope.accountId,
			member: member
				? {
						id: member.id,
						organizationId: member.organizationId,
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
function evidence(
	proof: Pick<
		RowOf<typeof app.accountShareRedemptions>,
		'operationId' | 'invitationId' | 'organizationId' | 'userId' | 'membershipId'
	>
): InvitationAuthorityEvidence {
	return {
		operationId: proof.operationId,
		invitationId: proof.invitationId,
		workspaceId: proof.organizationId,
		accountId: proof.userId,
		membershipId: proof.membershipId
	}
}
async function readFinanceSharingRecords(
	tx: Tx,
	identity: InvitationAuthorityIdentity,
	userId: string,
	purpose: InvitationAuthorityPurpose
): Promise<InvitationAuthorityObservation<AccountSharingBundle, Facts>> {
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
		if (!proof) return { outcome: 'missing' }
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
	if (!offer) return { outcome: 'missing' }
	const consumed = invitationConsumption({
		accountId: offer.consumedUserId,
		operationId: offer.consumedOperationId,
		membershipId: offer.consumedMembershipId
	})
	if (consumed === undefined) return { outcome: 'unavailable' }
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
				consumed
			}
		}
	}
}

function stageFinanceSharing(tx: Tx, plan: InvitationAuthorityPlan<AccountSharingBundle, Facts>) {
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

/** Bind a ready host backend; do not create sessions, close its database or install routes here. */
export function createFinanceAccountSharingAuthority(
	jazz: Jazz,
	retain: Parameters<typeof createJazzInvitationAuthority>[1]
) {
	const native = createJazzInvitationAuthority(jazzRequestAuthority(jazz), retain, {
		deviceAccounts: true
	})
	const capability: Capability = {
		...native,
		read: readFinanceSharingRecords,
		assess: assessFinanceAccountSharing,
		describe: (records) =>
			records.policy.account
				? { scopeId: records.policy.account.id, subjectName: records.policy.account.name }
				: null,
		verifyCode: verifyInvitationCode,
		now: () => Date.now(),
		newMembershipId: () => crypto.randomUUID(),
		stage: stageFinanceSharing
	}
	return { capability, machine: createInvitationAuthorityMachine(capability) }
}
