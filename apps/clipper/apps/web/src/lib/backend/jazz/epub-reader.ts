import { ReadTier, type Db } from 'jazz-tools'
import { archivePathSchema, defaultLimits } from 'delightful-epub/contracts'
import {
	readerBookSchema,
	bookResourcePathsSchema,
	type BookReaderCapability
} from '../../epub/reader-contracts.js'
import { epubChapterSchema, epubResourceSchema } from '../../epub/schema.js'
import { documentRecord } from './document-record.js'
import { documentsQuery } from './queries.js'
import { app } from './jazz.generated.js'

/** Scoped, selected reads only. Target order and result delivery belong to the reader chart. */
export function createBookReaderCapability(
	db: Pick<Db, 'one' | 'all'>,
	libraryId: string,
	isCurrent: () => boolean,
	observeConnection: BookReaderCapability['observeConnection']
): BookReaderCapability {
	return {
		isCurrent,
		...(observeConnection ? { observeConnection } : {}),
		document: async (id, signal) => {
			signal.throwIfAborted()
			const row = await db.one(documentsQuery.where({ id, libraryId }), {
				tier: ReadTier.LocalFirst,
				firstLoadRemoteWaitMs: 5000
			})
			signal.throwIfAborted()
			if (!row) return null
			const document = documentRecord(row, libraryId)
			return document.epub ? readerBookSchema.parse(document) : null
		},
		chapter: async (book, input, signal) => {
			const path = archivePathSchema.parse(input)
			signal.throwIfAborted()
			const row = await db.one(app.epubChapters.where({ libraryId, epubId: book.epub.id, path }), {
				tier: ReadTier.LocalFirst
			})
			signal.throwIfAborted()
			if (!row) return null
			const chapter = epubChapterSchema.parse(row)
			const reference = book.epub.spine.find((entry) => entry.path === path)
			if (
				!reference ||
				chapter.libraryId !== libraryId ||
				chapter.epubId !== book.epub.id ||
				chapter.index !== reference.index ||
				chapter.linear !== reference.linear ||
				chapter.preparationVersion !== book.epub.preparationVersion
			)
				throw new Error('Invalid EPUB chapter relationship')
			return chapter
		},
		resources: async (book, input, signal) => {
			const paths = [...new Set(bookResourcePathsSchema.parse(input))]
			signal.throwIfAborted()
			if (!paths.length) return []
			const rows = await db.all(
				app.epubResources
					.where({ libraryId, epubId: book.epub.id, path: { in: paths } })
					.include({ asset: true })
					.requireIncludes(),
				{ tier: ReadTier.LocalFirst }
			)
			signal.throwIfAborted()
			const resources = rows.map((row) => epubResourceSchema.parse(row))
			const byPath = new Map(resources.map((resource) => [resource.path, resource]))
			if (byPath.size !== resources.length) throw new Error('Duplicate EPUB resource')
			if (paths.some((path) => !byPath.has(path))) return null
			let total = 0
			return paths.map((path) => {
				const resource = byPath.get(path)
				if (
					!resource ||
					resource.libraryId !== libraryId ||
					resource.epubId !== book.epub.id ||
					resource.asset.libraryId !== libraryId ||
					resource.asset.mediaType !== resource.mediaType ||
					resource.asset.payload.byteLength !== resource.byteLength ||
					resource.byteLength > defaultLimits.resourceBytes
				)
					throw new Error('Invalid EPUB resource relationship')
				total += resource.byteLength
				if (total > defaultLimits.expandedBytes) throw new Error('EPUB chapter resource limit')
				return {
					path,
					mediaType: resource.mediaType,
					bytes: new Uint8Array(resource.asset.payload)
				}
			})
		}
	}
}
