import { authPermissions } from 'delightful-local-first/backend/jazz/auth-schema'
import type { schema as s } from 'jazz-tools'
import { schema } from './schema.js'
import { preferenceLimits } from '../../reader/preferences.js'
import { epubResourceSchema } from '../../epub/schema.js'

const { definePermissions, exists, session, anyOf, allOf, gte, lte } = schema

const validPreferences = allOf(
	{ readerSize: gte(preferenceLimits.size.minimum) },
	{ readerSize: lte(preferenceLimits.size.maximum) },
	{ readerSpacing: gte(preferenceLimits.spacing.minimum) },
	{ readerSpacing: lte(preferenceLimits.spacing.maximum) },
	{ readerWidth: gte(preferenceLimits.width.minimum) },
	{ readerWidth: lte(preferenceLimits.width.maximum) }
)

const ownerIsMe = { ownerId: session.user }

const isMyLibrary = (libraryId: s.Uuid) =>
	exists.libraries({ id: libraryId, ownerId: session.user })

const articleMatches = (articleId: s.Uuid, libraryId: s.Uuid) =>
	exists.articles({ id: articleId, libraryId })

const ownedArticle = (libraryId: s.Uuid, articleId: s.Uuid) =>
	allOf(isMyLibrary(libraryId), articleMatches(articleId, libraryId))

const assetMatches = (assetId: s.Uuid, libraryId: s.Uuid) =>
	exists.assets({ id: assetId, libraryId })

const storageOperationMatches = (operationId: s.Uuid, libraryId: s.Uuid) =>
	exists.storageOperations({ id: operationId, libraryId })

const libraryDocumentMatches = (documentId: s.Uuid, libraryId: s.Uuid) =>
	exists.libraryDocuments({ id: documentId, libraryId })

const ownedDocument = (libraryId: s.Uuid, documentId: s.Uuid) =>
	allOf(isMyLibrary(libraryId), libraryDocumentMatches(documentId, libraryId))

const ownedHighlight = (highlightId: s.Uuid) =>
	exists.highlights({ id: highlightId, libraryId: session.user })

const validLibraryDocument = (libraryId: s.Uuid, attachmentId: s.Uuid, epubId: s.Uuid) =>
	allOf(
		isMyLibrary(libraryId),
		{ readingProgress: gte(0) },
		{ readingProgress: lte(1) },
		anyOf(
			allOf(
				{ epubId: null },
				anyOf({ attachmentId: null }, articleMatches(attachmentId, libraryId))
			),
			allOf({ attachmentId: null }, exists.epubs({ id: epubId, libraryId }))
		)
	)

const validNoteParent = (libraryId: s.Uuid, documentId: s.Uuid, highlightId: s.Uuid) =>
	allOf(
		ownedDocument(libraryId, documentId),
		anyOf({ highlightId: null }, exists.highlights({ id: highlightId, libraryId, documentId }))
	)

const validSite = (libraryId: s.Uuid, faviconId: s.Uuid) =>
	allOf(isMyLibrary(libraryId), anyOf({ faviconId: null }, assetMatches(faviconId, libraryId)))

export const permissions = definePermissions({
	...authPermissions,
	epubs: {
		read: (book) => isMyLibrary(book.libraryId),
		insert: (book) =>
			allOf(
				isMyLibrary(book.libraryId),
				storageOperationMatches(book.operationId, book.libraryId),
				exists.assets({
					id: book.archiveId,
					libraryId: book.libraryId,
					mediaType: 'application/epub+zip'
				}),
				{ sourceBytes: gte(1) },
				{ sourceBytes: lte(50 * 1024 * 1024) }
			),
		updateIf: (row) => isMyLibrary(row.libraryId),
		updateTo: (_row, old) => ({
			libraryId: old.libraryId,
			operationId: old.operationId,
			archiveId: old.archiveId,
			archiveHash: old.archiveHash,
			sourceBytes: old.sourceBytes,
			metadata: old.metadata,
			spine: old.spine,
			preparationVersion: old.preparationVersion,
			navigation: old.navigation
		}),
		delete: false
	},
	epubChapters: {
		read: (chapter) => isMyLibrary(chapter.libraryId),
		insert: (chapter) =>
			allOf(
				isMyLibrary(chapter.libraryId),
				exists.epubs({ id: chapter.epubId, libraryId: chapter.libraryId }),
				{ index: gte(0) },
				{ index: lte(4999) }
			),
		updateIf: (row) => isMyLibrary(row.libraryId),
		updateTo: (_row, old) => ({
			libraryId: old.libraryId,
			epubId: old.epubId,
			path: old.path,
			index: old.index,
			linear: old.linear,
			html: old.html,
			text: old.text,
			textHash: old.textHash,
			preparationVersion: old.preparationVersion,
			fragments: old.fragments
		}),
		delete: false
	},
	epubResources: {
		read: (resource) => isMyLibrary(resource.libraryId),
		insert: (resource) =>
			allOf(
				isMyLibrary(resource.libraryId),
				exists.epubs({ id: resource.epubId, libraryId: resource.libraryId }),
				anyOf(
					...epubResourceSchema.shape.mediaType.options.map((mediaType) =>
						allOf(
							{ mediaType },
							exists.assets({ id: resource.assetId, libraryId: resource.libraryId, mediaType })
						)
					)
				),
				{ byteLength: gte(0) },
				{ byteLength: lte(20 * 1024 * 1024) }
			),
		updateIf: (row) => isMyLibrary(row.libraryId),
		updateTo: (_row, old) => ({
			libraryId: old.libraryId,
			epubId: old.epubId,
			assetId: old.assetId,
			path: old.path,
			mediaType: old.mediaType,
			byteLength: old.byteLength
		}),
		delete: false
	},
	articleImages: {
		read: (articleImage) => isMyLibrary(articleImage.libraryId),
		insert: (articleImage) =>
			allOf(
				ownedArticle(articleImage.libraryId, articleImage.articleId),
				{ status: 'pending' },
				{ assetId: null }
			),
		updateIf: (articleImage) =>
			allOf(
				isMyLibrary(articleImage.libraryId),
				anyOf({ status: 'pending' }, { status: 'failed' })
			),
		updateTo: (articleImage) =>
			allOf(
				ownedArticle(articleImage.libraryId, articleImage.articleId),
				anyOf(
					{ status: 'failed', assetId: null },
					allOf({ status: 'ready' }, assetMatches(articleImage.assetId, articleImage.libraryId))
				)
			),
		delete: false
	},
	articles: {
		read: (article) => isMyLibrary(article.libraryId),
		insert: (article) =>
			allOf(
				isMyLibrary(article.libraryId),
				storageOperationMatches(article.operationId, article.libraryId),
				anyOf({ siteId: null }, article.site.where({ libraryId: article.libraryId }))
			),
		update: false,
		delete: false
	},
	assets: {
		read: (asset) => isMyLibrary(asset.libraryId),
		insert: (asset) =>
			allOf(
				isMyLibrary(asset.libraryId),
				storageOperationMatches(asset.operationId, asset.libraryId)
			),
		updateIf: (row) =>
			allOf(
				isMyLibrary(row.libraryId),
				exists.epubs({ libraryId: row.libraryId, operationId: row.operationId })
			),
		updateTo: (_row, old) => ({
			libraryId: old.libraryId,
			operationId: old.operationId,
			mediaType: old.mediaType,
			payload: old.payload
		}),
		delete: false
	},
	documentCaptures: {
		read: (documentCapture) => isMyLibrary(documentCapture.libraryId),
		insert: (documentCapture) =>
			ownedDocument(documentCapture.libraryId, documentCapture.documentId),
		updateIf: (documentCapture) => isMyLibrary(documentCapture.libraryId),
		updateTo: (documentCapture) =>
			ownedDocument(documentCapture.libraryId, documentCapture.documentId),
		delete: false
	},
	highlightAnchors: {
		read: (highlightAnchor) => ownedHighlight(highlightAnchor.highlightId),
		insert: (anchor) =>
			allOf(
				ownedHighlight(anchor.highlightId),
				anyOf(
					{ chapterId: null, epubId: null, documentId: null },
					allOf(
						exists.highlights({
							id: anchor.highlightId,
							documentId: anchor.documentId,
							libraryId: session.user
						}),
						exists.libraryDocuments({
							id: anchor.documentId,
							epubId: anchor.epubId,
							libraryId: session.user
						}),
						exists.epubChapters({
							id: anchor.chapterId,
							epubId: anchor.epubId,
							libraryId: session.user
						})
					)
				)
			),
		update: false,
		delete: false
	},
	highlights: {
		read: (highlight) => isMyLibrary(highlight.libraryId),
		insert: (highlight) => ownedDocument(highlight.libraryId, highlight.documentId),
		update: (highlight) => ownedDocument(highlight.libraryId, highlight.documentId),
		delete: (highlight) => ownedDocument(highlight.libraryId, highlight.documentId)
	},
	libraries: {
		read: ownerIsMe,
		insert: allOf(
			{ id: session.user, ownerId: session.user, bootstrapVersion: '1' },
			validPreferences
		),
		update: allOf(
			{ id: session.user, ownerId: session.user, bootstrapVersion: '1' },
			validPreferences
		),
		delete: false
	},
	libraryDocuments: {
		read: (libraryDocument) => isMyLibrary(libraryDocument.libraryId),
		insert: (libraryDocument) =>
			validLibraryDocument(
				libraryDocument.libraryId,
				libraryDocument.attachmentId,
				libraryDocument.epubId
			),
		updateIf: (libraryDocument) => isMyLibrary(libraryDocument.libraryId),
		updateTo: (libraryDocument) =>
			validLibraryDocument(
				libraryDocument.libraryId,
				libraryDocument.attachmentId,
				libraryDocument.epubId
			),
		delete: false
	},
	notes: {
		read: (note) => isMyLibrary(note.libraryId),
		insert: (note) => validNoteParent(note.libraryId, note.documentId, note.highlightId),
		update: (note) => validNoteParent(note.libraryId, note.documentId, note.highlightId),
		delete: (note) => validNoteParent(note.libraryId, note.documentId, note.highlightId)
	},
	publications: {
		read: (publicationLink) => isMyLibrary(publicationLink.libraryId),
		insert: false,
		update: false,
		delete: false
	},
	sites: {
		read: (site) => isMyLibrary(site.libraryId),
		insert: (site) => validSite(site.libraryId, site.faviconId),
		updateIf: (site) => isMyLibrary(site.libraryId),
		updateTo: (site) => validSite(site.libraryId, site.faviconId),
		delete: false
	},
	storageOperations: {
		read: (storageOperation) => isMyLibrary(storageOperation.libraryId),
		insert: (storageOperation) => isMyLibrary(storageOperation.libraryId),
		updateIf: (row) =>
			allOf(
				isMyLibrary(row.libraryId),
				exists.epubs({ libraryId: row.libraryId, operationId: row.id })
			),
		updateTo: (_row, old) => ({ libraryId: old.libraryId, payloadHash: old.payloadHash }),
		delete: false
	},
	tags: {
		read: (tag) => isMyLibrary(tag.libraryId),
		insert: (tag) => isMyLibrary(tag.libraryId),
		updateIf: (tag) => isMyLibrary(tag.libraryId),
		updateTo: (tag) =>
			allOf(isMyLibrary(tag.libraryId), exists.tags({ id: tag.id, libraryId: tag.libraryId })),
		delete: (tag) => isMyLibrary(tag.libraryId)
	},
	documentTags: {
		read: (membership) => isMyLibrary(membership.libraryId),
		insert: (membership) =>
			allOf(
				ownedDocument(membership.libraryId, membership.documentId),
				exists.tags({ id: membership.tagId, libraryId: membership.libraryId }),
				anyOf(
					{ assigned: false },
					exists.tags({ id: membership.tagId, libraryId: membership.libraryId, archivedAt: null })
				)
			),
		updateIf: (membership) => isMyLibrary(membership.libraryId),
		updateTo: (membership) =>
			allOf(
				ownedDocument(membership.libraryId, membership.documentId),
				exists.tags({ id: membership.tagId, libraryId: membership.libraryId }),
				anyOf(
					{ assigned: false },
					exists.tags({ id: membership.tagId, libraryId: membership.libraryId, archivedAt: null })
				)
			),
		delete: (membership) => isMyLibrary(membership.libraryId)
	}
})
