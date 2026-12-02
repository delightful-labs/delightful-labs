import { archivePathSchema, epubFailure } from './contracts.js'

export const archiveOrigin = 'https://epub.invalid'

export function archiveUrl(path: string): string {
	return `${archiveOrigin}/${archivePathSchema.parse(path).split('/').map(encodeURIComponent).join('/')}`
}

/** Resolve publication references inside the virtual archive; never performs I/O. */
export function resolveArchiveReference(reference: string, from: string) {
	let url: URL
	try {
		url = new URL(reference, archiveUrl(from))
	} catch {
		throw epubFailure('unsafePath')
	}
	if (url.origin !== archiveOrigin || url.username || url.password || url.search)
		throw epubFailure('unsafePath')
	let path: string
	let fragment: string
	try {
		path = decodeURIComponent(url.pathname.slice(1))
		fragment = decodeURIComponent(url.hash.slice(1))
	} catch {
		throw epubFailure('unsafePath')
	}
	const admitted = archivePathSchema.safeParse(path)
	if (!admitted.success) throw epubFailure('unsafePath')
	return { path: admitted.data, fragment }
}
