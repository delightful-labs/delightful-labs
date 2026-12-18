import { schema as s } from 'jazz-tools'
import { accountSharingBundleSchema } from '../validation/accounts.js'

const bundles = accountSharingBundleSchema.enum

/** Private backend records; they confer no access until the shared owner commits acceptance. */
export const accountSharingSchema = {
	accountShareActions: s.table(
		{
			organizationId: s.uuid(),
			userId: s.uuid(),
			operationId: s.string(),
			kind: s.enum('revokeAccount', 'leaveWorkspace', 'removeMember', 'revokeOffer', 'issueOffer'),
			bundle: s.enum(bundles.collaborator, bundles.collaboratorWithSettings).optional(),
			accountId: s.uuid().optional(),
			subjectId: s.uuid().optional(),
			invitationId: s.uuid().optional()
		},
		{ organization: s.rel('organizations', 'organizationId') }
	),
	accountShareOffers: s.table(
		{
			organizationId: s.uuid(),
			accountId: s.uuid(),
			inviterId: s.uuid(),
			inviterMembershipId: s.uuid(),
			bundle: s.enum(bundles.collaborator, bundles.collaboratorWithSettings),
			codeDigest: s.string(),
			expiresAt: s.timestamp(),
			revoked: s.boolean(),
			consumedUserId: s.uuid().optional(),
			consumedOperationId: s.string().optional(),
			consumedMembershipId: s.uuid().optional()
		},
		{
			organization: s.rel('organizations', 'organizationId'),
			account: s.rel('accounts', 'accountId'),
			inviterMembership: s.rel('organizationMembers', 'inviterMembershipId')
		}
	),
	accountShareRedemptions: s.table(
		{
			organizationId: s.uuid(),
			accountId: s.uuid(),
			invitationId: s.uuid(),
			userId: s.uuid(),
			operationId: s.string(),
			membershipId: s.uuid(),
			grantId: s.uuid(),
			acceptedAt: s.timestamp()
		},
		{
			organization: s.rel('organizations', 'organizationId'),
			account: s.rel('accounts', 'accountId'),
			offer: s.rel('accountShareOffers', 'invitationId'),
			membership: s.rel('organizationMembers', 'membershipId'),
			grant: s.rel('accountMemberships', 'grantId')
		}
	)
}
