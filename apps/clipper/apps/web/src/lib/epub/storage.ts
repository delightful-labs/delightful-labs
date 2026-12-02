import { preparedBookSchema, defaultLimits, type PreparedBook } from 'delightful-epub/contracts'
import { lowercaseUuidSchema } from '../validation/values.js'
import { scopedId } from '../capture/scoped-id.js'
import { archiveHashSchema } from './schema.js'

/** The lookup and selected storage batch share the already-qualified ID namespace. */
export async function identifyEpubArchive(library: string, archive: Uint8Array<ArrayBuffer>) {
	const libraryId = lowercaseUuidSchema.parse(library)
	if (!archive.byteLength || archive.byteLength > defaultLimits.archiveBytes)
		throw new Error('Invalid original archive')
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', archive))
	const archiveHash = archiveHashSchema.parse(
		[...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
	)
	const [documentId, epubId] = await Promise.all([
		scopedId(['clipper.epub.document.1', libraryId, archiveHash, '']),
		scopedId(['clipper.epub.book.1', libraryId, archiveHash, ''])
	])
	return { libraryId, archiveHash, documentId, epubId, sourceBytes: archive.byteLength }
}
export type EpubArchiveIdentity = Awaited<ReturnType<typeof identifyEpubArchive>>

/** Selected CPU preparation; no database handles or mutations. */
export async function prepareEpubStorage(
	library: string,
	archive: Uint8Array<ArrayBuffer>,
	input: PreparedBook
) {
	const libraryId = lowercaseUuidSchema.parse(library)
	const prepared = preparedBookSchema.parse(input)
	if (
		!archive.byteLength ||
		archive.byteLength !== prepared.sourceBytes ||
		archive.byteLength > defaultLimits.archiveBytes
	)
		throw new Error('Invalid original archive')
	const chapterPaths = new Set(prepared.chapters.map((chapter) => chapter.path))
	const resources = new Map(prepared.resources.map((resource) => [resource.path, resource]))
	if (
		chapterPaths.size !== prepared.chapters.length ||
		resources.size !== prepared.resources.length ||
		prepared.chapters.length !== prepared.publication.chapters.length
	)
		throw new Error('Invalid prepared publication')
	for (const [index, chapter] of prepared.chapters.entries()) {
		const reference = prepared.publication.chapters[index]
		if (
			!reference ||
			reference.path !== chapter.path ||
			reference.index !== chapter.index ||
			reference.linear !== chapter.linear ||
			chapter.index !== index ||
			chapter.text.length > defaultLimits.chapterTextUnits
		)
			throw new Error('Invalid prepared chapter')
		for (const resource of chapter.resources)
			if (resources.get(resource.path)?.mediaType !== resource.mediaType)
				throw new Error('Missing prepared resource')
	}
	if (
		prepared.resources.some((resource) => resource.bytes.byteLength > defaultLimits.resourceBytes)
	)
		throw new Error('Invalid prepared resource')
	const { archiveHash } = await identifyEpubArchive(libraryId, archive)
	const identity = (kind: string, path = '') =>
		scopedId([`clipper.epub.${kind}.1`, libraryId, archiveHash, path])
	const [documentId, epubId, operationId, archiveId, chapters, assets] = await Promise.all([
		identity('document'),
		identity('book'),
		identity('operation'),
		identity('archive'),
		Promise.all(
			prepared.chapters.map(async (chapter) => ({
				id: await identity('chapter', chapter.path),
				chapter
			}))
		),
		Promise.all(
			prepared.resources.map(async (resource) => ({
				id: await identity('resource', resource.path),
				assetId: await identity('asset', resource.path),
				resource
			}))
		)
	])
	return {
		libraryId,
		documentId,
		epubId,
		operationId,
		archiveId,
		archiveHash,
		archive,
		prepared,
		chapters,
		assets
	}
}
export type EpubStorageDraft = Awaited<ReturnType<typeof prepareEpubStorage>>
