import { z } from 'zod'
import type { OutputFrom } from 'xstate'
import {
	createAuthorityRequestHandler,
	authorityJson
} from 'delightful-local-first/workspace/invitations/http'
import { invitationAuthorityReply } from 'delightful-local-first/backend/jazz/invitation-authority'
import type { Jazz } from 'jazz-tools/backend'
import {
	PersistedWriteRejectedError,
	type SerializableWriteHandle,
	type Transaction
} from 'jazz-tools'
import {
	createJazzInvitationAuthority,
	hashInvitationCode,
	verifyInvitationCode
} from 'delightful-local-first/backend/jazz/invitation-authority'
import {
	createInvitationAuthorityMachine,
	createWorkspaceAdministrationMachine
} from 'delightful-local-first/workspace/invitations/authority-workflow'
import type {
	DetachedTransaction,
	InvitationAuthorityCapability,
	WorkspaceAdministrationCapability
} from 'delightful-local-first/workspace/invitations/authority-contracts'
import { app } from './jazz/jazz.generated.js'

type Tx = Transaction<'serializable'>
type Credentials = Pick<Request, 'url' | 'method' | 'headers'>
type Grant = Readonly<{
	id: string
	libraryId: string
	documentId: string
	accountId: string
	membershipId: string
}>
type Facts = Readonly<{
	library: Readonly<{ id: string; ownerId: string }> | null
	document: Readonly<{ id: string; libraryId: string; sourceUrl: string | null }> | null
	documentId: string
	inviterId: string | null
	grant: Grant | null
	evidenceGrantId: string | null
}>
type Capability = InvitationAuthorityCapability<
	Credentials,
	Tx,
	SerializableWriteHandle,
	'collaborator',
	Facts
>

export function clipperSharingOwner(capability: Capability) {
	return createInvitationAuthorityMachine<
		Credentials,
		Tx,
		SerializableWriteHandle,
		'collaborator',
		Facts
	>(capability)
}

export const codeDigest = hashInvitationCode

/** Native effect/policy binding only. The imported Local First owner sequences
 * admission, snapshot/assessment, staging, commit, confirmation and cancellation. */
export function clipperSharingAuthority(
	jazz: Jazz,
	retain: (
		accountId: string,
		custody: DetachedTransaction<Tx, { write: SerializableWriteHandle }>
	) => void
) {
	const native = createJazzInvitationAuthority(jazz, retain)
	const capability: Capability = {
		admit: native.admit,
		read: async (tx, identity, accountId, purpose) => {
			if (purpose === 'status') {
				const proofs = await tx.all(
					app.sharingRedemptions.where({
						operationId: identity.operationId,
						invitationId: identity.invitationId,
						accountId
					})
				)
				if (proofs.length > 1) return { outcome: 'unavailable' }
				const proof = proofs[0]
				if (!proof)
					return {
						outcome: 'observed',
						records: {
							invitation: null,
							membership: null,
							evidence: null,
							policy: {
								library: null,
								document: null,
								documentId: '',
								inviterId: null,
								grant: null,
								evidenceGrantId: null
							}
						}
					}
				const [library, document, members, grants] = await Promise.all([
					tx.one(app.libraries.where({ id: proof.libraryId })),
					tx.one(app.libraryDocuments.where({ id: proof.documentId })),
					tx.all(app.sharingMembers.where({ libraryId: proof.libraryId, accountId })),
					tx.all(
						app.sharingGrants.where({
							libraryId: proof.libraryId,
							documentId: proof.documentId,
							accountId
						})
					)
				])
				if (members.length > 1 || grants.length > 1) return { outcome: 'unavailable' }
				const member = members[0],
					grant = grants[0]
				return {
					outcome: 'observed',
					records: {
						invitation: null,
						membership: member
							? { id: member.id, workspaceId: member.libraryId, accountId: member.accountId }
							: null,
						evidence: {
							operationId: proof.operationId,
							invitationId: proof.invitationId,
							workspaceId: proof.libraryId,
							accountId: proof.accountId,
							membershipId: proof.membershipId
						},
						policy: {
							library: library ? { id: library.id, ownerId: library.ownerId } : null,
							document: document
								? { id: document.id, libraryId: document.libraryId, sourceUrl: document.sourceUrl }
								: null,
							documentId: proof.documentId,
							inviterId: null,
							grant: grant
								? {
										id: grant.id,
										libraryId: grant.libraryId,
										documentId: grant.documentId,
										accountId: grant.accountId,
										membershipId: grant.membershipId
									}
								: null,
							evidenceGrantId: proof.grantId
						}
					}
				}
			}
			const [offer, evidence] = await Promise.all([
				tx.one(app.sharingOffers.where({ id: identity.invitationId })),
				tx.all(app.sharingRedemptions.where({ operationId: identity.operationId, accountId }))
			])
			if (!offer || evidence.length > 1) return { outcome: 'unavailable' }
			const [library, document, members, grants] = await Promise.all([
				tx.one(app.libraries.where({ id: offer.libraryId })),
				tx.one(app.libraryDocuments.where({ id: offer.documentId })),
				tx.all(app.sharingMembers.where({ libraryId: offer.libraryId, accountId })),
				tx.all(
					app.sharingGrants.where({
						libraryId: offer.libraryId,
						documentId: offer.documentId,
						accountId
					})
				)
			])
			if (members.length > 1 || grants.length > 1) return { outcome: 'unavailable' }
			const member = members[0],
				proof = evidence[0],
				grant = grants[0]
			const allConsumed =
				offer.consumedAccountId !== null &&
				offer.consumedOperationId !== null &&
				offer.consumedMembershipId !== null
			const noneConsumed =
				offer.consumedAccountId === null &&
				offer.consumedOperationId === null &&
				offer.consumedMembershipId === null
			if (!allConsumed && !noneConsumed) return { outcome: 'unavailable' }
			return {
				outcome: 'observed',
				records: {
					invitation: {
						id: offer.id,
						workspaceId: offer.libraryId,
						role: offer.role,
						codeDigest: offer.codeDigest,
						expiresAt: offer.expiresAt,
						revoked: offer.revoked,
						consumed:
							offer.consumedAccountId !== null &&
							offer.consumedOperationId !== null &&
							offer.consumedMembershipId !== null
								? {
										accountId: offer.consumedAccountId,
										operationId: offer.consumedOperationId,
										membershipId: offer.consumedMembershipId
									}
								: null
					},
					membership: member
						? { id: member.id, workspaceId: member.libraryId, accountId: member.accountId }
						: null,
					evidence: proof
						? {
								operationId: proof.operationId,
								invitationId: proof.invitationId,
								workspaceId: proof.libraryId,
								accountId: proof.accountId,
								membershipId: proof.membershipId
							}
						: null,
					policy: {
						library: library ? { id: library.id, ownerId: library.ownerId } : null,
						document: document
							? { id: document.id, libraryId: document.libraryId, sourceUrl: document.sourceUrl }
							: null,
						documentId: offer.documentId,
						inviterId: offer.inviterId,
						grant: grant
							? {
									id: grant.id,
									libraryId: grant.libraryId,
									documentId: grant.documentId,
									accountId: grant.accountId,
									membershipId: grant.membershipId
								}
							: null,
						evidenceGrantId: proof?.grantId ?? null
					}
				}
			}
		},
		assess: (records, accountId) => {
			const facts = records.policy,
				offer = records.invitation
			const workspaceId = offer?.workspaceId ?? records.evidence?.workspaceId
			const scopeMatches =
				workspaceId !== undefined &&
				facts.library?.id === workspaceId &&
				facts.document?.id === facts.documentId &&
				facts.document.libraryId === workspaceId
			const grant = facts.grant
			const accepted =
				scopeMatches &&
				!!grant &&
				grant.libraryId === workspaceId &&
				grant.documentId === facts.documentId &&
				grant.accountId === accountId &&
				grant.membershipId === records.membership?.id &&
				(!records.evidence || grant.id === facts.evidenceGrantId)
			return {
				access: accepted ? 'accepted' : 'missing',
				authority:
					scopeMatches && facts.inviterId !== null && facts.library?.ownerId === facts.inviterId
						? 'allowed'
						: 'denied'
			}
		},
		describe: (records) =>
			records.policy.document
				? {
						scopeId: records.policy.document.id,
						subjectName: records.policy.document.sourceUrl ?? records.policy.document.id
					}
				: null,
		verifyCode: verifyInvitationCode,
		now: () => Date.now(),
		newMembershipId: () => crypto.randomUUID(),
		stage: (tx, plan) => {
			// Execute the membership choice already selected by the shared owner.
			if (plan.membership === 'create')
				tx.insert(
					app.sharingMembers,
					{
						libraryId: plan.workspaceId,
						accountId: plan.accountId
					},
					{ id: plan.membershipId }
				)
			const grant = tx.insert(app.sharingGrants, {
				libraryId: plan.workspaceId,
				documentId: plan.policy.documentId,
				accountId: plan.accountId,
				membershipId: plan.membershipId
			})
			tx.update(app.sharingOffers, plan.invitationId, {
				consumedAccountId: plan.accountId,
				consumedOperationId: plan.operationId,
				consumedMembershipId: plan.membershipId
			})
			tx.insert(app.sharingRedemptions, {
				libraryId: plan.workspaceId,
				documentId: plan.policy.documentId,
				invitationId: plan.invitationId,
				operationId: plan.operationId,
				accountId: plan.accountId,
				membershipId: plan.membershipId,
				grantId: grant.id,
				acceptedAt: plan.acceptedAt
			})
		}
	}
	return { capability, machine: clipperSharingOwner(capability) }
}

/** Fixture-only HTTP binding of the same public transport and native owner as Finance. */
export function clipperSharingHttpHandler(
	jazz: Jazz,
	retain: Parameters<typeof clipperSharingAuthority>[1]
) {
	const binding = clipperSharingAuthority(jazz, retain)
	const schema = z.strictObject({
		kind: z.enum(['review', 'accept']),
		operationId: z.uuid(),
		invitationId: z.uuid(),
		code: z.string().min(1).max(8192)
	})
	return createAuthorityRequestHandler<z.output<typeof schema>, OutputFrom<typeof binding.machine>>(
		{
			parse: (body) => {
				const parsed = schema.safeParse(body)
				return parsed.success ? parsed.data : undefined
			},
			spawn: (spawn, { credentials, request }) =>
				spawn(binding.machine, {
					input: {
						credentials,
						request:
							request.kind === 'review'
								? request
								: {
										operationId: request.operationId,
										invitationId: request.invitationId,
										code: request.code
									}
					}
				}),
			respond: (output) => authorityJson(invitationAuthorityReply(output, retain))
		}
	)
}

type AdministrationRequest = Readonly<{
	operationId: string
	workspaceId: string
	documentId: string
	subjectId: string
	kind: 'revoke' | 'leave'
}>
type AdministrationFacts = Readonly<{
	ownerId: string | null
	documentMatches: boolean
	grants: readonly { id: string }[]
}>
type AdministrationCapability = WorkspaceAdministrationCapability<
	Credentials,
	AdministrationRequest,
	Tx,
	AdministrationFacts,
	{ removed: number },
	SerializableWriteHandle,
	readonly { id: string }[]
>

/** Fixture-only actual Clipper binding of the same public administration composition. */
export function clipperSharingAdministration(
	jazz: Jazz,
	retain: (
		accountId: string,
		custody: DetachedTransaction<Tx, { write: SerializableWriteHandle }>
	) => void
) {
	const native = createJazzInvitationAuthority(jazz, retain)
	const capability: AdministrationCapability = {
		...native,
		isRejected: (error) => error instanceof PersistedWriteRejectedError,
		read: async (tx, request) => {
			const [library, document, grants] = await Promise.all([
				tx.one(app.libraries.where({ id: request.workspaceId })),
				tx.one(app.libraryDocuments.where({ id: request.documentId })),
				tx.all(
					app.sharingGrants.where({
						libraryId: request.workspaceId,
						documentId: request.documentId,
						accountId: request.subjectId
					})
				)
			])
			return {
				ownerId: library?.ownerId ?? null,
				documentMatches: document?.libraryId === request.workspaceId,
				grants: grants.map(({ id }) => ({ id }))
			}
		},
		assess: (facts, request, accountId) =>
			facts.ownerId !== null &&
			facts.documentMatches &&
			(request.kind === 'revoke'
				? facts.ownerId === accountId
				: request.subjectId === accountId && facts.ownerId !== accountId)
				? { outcome: 'eligible', plan: facts.grants }
				: { outcome: 'blocked', reason: 'scopeDenied' },
		stage: (tx, plan) => {
			for (const grant of plan) tx.delete(app.sharingGrants, grant.id)
			return { removed: plan.length }
		}
	}
	return { capability, machine: createWorkspaceAdministrationMachine(capability) }
}
