import type { LibraryDocument, LibraryArticle } from '../contracts/articles.js'
import { projectLibraryArticles } from './library-articles.js'
import { indexNativeTags, type NativeTag } from './tags.js'
type Entry = { document: LibraryDocument; base: LibraryArticle; view: LibraryArticle }
export type CollectionProjection = {
	entries: ReadonlyMap<string, Entry>
	base: LibraryArticle[]
	rows: LibraryArticle[]
	tags: readonly NativeTag[] | undefined
	tagIndex: ReturnType<typeof indexNativeTags>
}
export function emptyCollectionProjection(): CollectionProjection {
	return { entries: new Map(), base: [], rows: [], tags: undefined, tagIndex: indexNativeTags([]) }
}
function sameMetadata(a: LibraryDocument, b: LibraryDocument) {
	return (
		a.epub?.id === b.epub?.id &&
		a.epub?.metadata.title === b.epub?.metadata.title &&
		a.sourceUrl === b.sourceUrl &&
		a.status === b.status &&
		a.trashed === b.trashed &&
		a.favorite === b.favorite &&
		a.failure === b.failure &&
		a.createdAt.getTime() === b.createdAt.getTime() &&
		a.attachment?.id === b.attachment?.id &&
		a.attachment?.title === b.attachment?.title &&
		a.attachment?.excerpt === b.attachment?.excerpt &&
		a.attachment?.text === b.attachment?.text
	)
}
function oneRow(document: LibraryDocument) {
	const row = projectLibraryArticles([document])[0]
	if (!row) throw new Error('Missing collection projection')
	return row
}
/** Full native snapshots require a scan; unchanged derived rows remain immutable and shared. */
export function projectCollection(
	documents: LibraryDocument[],
	tags: readonly NativeTag[],
	previous: CollectionProjection
): CollectionProjection {
	const entries = new Map<string, Entry>()
	const tagIndex = tags === previous.tags ? previous.tagIndex : indexNativeTags(tags)
	let orderChanged = documents.length !== previous.entries.size
	for (const document of documents) {
		const old = previous.entries.get(document.id)
		const base =
			old && sameMetadata(old.document, document)
				? old.base.readingProgress === document.readingProgress
					? old.base
					: { ...old.base, readingProgress: document.readingProgress }
				: oneRow(document)
		if (!old || old.base.createdAt !== base.createdAt) orderChanged = true
		const view =
			old?.base === base && tagIndex === previous.tagIndex
				? old.view
				: {
						...base,
						tags: tagIndex.assigned.get(base.id) ?? tagIndex.empty,
						tagVocabulary: tagIndex.vocabulary
					}
		entries.set(document.id, { document, base, view })
	}
	const base = orderChanged
		? [...entries.values()]
				.map((entry) => entry.base)
				.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
		: previous.base.map((row) => {
				const entry = entries.get(row.id)
				if (!entry) throw new Error('Missing collection member')
				return entry.base
			})
	const rows = base.map((row) => {
		const entry = entries.get(row.id)
		if (!entry) throw new Error('Missing collection member')
		return entry.view
	})
	return {
		entries,
		base:
			base.every((row, i) => row === previous.base[i]) && base.length === previous.base.length
				? previous.base
				: base,
		rows:
			rows.every((row, i) => row === previous.rows[i]) && rows.length === previous.rows.length
				? previous.rows
				: rows,
		tags,
		tagIndex
	}
}
