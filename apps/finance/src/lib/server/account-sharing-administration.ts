import { jazzRequestAuthority } from 'delightful-local-first/backend/jazz/hosted-client'
import { relatedRead, settledReads } from 'delightful-local-first/transactions/snapshot'
import { PersistedWriteRejectedError } from 'jazz-tools'
import type { SerializableWriteHandle, Transaction } from 'jazz-tools'
import type { Jazz } from 'jazz-tools/backend'
import {
	createJazzInvitationAuthority,
	createInvitationCode
} from 'delightful-local-first/backend/jazz/invitation-authority'
import { createWorkspaceAdministrationMachine } from 'delightful-local-first/workspace/invitations/authority-workflow'
import type {
	DetachedTransaction,
	WorkspaceAdministrationCapability
} from 'delightful-local-first/workspace/invitations/authority-contracts'
import { readAccountAvailability, stageAccountAvailability } from './account-availability.js'
import type {
	FinanceSharingAdministrationReceipt,
	FinanceSharingAdministrationRequest
} from '../validation/account-sharing.js'
import {
	assessFinanceSharingAdministration,
	type FinanceAdministrationFacts,
	type FinanceAdministrationPlan,
	type FinanceOfferPreparation
} from '../machines/accounts/account-sharing-administration-policy.js'
import { isWorkspaceAvailableForSharing } from '../domain/account-sharing-policy.js'
import { app } from '../queries.js'

type Request = FinanceSharingAdministrationRequest
type Tx = Transaction<'serializable'>
type Receipt = FinanceSharingAdministrationReceipt
type Capability = WorkspaceAdministrationCapability<
	Pick<globalThis.Request, 'url' | 'method' | 'headers'>,
	Request,
	Tx,
	FinanceAdministrationFacts,
	Receipt,
	SerializableWriteHandle,
	FinanceAdministrationPlan,
	FinanceOfferPreparation
>

/** Finance supplies native leaves only; shared owners admit, sequence, drain and retain. */
export function createFinanceSharingAdministration(
	jazz: Jazz,
	retain: (
		userId: string,
		custody: DetachedTransaction<Tx, { write: SerializableWriteHandle }>
	) => void
) {
	const native = createJazzInvitationAuthority(jazzRequestAuthority(jazz), retain, {
		deviceAccounts: true
	})
	const capability: Capability = {
		...native,
		preparation: {
			required: (request) => request.kind === 'issueOffer',
			generate: () => {
				const secret = createInvitationCode()
				return {
					invitationId: crypto.randomUUID(),
					code: secret.code,
					digest: secret.digest,
					expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000
				}
			}
		},
		isRejected: (error) => error instanceof PersistedWriteRejectedError,
		read: async (tx, request, userId) => {
			const proofRows = await tx.all(
				app.accountShareActions.where({
					organizationId: request.workspaceId,
					userId,
					operationId: request.operationId
				})
			)
			const proofs = proofRows.map(({ kind, accountId, subjectId, invitationId, bundle }) => ({
				kind,
				accountId,
				subjectId,
				invitationId,
				bundle
			}))

			const [workspace, members, grants, offers, account, offer, availability] = await settledReads(
				[
					relatedRead(() => tx.one(app.organizations.where({ id: request.workspaceId }))),
					relatedRead(() =>
						tx.all(app.organizationMembers.where({ organizationId: request.workspaceId }))
					),
					relatedRead(() =>
						tx.all(app.accountMemberships.where({ organizationId: request.workspaceId }))
					),
					relatedRead(() =>
						tx.all(
							app.accountShareOffers.where({
								organizationId: request.workspaceId,
								consumedUserId: null,
								revoked: false
							})
						)
					),
					relatedRead(() =>
						request.kind === 'revokeAccount' || request.kind === 'issueOffer'
							? tx.one(app.accounts.where({ id: request.accountId }))
							: null
					),
					relatedRead(() =>
						request.kind === 'revokeOffer'
							? tx.one(app.accountShareOffers.where({ id: request.invitationId }))
							: null
					),
					relatedRead(() =>
						request.kind === 'issueOffer'
							? readAccountAvailability(tx, request.workspaceId, request.accountId)
							: null
					)
				]
			)
			const restore = workspace?.restoreOperationId
				? await tx.one(app.restoreOperations.where({ id: workspace.restoreOperationId }))
				: null
			return {
				published: isWorkspaceAvailableForSharing(workspace, restore),
				members: members.map(({ id, userId, role, accountAccessMode }) => ({
					id,
					userId,
					role,
					accountAccessMode
				})),
				grants: grants.map(({ id, userId, accountId }) => ({ id, userId, accountId })),
				pendingOffers: offers.map(({ id, inviterMembershipId }) => ({ id, inviterMembershipId })),
				accountMatches: account?.organizationId === request.workspaceId,
				accountActive: account?.archivedAt === null,
				availability,
				offerMatches: offer?.organizationId === request.workspaceId,
				proofs
			}
		},
		assess: assessFinanceSharingAdministration,
		stage: (tx, plan) => {
			for (const availability of plan.availabilityPlans) stageAccountAvailability(tx, availability)
			for (const offer of plan.offers)
				tx.insert(app.accountShareOffers, offer.values, { id: offer.id })
			for (const id of plan.grantIds) tx.delete(app.accountMemberships, id)
			for (const id of plan.membershipIds) tx.delete(app.organizationMembers, id)
			for (const id of plan.offerIds) tx.update(app.accountShareOffers, id, { revoked: true })
			for (const action of plan.actions) tx.insert(app.accountShareActions, action)
			return plan.receipt
		}
	}
	return { capability, machine: createWorkspaceAdministrationMachine(capability) }
}
