import { ReadTier, type Db, type Transaction } from 'jazz-tools'
import { createDomainTransaction } from '../../machines/storage/domain-transaction.js'
import { createEpubStorageDomain } from '../../machines/storage/epub-domain.js'
import type { EpubStorageDraft } from '../../epub/storage.js'
import type { EpubArchiveIdentity } from '../../epub/storage.js'
import { epubChapterSchema, epubResourceSchema } from '../../epub/schema.js'
import { assetSchema } from '../../capture/article-schema.js'
import { app } from './jazz.generated.js'
import { documentsQuery } from './queries.js'
import { documentRecord } from './document-record.js'
import { transactionLifecycle, transactionReceipt } from './transaction.js'

/** One selected atomic batch. All upserts contain immutable facts only. */
export function insertPreparedEpub(tx: Pick<Transaction, 'upsert'>, draft: EpubStorageDraft) {
	const { libraryId, operationId, epubId, archiveId, archiveHash, prepared } = draft
	tx.upsert(app.storageOperations, operationId, { libraryId, payloadHash: archiveHash })
	tx.upsert(app.assets, archiveId, {
		libraryId,
		operationId,
		mediaType: 'application/epub+zip',
		payload: draft.archive
	})
	tx.upsert(app.epubs, epubId, {
		libraryId,
		operationId,
		archiveId,
		archiveHash,
		sourceBytes: prepared.sourceBytes,
		metadata: prepared.publication.metadata,
		spine: prepared.publication.chapters,
		preparationVersion: prepared.preparationVersion,
		navigation: prepared.publication.navigation
	})
	for (const { id, chapter } of draft.chapters) {
		const { resources: _resources, ...content } = chapter
		tx.upsert(app.epubChapters, id, { ...content, libraryId, epubId })
	}
	for (const { id, assetId, resource } of draft.assets) {
		tx.upsert(app.assets, assetId, {
			libraryId,
			operationId,
			mediaType: resource.mediaType,
			payload: resource.bytes
		})
		tx.upsert(app.epubResources, id, {
			libraryId,
			epubId,
			assetId,
			path: resource.path,
			mediaType: resource.mediaType,
			byteLength: resource.bytes.byteLength
		})
	}
	tx.upsert(app.libraryDocuments, draft.documentId, { libraryId, epubId })
}

export function createEpubRecords(
	db: Pick<Db, 'one' | 'all' | 'beginTransaction'>,
	libraryId: string,
	isCurrent: () => boolean
) {
	const stage = createDomainTransaction<EpubStorageDraft>(
		(spawn, input) =>
			spawn(
				createEpubStorageDomain({
					read: async (resource, draft) => {
						if (draft.libraryId !== libraryId) throw new Error('EPUB library mismatch')
						const [library, row] = await Promise.all([
							resource.tx.one(app.libraries.where({ id: libraryId }), {
								tier: ReadTier.LocalFirst
							}),
							resource.tx.one(documentsQuery.where({ id: draft.documentId, libraryId }), {
								tier: ReadTier.LocalFirst
							})
						])
						return {
							draft,
							libraryAvailable: library !== null,
							document: row ? documentRecord(row, libraryId) : null
						}
					},
					insert: (resource, draft) => insertPreparedEpub(resource.tx, draft),
					receipt: transactionReceipt
				}),
				{ input }
			),
		transactionLifecycle(db, isCurrent)
	)
	return {
		stage,
		lookup: async (identity: EpubArchiveIdentity) => {
			if (identity.libraryId !== libraryId) throw new Error('EPUB library mismatch')
			const [row, chapters, book] = await Promise.all([
				db.one(documentsQuery.where({ id: identity.documentId, libraryId }), {
					tier: ReadTier.LocalFirst
				}),
				db.all(app.epubChapters.where({ epubId: identity.epubId, libraryId }), {
					tier: ReadTier.LocalFirst
				}),
				db.one(
					app.epubs
						.where({ id: identity.epubId, libraryId })
						.include({ archive: true })
						.requireIncludes(),
					{ tier: ReadTier.LocalFirst }
				)
			])
			if (!row) return null
			const document = documentRecord(row, libraryId)
			if (
				document.epub?.id !== identity.epubId ||
				document.epub.archiveHash !== identity.archiveHash ||
				document.epub.sourceBytes !== identity.sourceBytes
			)
				throw new Error('Invalid exact EPUB relationship')
			const retained = assetSchema.parse(book?.archive)
			const spine = document.epub.spine
			const available = chapters
				.map((chapter) => epubChapterSchema.parse(chapter))
				.sort((a, b) => a.index - b.index)
			if (
				retained.libraryId !== libraryId ||
				retained.mediaType !== 'application/epub+zip' ||
				retained.payload.byteLength !== identity.sourceBytes ||
				available.length !== spine.length ||
				available.some(
					(chapter, index) =>
						chapter.path !== spine[index]?.path ||
						chapter.index !== index ||
						chapter.linear !== spine[index]?.linear ||
						chapter.preparationVersion !== document.epub?.preparationVersion
				)
			)
				throw new Error('Incomplete exact EPUB')
			return document
		},
		chapters: async (epubId: string) => {
			const rows = await db.all(app.epubChapters.where({ libraryId, epubId }), {
				tier: ReadTier.LocalFirst
			})
			return rows.map((row) => epubChapterSchema.parse(row)).sort((a, b) => a.index - b.index)
		},
		resources: async (epubId: string) => {
			const rows = await db.all(
				app.epubResources.where({ libraryId, epubId }).include({ asset: true }).requireIncludes(),
				{ tier: ReadTier.LocalFirst }
			)
			return rows.map((row) => {
				const resource = epubResourceSchema.parse(row)
				if (
					resource.asset.libraryId !== libraryId ||
					resource.asset.mediaType !== resource.mediaType ||
					resource.asset.payload.byteLength !== resource.byteLength
				)
					throw new Error('Invalid EPUB resource relationship')
				return resource
			})
		},
		archive: async (epubId: string) => {
			const row = await db.one(
				app.epubs.where({ id: epubId, libraryId }).include({ archive: true }).requireIncludes(),
				{ tier: ReadTier.LocalFirst }
			)
			if (!row) return null
			const archive = assetSchema.parse(row.archive)
			if (
				archive.libraryId !== libraryId ||
				archive.mediaType !== 'application/epub+zip' ||
				archive.payload.byteLength !== row.sourceBytes
			)
				throw new Error('Invalid EPUB archive relationship')
			return archive
		}
	}
}
