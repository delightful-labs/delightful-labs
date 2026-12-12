import { PersistedWriteRejectedError } from 'jazz-tools'
import type { SerializableWriteHandle, Transaction } from 'jazz-tools'
import type { Jazz } from 'jazz-tools/backend'
import { createJazzInvitationAuthority } from 'delightful-local-first/backend/jazz/invitation-authority'
import { createWorkspaceAdministrationMachine } from 'delightful-local-first/workspace/invitations/authority-workflow'
import type {
	DetachedTransaction,
	WorkspaceAdministrationCapability
} from 'delightful-local-first/workspace/invitations/authority-contracts'
import type { FinanceSharingAdministrationRequest } from '../validation/account-sharing.js'
import {
	assessFinanceSharingAdministration,
	type FinanceAdministrationFacts,
	type FinanceAdministrationPlan
} from '../machines/accounts/account-sharing-administration-policy.js'
import { app } from '../queries.js'

type Request = FinanceSharingAdministrationRequest
type Tx = Transaction<'serializable'>
type Receipt = { outcome: 'applied' | 'unresolved' }
type Capability = WorkspaceAdministrationCapability<
	Pick<globalThis.Request, 'url' | 'method' | 'headers'>,
	Request,
	Tx,
	FinanceAdministrationFacts,
	Receipt,
	SerializableWriteHandle,
	FinanceAdministrationPlan
>

/** Finance supplies native leaves only; shared owners admit, sequence, drain and retain. */
export function createFinanceSharingAdministration(
	jazz: Jazz,
	retain: (
		userId: string,
		custody: DetachedTransaction<Tx, { write: SerializableWriteHandle }>
	) => void
) {
	const native = createJazzInvitationAuthority(jazz, retain)
	const capability: Capability = {
		...native,
		isRejected: (error) => error instanceof PersistedWriteRejectedError,
		read: async (tx, request, userId) => {
			const proofRows = await tx.all(
				app.accountShareActions.where({
					organizationId: request.workspaceId,
					userId,
					operationId: request.operationId
				})
			)
			const proofs = proofRows.map(({ kind, accountId, subjectId, invitationId }) => ({
				kind,
				accountId,
				subjectId,
				invitationId
			}))

			const [workspace, members, grants, offers, account, offer] = await Promise.all([
				tx.one(app.organizations.where({ id: request.workspaceId })),
				tx.all(app.organizationMembers.where({ organizationId: request.workspaceId })),
				tx.all(app.accountMemberships.where({ organizationId: request.workspaceId })),
				tx.all(
					app.accountShareOffers.where({
						organizationId: request.workspaceId,
						consumedUserId: null,
						revoked: false
					})
				),
				request.kind === 'revokeAccount'
					? tx.one(app.accounts.where({ id: request.accountId }))
					: null,
				request.kind === 'revokeOffer'
					? tx.one(app.accountShareOffers.where({ id: request.invitationId }))
					: null
			])
			const restore = workspace?.restoreOperationId
				? await tx.one(app.restoreOperations.where({ id: workspace.restoreOperationId }))
				: null
			return {
				published:
					!!workspace &&
					(workspace.restoreOperationId === null ||
						(restore?.workspaceId === request.workspaceId && restore.status === 'active')),
				members: members.map(({ id, userId, role, accountAccessMode }) => ({
					id,
					userId,
					role,
					accountAccessMode
				})),
				grants: grants.map(({ id, userId, accountId }) => ({ id, userId, accountId })),
				pendingOffers: offers.map(({ id, inviterMembershipId }) => ({ id, inviterMembershipId })),
				accountMatches: account?.organizationId === request.workspaceId,
				offerMatches: offer?.organizationId === request.workspaceId,
				proofs
			}
		},
		assess: assessFinanceSharingAdministration,
		stage: (tx, plan) => {
			for (const id of plan.grantIds) tx.delete(app.accountMemberships, id)
			for (const id of plan.membershipIds) tx.delete(app.organizationMembers, id)
			for (const id of plan.offerIds) tx.update(app.accountShareOffers, id, { revoked: true })
			for (const action of plan.actions) tx.insert(app.accountShareActions, action)
			return plan.receipt
		}
	}
	return { capability, machine: createWorkspaceAdministrationMachine(capability) }
}
