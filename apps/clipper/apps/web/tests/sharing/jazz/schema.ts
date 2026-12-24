import { schema as s } from 'jazz-tools'
import { schema as clipper } from '../../../src/lib/backend/jazz/schema.js'

// Fixture only. Keep Clipper's actual tables/relations, with isolated future
// membership/offer records. This schema is never deployed by the application.
export const schema = s.defineSchema({
	...clipper.tables,
	libraryDocuments: s.table(clipper.tables.libraryDocuments.columns, {
		...clipper.tables.libraryDocuments.relations,
		sharingGrants: s.reverse('sharingGrants', 'document')
	}),
	sharingMembers: s.table(
		{ libraryId: s.uuid(), accountId: s.uuid() },
		{ library: s.rel('libraries', 'libraryId') }
	),
	sharingGrants: s.table(
		{ libraryId: s.uuid(), documentId: s.uuid(), accountId: s.uuid(), membershipId: s.uuid() },
		{
			library: s.rel('libraries', 'libraryId'),
			document: s.rel('libraryDocuments', 'documentId'),
			membership: s.rel('sharingMembers', 'membershipId')
		}
	),
	sharingOffers: s.table(
		{
			libraryId: s.uuid(),
			documentId: s.uuid(),
			inviterId: s.uuid(),
			codeDigest: s.string(),
			role: s.enum('collaborator'),
			expiresAt: s.float().optional(),
			revoked: s.boolean(),
			consumedAccountId: s.uuid().optional(),
			consumedOperationId: s.string().optional(),
			consumedMembershipId: s.uuid().optional()
		},
		{ library: s.rel('libraries', 'libraryId'), document: s.rel('libraryDocuments', 'documentId') }
	),
	sharingRedemptions: s.table(
		{
			libraryId: s.uuid(),
			documentId: s.uuid(),
			invitationId: s.uuid(),
			accountId: s.uuid(),
			operationId: s.string(),
			membershipId: s.uuid(),
			grantId: s.uuid(),
			acceptedAt: s.float()
		},
		{ library: s.rel('libraries', 'libraryId'), offer: s.rel('sharingOffers', 'invitationId') }
	)
})
