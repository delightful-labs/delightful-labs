// Research adapters, deliberately outside production exports. No DOM/window shims.
const text = (bytes) => new TextDecoder().decode(bytes)
const errorText = (error) => (error instanceof Error ? error.message : String(error))

async function zipOpen(bytes) {
	const { ZipReader, BlobReader } = await import('@zip.js/zip.js')
	const reader = new ZipReader(new BlobReader(new Blob([bytes])))
	const entries = await reader.getEntries()
	return {
		entries,
		async read(path, limit = 8 * 1024 * 1024, signal, observe) {
			const entry = entries.find((entry) => entry.filename === path)
			if (!entry || entry.directory) throw new Error(`Missing entry: ${path}`)
			let length = 0
			const chunks = []
			await entry.getData(
				new WritableStream({
					write(chunk) {
						length += chunk.byteLength
						observe?.(length)
						if (length > limit) throw new Error('expanded-byte-limit')
						chunks.push(chunk)
					}
				}),
				{ signal }
			)
			const output = new Uint8Array(length)
			let offset = 0
			for (const chunk of chunks) {
				output.set(chunk, offset)
				offset += chunk.length
			}
			return output
		},
		close: () => reader.close()
	}
}

async function xmlTree(source) {
	const { SaxesParser } = await import('saxes')
	const roots = []
	const stack = []
	const parser = new SaxesParser({ xmlns: true })
	parser.on('opentag', (tag) => {
		const node = {
			name: tag.local,
			uri: tag.uri,
			attrs: Object.fromEntries(Object.values(tag.attributes).map((a) => [a.name, a.value])),
			children: [],
			text: ''
		}
		const parent = stack.at(-1)
		if (parent) parent.children.push(node)
		else roots.push(node)
		stack.push(node)
	})
	parser.on('text', (value) => {
		for (const node of stack) node.text += value
	})
	parser.on('closetag', () => stack.pop())
	parser.write(source).close()
	return roots
}
function descendants(nodes, name, uri) {
	return nodes.flatMap((node) => [
		...(node.name === name && (!uri || node.uri === uri) ? [node] : []),
		...descendants(node.children, name, uri)
	])
}

export async function utilityBook({ bytes }) {
	const archive = await zipOpen(bytes)
	try {
		const container = await xmlTree(text(await archive.read('META-INF/container.xml')))
		const opf = descendants(
			container,
			'rootfile',
			'urn:oasis:names:tc:opendocument:xmlns:container'
		)[0].attrs['full-path']
		const pkg = await xmlTree(text(await archive.read(opf)))
		const items = descendants(pkg, 'item', 'http://www.idpf.org/2007/opf')
		const spine = descendants(pkg, 'itemref', 'http://www.idpf.org/2007/opf').map(
			(ref) => items.find((item) => item.attrs.id === ref.attrs.idref).attrs.href
		)
		const version = pkg[0].attrs.version
		const navPath = version.startsWith('2')
			? items.find((i) => i.attrs['media-type'] === 'application/x-dtbncx+xml').attrs.href
			: items.find((i) => i.attrs.properties === 'nav').attrs.href
		const resolve = (path) =>
			decodeURIComponent(new URL(path, `https://book.invalid/${opf}`).pathname.slice(1))
		const nav = await xmlTree(text(await archive.read(resolve(navPath))))
		const toc = version.startsWith('2')
			? descendants(nav, 'content').map((n) => n.attrs.src)
			: descendants(nav, 'a').map((n) => n.attrs.href)
		const chapter = text(await archive.read(resolve('Text/one.xhtml')))
		return {
			title: descendants(pkg, 'title', 'http://purl.org/dc/elements/1.1/')[0].text,
			spine,
			toc,
			resource: [...(await archive.read(resolve('Images/pixel.bin')))],
			prepared: await hast({ html: chapter })
		}
	} finally {
		await archive.close()
	}
}

export async function epubjsBook({ bytes }) {
	const [{ Book }, { DOMParser }] = await Promise.all([import('epubjs'), import('@xmldom/xmldom')])
	const archive = await zipOpen(bytes)
	const requests = []
	const book = new Book({
		replacements: 'none',
		requestMethod: async (url) => {
			requests.push(url)
			const path = decodeURIComponent(new URL(url).pathname.slice(1))
			return new DOMParser().parseFromString(text(await archive.read(path)), 'application/xml')
		}
	})
	try {
		await book.open('https://book.invalid/OPS/package.opf', 'opf')
		await book.ready
		return {
			title: book.packaging.metadata.title,
			spine: book.spine.spineItems.map((i) => i.href),
			toc: book.navigation.toc,
			requests
		}
	} finally {
		book.destroy()
		await archive.close()
	}
}

export async function storytellerBook({ bytes }) {
	const { Epub, MemoryAdapter } = await import('@storyteller/epub')
	const book = await Epub.using(MemoryAdapter).from(new File([bytes], 'fixture.epub'), {
		cache: false
	})
	try {
		return {
			title: await book.getTitle(),
			spine: await book.getSpineItems(),
			toc: await book.getTableOfContents(),
			version: await book.getVersion(),
			upgrade: typeof Epub.using(MemoryAdapter).upgrade
		}
	} finally {
		await book.discardAndClose()
	}
}

export async function zipArchive({ bytes }) {
	const archive = await zipOpen(bytes)
	try {
		const controller = new AbortController()
		controller.abort()
		let cancel = 'accepted-aborted-read'
		try {
			await archive.read('large.txt', 16 * 1024 * 1024, controller.signal)
		} catch (error) {
			cancel = errorText(error)
		}
		let bound = 'accepted-oversize'
		let expandedAtLimit = 0
		try {
			await archive.read('large.txt', 1024, undefined, (length) => {
				expandedAtLimit = length
			})
		} catch (error) {
			bound = errorText(error)
		}
		const during = new AbortController()
		let midReadCancel = 'accepted-cancelled-read'
		let bytesAtAbort = 0
		try {
			await archive.read('large.txt', 16 * 1024 * 1024, during.signal, (length) => {
				bytesAtAbort = length
				during.abort(new Error('fixture-mid-read-abort'))
			})
		} catch (error) {
			midReadCancel = errorText(error)
		}
		return {
			entries: archive.entries.map((e) => e.filename),
			bound,
			expandedAtLimit,
			cancel,
			midReadCancel,
			bytesAtAbort
		}
	} finally {
		await archive.close()
	}
}

export async function fflateArchive({ bytes }) {
	const { Unzip, UnzipInflate } = await import('fflate')
	let expanded = 0
	let stop = false
	const names = []
	const unzip = new Unzip((file) => {
		names.push(file.name)
		if (file.name !== 'large.txt') return
		file.ondata = (error, chunk) => {
			if (error) throw error
			expanded += chunk.length
			if (expanded > 1024) {
				stop = true
				file.terminate()
			}
		}
		file.start()
	})
	unzip.register(UnzipInflate)
	let consumed = 0
	while (consumed < bytes.length && !stop) {
		const end = Math.min(consumed + 256, bytes.length)
		unzip.push(bytes.subarray(consumed, end), end === bytes.length)
		consumed = end
	}
	return {
		entries: names,
		expandedAtStop: expanded,
		compressedBytesConsumed: consumed,
		bound: stop,
		cancellation: 'cooperative input stop; synchronous inflate cannot receive mid-call abort'
	}
}

export async function jszipArchive({ bytes }) {
	const { default: JSZip } = await import('jszip')
	const zip = await JSZip.loadAsync(bytes)
	const file = zip.file('large.txt')
	const expanded = await file.async('uint8array')
	return {
		entries: Object.keys(zip.files),
		expanded: expanded.length,
		cancellation: 'async whole-result baseline; StreamHelper not qualified here'
	}
}

function collectText(node) {
	if (node.type === 'text') return node.value
	return (node.children ?? []).map(collectText).join('')
}
export async function hast({ html }) {
	const [{ fromHtml }, { sanitize }, { toHtml }] = await Promise.all([
		import('hast-util-from-html'),
		import('hast-util-sanitize'),
		import('hast-util-to-html')
	])
	const document = fromHtml(html)
	const htmlElement = document.children.find(
		(node) => node.type === 'element' && node.tagName === 'html'
	)
	const body = htmlElement?.children.find(
		(node) => node.type === 'element' && node.tagName === 'body'
	)
	if (!body) throw new Error('Missing parsed chapter body')
	const tree = sanitize(
		{ type: 'root', children: body.children },
		{
			tagNames: ['h1', 'p', 'em', 'a', 'img'],
			attributes: { '*': ['id'], a: ['href'], img: ['src', 'alt'] },
			protocols: { href: ['http', 'https', 'mailto'], src: ['http', 'https'] },
			clobberPrefix: 'epub-',
			clobber: ['id'],
			strip: ['script', 'style', 'iframe', 'svg', 'form']
		}
	)
	return { html: toHtml(tree), text: collectText(tree) }
}
export async function sanitizeHtml({ html }) {
	const { default: sanitize } = await import('sanitize-html')
	return {
		html: sanitize(html, {
			allowedTags: ['h1', 'p', 'em', 'a', 'img'],
			allowedAttributes: { '*': ['id'], a: ['href'], img: ['src', 'alt'] },
			allowedSchemes: ['http', 'https', 'mailto'],
			allowProtocolRelative: false,
			parseStyleAttributes: false,
			nonTextTags: ['script', 'style', 'iframe', 'svg', 'form']
		}),
		text: null
	}
}
export async function saxesXml({ xml }) {
	return {
		titles: descendants(await xmlTree(xml), 'title', 'http://purl.org/dc/elements/1.1/').map(
			(n) => n.text
		)
	}
}
export async function xmldomXml({ xml }) {
	const { DOMParser } = await import('@xmldom/xmldom')
	const doc = new DOMParser().parseFromString(xml, 'application/xml')
	return {
		titles: [...doc.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'title')].map(
			(n) => n.textContent
		)
	}
}
export async function fastXml({ xml }) {
	const { XMLParser } = await import('fast-xml-parser')
	// Preserve QNames; stripping prefixes loses namespace identity. Inspect the
	// emitted model rather than pretending it supplies a namespace-aware query.
	return new XMLParser({
		ignoreAttributes: false,
		preserveOrder: true,
		parseTagValue: false,
		processEntities: false
	}).parse(xml)
}

export async function execute(candidate, input) {
	const started = performance.now()
	try {
		return {
			ok: true,
			result: await candidate(input),
			durationMs: performance.now() - started,
			worker: typeof window === 'undefined' && typeof document === 'undefined'
		}
	} catch (error) {
		return { ok: false, error: errorText(error), durationMs: performance.now() - started }
	}
}
