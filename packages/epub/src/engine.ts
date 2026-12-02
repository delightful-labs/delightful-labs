import { BlobReader, ZipReader } from '@zip.js/zip.js'
import { DOMParser } from '@xmldom/xmldom'
import { Book, type NavItem } from 'epubjs'
import {
	archivePathSchema,
	epubFailure,
	publicationSchema,
	resourceReferenceSchema,
	type EpubLimits,
	type EpubPublication
} from './contracts.js'
import { archiveOrigin, resolveArchiveReference } from './paths.js'

type Entry = Awaited<ReturnType<ZipReader<Blob>['getEntries']>>[number]

/** Withdraw observation of a library promise; archive I/O has its own native abort. */
function observe<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
	return new Promise((resolve, reject) => {
		const aborted = () => reject(epubFailure('canceled'))
		if (signal.aborted) {
			aborted()
			return
		}
		signal.addEventListener('abort', aborted, { once: true })
		operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', aborted))
	})
}

export function decodeXml(bytes: Uint8Array): string {
	const encoding =
		bytes[0] === 255 && bytes[1] === 254
			? 'utf-16le'
			: bytes[0] === 254 && bytes[1] === 255
				? 'utf-16be'
				: 'utf-8'
	try {
		return new TextDecoder(encoding, { fatal: true }).decode(bytes)
	} catch {
		throw epubFailure('invalidBook')
	}
}

/** Native handles remain in this operation's closure, outside frozen snapshots. */
export function createEpubEngine(file: Blob, limits: EpubLimits) {
	let reader: ZipReader<Blob> | undefined
	let book: Book | undefined
	const entries = new Map<string, Entry>()
	const active = new Set<Promise<unknown>>()
	const cancellation = new AbortController()
	let expandedBytes = 0

	async function read(path: string, limit: number, signal: AbortSignal) {
		const entry = entries.get(archivePathSchema.parse(path))
		if (!entry || entry.directory || !entry.getData) throw epubFailure('missingResource')
		if (entry.encrypted) throw epubFailure('unsupportedBook')
		const combined = AbortSignal.any([signal, cancellation.signal])
		combined.throwIfAborted()
		const chunks: Uint8Array[] = []
		let size = 0
		const operation = entry.getData(
			new WritableStream<Uint8Array>({
				write(chunk) {
					size += chunk.byteLength
					expandedBytes += chunk.byteLength
					if (size > limit || expandedBytes > limits.expandedBytes)
						throw epubFailure('limitExceeded')
					chunks.push(new Uint8Array(chunk))
				}
			}),
			{ signal: combined, checkSignature: true }
		)
		active.add(operation)
		try {
			await operation
		} finally {
			active.delete(operation)
		}
		const output = new Uint8Array(size)
		let offset = 0
		for (const chunk of chunks) {
			output.set(chunk, offset)
			offset += chunk.length
		}
		return output
	}

	return {
		async acquire(signal: AbortSignal) {
			if (file.size === 0) throw epubFailure('invalidBook')
			if (file.size > limits.archiveBytes) throw epubFailure('limitExceeded')
			const archive = new ZipReader(new BlobReader(file))
			reader = archive
			const enumeration = (async () => {
				let count = 0
				for await (const entry of archive.getEntriesGenerator()) {
					signal.throwIfAborted()
					if (++count > limits.entries) throw epubFailure('limitExceeded')
					if (entry.directory) continue
					const admitted = archivePathSchema.safeParse(entry.filename)
					if (!admitted.success || entries.has(entry.filename)) throw epubFailure('unsafePath')
					entries.set(entry.filename, entry)
				}
			})()
			active.add(enumeration)
			try {
				await enumeration
			} finally {
				active.delete(enumeration)
			}
			const mime = decodeXml(await read('mimetype', 256, signal)).trim()
			if (mime !== 'application/epub+zip') throw epubFailure('invalidBook')
		},
		async inspect(signal: AbortSignal): Promise<EpubPublication> {
			const requestMethod = async (url: string) => {
				const { path } = resolveArchiveReference(url, 'META-INF/container.xml')
				const source = decodeXml(await read(path, limits.chapterBytes, signal))
				if (/<!ENTITY\s/iu.test(source)) throw epubFailure('unsupportedBook')
				return new DOMParser().parseFromString(source, 'application/xml')
			}
			book = new Book({ replacements: 'none', requestMethod })
			await observe(book.open(`${archiveOrigin}/`, 'directory'), signal)
			await observe(book.ready, signal)
			const native = book
			const metadata = native.packaging.metadata
			const direction = 'direction' in metadata ? metadata.direction : undefined
			if (metadata.layout && metadata.layout !== 'reflowable') throw epubFailure('unsupportedBook')
			const chapters = native.packaging.spine.map((_item, index) => {
				const section = native.spine.get(index)
				return {
					path: resolveArchiveReference(section.url, 'META-INF/container.xml').path,
					index,
					linear: section.linear
				}
			})
			const navigation: EpubPublication['navigation'] = []
			const navSource = native.packaging.navPath || native.packaging.ncxPath
			const navPath = navSource
				? resolveArchiveReference(native.resolve(navSource), 'META-INF/container.xml').path
				: (chapters[0]?.path ?? 'META-INF/container.xml')
			const visit = (items: NavItem[], depth: number) => {
				if (depth > 64) throw epubFailure('limitExceeded')
				for (const item of items) {
					if (navigation.length >= limits.entries) throw epubFailure('limitExceeded')
					const target = resolveArchiveReference(item.href, navPath)
					navigation.push({ label: item.label.trim(), ...target, depth })
					visit(item.subitems ?? [], depth + 1)
				}
			}
			visit(native.navigation.toc, 0)
			const resources = Object.values(native.packaging.manifest).flatMap((item) => {
				const mediaType = resourceReferenceSchema.shape.mediaType.safeParse(item.type)
				if (!mediaType.success) return []
				return [
					{
						path: resolveArchiveReference(native.resolve(item.href), 'META-INF/container.xml').path,
						mediaType: mediaType.data
					}
				]
			})
			return publicationSchema.parse({
				metadata: {
					title: metadata.title,
					creator: metadata.creator,
					language: metadata.language,
					identifier: metadata.identifier,
					direction: direction === 'rtl' ? 'rtl' : direction === 'ltr' ? 'ltr' : 'auto'
				},
				chapters,
				navigation,
				resources
			})
		},
		readChapter: (path: string, signal: AbortSignal) => read(path, limits.chapterBytes, signal),
		readResource: (path: string, signal: AbortSignal) => read(path, limits.resourceBytes, signal),
		abort: () => cancellation.abort(),
		async release() {
			cancellation.abort()
			await Promise.allSettled(active)
			try {
				book?.destroy()
			} finally {
				await reader?.close()
			}
			book = undefined
			reader = undefined
			entries.clear()
		}
	}
}
export type EpubEngine = ReturnType<typeof createEpubEngine>
