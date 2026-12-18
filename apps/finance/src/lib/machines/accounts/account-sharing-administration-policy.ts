import { required } from '../../domain/required.js'
import { canManageSharing } from '../../domain/organization-permissions.js'
import { initialTransition, setup, types } from 'xstate'
import type { InsertOf, RowOf } from 'jazz-tools'
import type { WorkspaceAdministrationAssessment } from 'delightful-local-first/workspace/invitations/authority-contracts'
import type { app, OrganizationMember } from '../../queries.js'
import {
	assessAccountAvailability,
	type AccountAvailabilityFacts,
	type AccountAvailabilityPlan
} from './account-availability-policy.js'
import type {
	FinanceSharingAdministrationReceipt,
	FinanceSharingAdministrationRequest
} from '../../validation/account-sharing.js'

type Request = FinanceSharingAdministrationRequest
type Proof = Pick<
	RowOf<typeof app.accountShareActions>,
	'kind' | 'accountId' | 'subjectId' | 'invitationId' | 'bundle'
>
export type FinanceAdministrationFacts = {
	published: boolean
	members: Pick<OrganizationMember, 'id' | 'userId' | 'role' | 'accountAccessMode'>[]
	grants: Pick<RowOf<typeof app.accountMemberships>, 'id' | 'userId' | 'accountId'>[]
	pendingOffers: Pick<RowOf<typeof app.accountShareOffers>, 'id' | 'inviterMembershipId'>[]
	accountMatches: boolean
	accountActive: boolean
	availability: AccountAvailabilityFacts | null
	offerMatches: boolean
	proofs: Proof[]
}
export type FinanceAdministrationPlan = Readonly<{
	availabilityPlans: readonly AccountAvailabilityPlan[]
	offers: readonly { id: string; values: InsertOf<typeof app.accountShareOffers> }[]
	grantIds: readonly string[]
	membershipIds: readonly string[]
	offerIds: readonly string[]
	actions: readonly InsertOf<typeof app.accountShareActions>[]
	receipt: FinanceSharingAdministrationReceipt
}>
export type FinanceOfferPreparation = Readonly<{
	invitationId: string
	code: string
	digest: string
	expiresAt: number
}>
type Input = {
	facts: FinanceAdministrationFacts
	request: Request
	userId: string
	preparation: FinanceOfferPreparation | undefined
}
type Context = Input & {
	result:
		| WorkspaceAdministrationAssessment<
				FinanceAdministrationPlan,
				FinanceSharingAdministrationReceipt
		  >
		| undefined
}

function emptyPlan(outcome: 'applied' | 'unresolved'): FinanceAdministrationPlan {
	return {
		availabilityPlans: [],
		offers: [],
		grantIds: [],
		membershipIds: [],
		offerIds: [],
		actions: [],
		receipt: { outcome }
	}
}
function sameIntent(proof: Proof, request: Request) {
	if (request.kind === 'status') return true
	if (request.kind === 'issueOffer')
		return (
			proof.kind === request.kind &&
			proof.accountId === request.accountId &&
			proof.bundle === request.bundle
		)
	return (
		proof.kind === request.kind &&
		proof.accountId === ('accountId' in request ? request.accountId : null) &&
		proof.subjectId === ('subjectId' in request ? request.subjectId : null) &&
		proof.invitationId === ('invitationId' in request ? request.invitationId : null)
	)
}
function member(context: Context, userId: string) {
	const members = context.facts.members.filter((row) => row.userId === userId)
	return members.length === 1 ? members[0] : undefined
}
function subjectId(context: Context) {
	return 'subjectId' in context.request ? context.request.subjectId : context.userId
}
function invitationIdForAction(request: Request, preparation: FinanceOfferPreparation | undefined) {
	if (request.kind === 'revokeOffer') return request.invitationId
	if (request.kind === 'issueOffer') return required(preparation).invitationId
	return null
}
function action(context: Context): InsertOf<typeof app.accountShareActions> {
	const request = context.request
	if (request.kind === 'status') throw new Error('A status lookup cannot create evidence')
	return {
		organizationId: request.workspaceId,
		userId: context.userId,
		operationId: request.operationId,
		kind: request.kind,
		accountId:
			request.kind === 'revokeAccount' || request.kind === 'issueOffer' ? request.accountId : null,
		bundle: request.kind === 'issueOffer' ? request.bundle : null,
		subjectId: 'subjectId' in request ? request.subjectId : null,
		invitationId: invitationIdForAction(request, context.preparation)
	}
}

/** Effect-free policy chart. Meaningful action/ownership decisions are explicit;
 * its single output is the only write plan the shared domain owner will stage. */
export const financeSharingAdministrationPolicy = setup({
	schemas: {
		input: types<Input>(),
		context: types<Context>(),
		output:
			types<
				WorkspaceAdministrationAssessment<
					FinanceAdministrationPlan,
					FinanceSharingAdministrationReceipt
				>
			>()
	}
}).createMachine({
	id: 'finance-sharing-administration-policy',
	context: ({ input }) => ({ ...input, result: undefined }),
	initial: 'checkingEvidence',
	output: ({ context }) => required(context.result),
	states: {
		checkingEvidence: {
			type: 'choice',
			choice: ({ context }) => {
				if (context.facts.proofs.length > 1) return { target: 'denied' }
				if (context.facts.proofs[0]) return { target: 'matchingIntent' }
				return context.request.kind === 'status'
					? { target: 'unresolved' }
					: { target: 'checkingWorkspace' }
			}
		},
		matchingIntent: {
			type: 'choice',
			choice: ({ context }) =>
				sameIntent(required(context.facts.proofs[0]), context.request)
					? { target: 'alreadyApplied' }
					: { target: 'denied' }
		},
		checkingWorkspace: {
			type: 'choice',
			choice: ({ context }) =>
				context.facts.published ? { target: 'checkingMembership' } : { target: 'denied' }
		},
		checkingMembership: {
			type: 'choice',
			choice: ({ context }) =>
				member(context, context.userId) ? { target: 'choosingAction' } : { target: 'denied' }
		},
		choosingAction: {
			type: 'choice',
			choice: ({ context }) =>
				context.request.kind === 'leaveWorkspace'
					? { target: 'checkingLastOwner' }
					: { target: 'checkingOwner' }
		},
		checkingOwner: {
			type: 'choice',
			choice: ({ context }) =>
				canManageSharing(member(context, context.userId))
					? { target: 'choosingOwnerAction' }
					: { target: 'denied' }
		},
		choosingOwnerAction: {
			type: 'choice',
			choice: ({ context }) => {
				if (context.request.kind === 'issueOffer') return { target: 'checkingIssuanceScope' }
				if (context.request.kind === 'revokeOffer') return { target: 'checkingOfferScope' }
				if (context.request.kind === 'removeMember') return { target: 'checkingSubject' }
				return { target: 'checkingAccountScope' }
			}
		},
		checkingIssuanceScope: {
			type: 'choice',
			choice: ({ context }) =>
				context.facts.accountMatches &&
				context.facts.accountActive &&
				context.facts.availability !== null &&
				context.preparation !== undefined
					? { target: 'planningIssuance' }
					: { target: 'denied' }
		},
		planningIssuance: {
			always: ({ context }) => {
				const request = context.request
				if (request.kind !== 'issueOffer') throw new Error('Expected offer issuance')
				const availability = assessAccountAvailability(
					required(context.facts.availability ?? undefined)
				)
				if (availability.outcome !== 'ready') return { target: 'denied' }
				const preparation = required(context.preparation)
				const inviter = required(member(context, context.userId))
				return {
					target: 'issuancePlanned',
					context: {
						result: {
							outcome: 'eligible',
							plan: {
								...emptyPlan('applied'),
								availabilityPlans: availability.additions,
								offers: [
									{
										id: preparation.invitationId,
										values: {
											organizationId: request.workspaceId,
											accountId: request.accountId,
											inviterId: context.userId,
											inviterMembershipId: inviter.id,
											bundle: request.bundle,
											codeDigest: preparation.digest,
											expiresAt: new Date(preparation.expiresAt),
											revoked: false
										}
									}
								],
								actions: [action(context)],
								receipt: {
									outcome: 'issued',
									invitationId: preparation.invitationId,
									code: preparation.code,
									expiresAt: preparation.expiresAt
								}
							}
						}
					}
				}
			}
		},
		issuancePlanned: { type: 'final' },
		checkingSubject: {
			type: 'choice',
			choice: ({ context }) =>
				member(context, subjectId(context)) ? { target: 'checkingLastOwner' } : { target: 'denied' }
		},
		checkingLastOwner: {
			type: 'choice',
			choice: ({ context }) => {
				const target = member(context, subjectId(context))
				return target &&
					(target.role !== 'owner' ||
						context.facts.members.some(
							(row) => row.role === 'owner' && row.userId !== target.userId
						))
					? { target: 'planningMembershipRemoval' }
					: { target: 'denied' }
			}
		},
		checkingAccountScope: {
			type: 'choice',
			choice: ({ context }) => {
				const target = member(context, subjectId(context))
				return context.request.kind === 'revokeAccount' &&
					context.facts.accountMatches &&
					target?.role === 'member' &&
					target.accountAccessMode === 'selected'
					? { target: 'planningScopeRevocation' }
					: { target: 'denied' }
			}
		},
		checkingOfferScope: {
			type: 'choice',
			choice: ({ context }) =>
				context.facts.offerMatches ? { target: 'planningOfferRevocation' } : { target: 'denied' }
		},
		planningScopeRevocation: {
			type: 'final',
			entry: ({ context }) => {
				const request = context.request
				if (request.kind !== 'revokeAccount') throw new Error('Expected scope revocation')
				return {
					context: {
						result: {
							outcome: 'eligible',
							plan: {
								...emptyPlan('applied'),
								grantIds: context.facts.grants
									.filter(
										(row) => row.userId === request.subjectId && row.accountId === request.accountId
									)
									.map((row) => row.id),
								actions: [action(context)]
							}
						}
					}
				}
			}
		},
		planningMembershipRemoval: {
			type: 'final',
			entry: ({ context }) => {
				const userId = subjectId(context)
				const membership = required(member(context, userId))
				return {
					context: {
						result: {
							outcome: 'eligible',
							plan: {
								...emptyPlan('applied'),
								grantIds: context.facts.grants
									.filter((row) => row.userId === userId)
									.map((row) => row.id),
								membershipIds: [membership.id],
								offerIds: context.facts.pendingOffers
									.filter((row) => row.inviterMembershipId === membership.id)
									.map((row) => row.id),
								actions: [action(context)]
							}
						}
					}
				}
			}
		},
		planningOfferRevocation: {
			type: 'final',
			entry: ({ context }) => {
				if (context.request.kind !== 'revokeOffer') throw new Error('Expected offer revocation')
				return {
					context: {
						result: {
							outcome: 'eligible',
							plan: {
								...emptyPlan('applied'),
								offerIds: [context.request.invitationId],
								actions: [action(context)]
							}
						}
					}
				}
			}
		},
		alreadyApplied: {
			type: 'final',
			entry: () => ({
				context: { result: { outcome: 'observed', receipt: { outcome: 'applied' } } }
			})
		},
		unresolved: {
			type: 'final',
			entry: () => ({
				context: { result: { outcome: 'observed', receipt: { outcome: 'unresolved' } } }
			})
		},
		denied: {
			type: 'final',
			entry: () => ({ context: { result: { outcome: 'blocked', reason: 'administrationDenied' } } })
		}
	}
})

export function assessFinanceSharingAdministration(
	facts: FinanceAdministrationFacts,
	request: Request,
	userId: string,
	preparation: FinanceOfferPreparation | undefined
) {
	return required(
		initialTransition(financeSharingAdministrationPolicy, {
			facts,
			request,
			userId,
			preparation
		})[0].output
	)
}
