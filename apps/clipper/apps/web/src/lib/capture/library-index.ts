import type { LibraryArticle } from '../contracts/articles.js'
import type { Tag } from './tags.js'
type LibraryMetadata = Omit<LibraryArticle, 'readingProgress'>
export type LibraryIndex = {
	metadata: LibraryMetadata[]
	positions: ReadonlyMap<string, number>
	readable: Record<string, boolean>
	tags: Record<string, Tag[] | undefined>
}
export function emptyLibraryIndex(): LibraryIndex {
	return { metadata: [], positions: new Map(), readable: {}, tags: {} }
}
function sameTags(a: Tag[] | undefined, b: Tag[] | undefined) {
	return (
		a === b ||
		(!!a &&
			!!b &&
			a.length === b.length &&
			a.every((tag, i) => tag.key === b[i]?.key && tag.name === b[i]?.name))
	)
}
function sameMetadata(a: LibraryMetadata, b: LibraryMetadata) {
	return (
		a.id === b.id &&
		a.contentKind === b.contentKind &&
		a.title === b.title &&
		a.url === b.url &&
		a.excerpt === b.excerpt &&
		a.readable === b.readable &&
		a.createdAt === b.createdAt &&
		a.failure === b.failure &&
		a.status === b.status &&
		a.favorite === b.favorite &&
		a.trashed === b.trashed &&
		sameTags(a.tags, b.tags) &&
		sameTags(a.tagVocabulary, b.tagVocabulary)
	)
}
/** A stable metadata index is independent of current row progress. */
export function reconcileLibraryIndex(
	previous: LibraryIndex,
	rows: LibraryArticle[]
): LibraryIndex {
	let metadataChanged = rows.length !== previous.metadata.length
	let orderChanged = metadataChanged,
		readableChanged = metadataChanged,
		tagsChanged = metadataChanged
	for (let i = 0; i < rows.length; i++) {
		const row = rows[i]
		if (!row) continue
		const position = previous.positions.get(row.id)
		const old = position === undefined ? undefined : previous.metadata[position]
		if (!old) {
			metadataChanged = true
			orderChanged = true
			readableChanged = true
			tagsChanged = true
			continue
		}
		if (position !== i) orderChanged = true
		if (old !== row && !sameMetadata(old, row)) metadataChanged = true
		if (old.readable !== row.readable) readableChanged = true
		if (!sameTags(old.tags, row.tags)) tagsChanged = true
	}
	if (!metadataChanged && !orderChanged) return previous
	return {
		metadata: rows,
		positions: orderChanged ? new Map(rows.map((row, i) => [row.id, i])) : previous.positions,
		readable: readableChanged
			? Object.fromEntries(rows.map((row) => [row.id, !!row.readable]))
			: previous.readable,
		tags: tagsChanged ? Object.fromEntries(rows.map((row) => [row.id, row.tags])) : previous.tags
	}
}
export function indexedRow(rows: LibraryArticle[], index: LibraryIndex, id: string) {
	const position = index.positions.get(id)
	return position === undefined ? undefined : rows[position]
}
