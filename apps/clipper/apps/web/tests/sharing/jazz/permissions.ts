import { schema } from './schema.js'
import { authPermissions } from 'delightful-local-first/backend/jazz/auth-schema'
const { definePermissions, exists, session, anyOf, allOf, allowedTo } = schema

// Fixture-only collaboration policies. Production Clipper remains private-owner only.
export const permissions = definePermissions({
	...authPermissions,
	publications: { read: false },
	notes: { read: false },
	highlights: { read: false },
	highlightAnchors: { read: false },
	articleImages: { read: false },
	tags: { read: false },
	documentTags: { read: false },
	documentCaptures: { read: false },
	sites: { read: false },
	articles: { read: false },
	epubs: { read: false },
	epubChapters: { read: false },
	epubResources: { read: false },
	storageOperations: { read: false },
	assets: { read: false },
	libraries: {
		read: (library) =>
			anyOf(
				{ ownerId: session.user },
				exists.sharingMembers({ libraryId: library.id, accountId: session.user })
			),
		insert: false,
		update: false,
		delete: false
	},
	libraryDocuments: {
		read: (document) =>
			anyOf(
				exists.libraries({ id: document.libraryId, ownerId: session.user }),
				allowedTo.read(document.sharingGrants)
			),
		insert: false,
		update: false,
		delete: false
	},
	sharingMembers: {
		read: { accountId: session.user },
		insert: false,
		update: false,
		delete: false
	},
	sharingGrants: {
		read: (grant) =>
			allOf(
				{ accountId: session.user },
				exists.sharingMembers({
					id: grant.membershipId,
					libraryId: grant.libraryId,
					accountId: session.user
				}),
				exists.libraryDocuments({ id: grant.documentId, libraryId: grant.libraryId })
			),
		insert: false,
		update: false,
		delete: false
	},
	sharingOffers: { read: false, insert: false, update: false, delete: false },
	sharingRedemptions: { read: false, insert: false, update: false, delete: false }
})
