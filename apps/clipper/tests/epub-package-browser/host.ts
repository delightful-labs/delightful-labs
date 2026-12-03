import { readableText } from '../../apps/web/src/lib/reader/text.js'
import {
	epubParserReplySchema,
	type EpubParserRequest
} from '../../apps/web/src/lib/epub/contracts.js'

declare global {
	interface Window {
		prepareEpub: typeof prepareEpub
		superviseEpub: typeof superviseEpub
	}
}

async function prepareEpub(
	bytes: number[],
	limits?: EpubParserRequest['limits'],
	cancel = false,
	transport = false
) {
	const worker = new Worker(
		new URL('../../apps/web/src/lib/runtime/worker/epub-parser-worker.ts', import.meta.url),
		{ type: 'module' }
	)
	const operationId = crypto.randomUUID()
	const generation = 1
	try {
		const reply = await new Promise<unknown>((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error('Parser host deadline exceeded')), 45000)
			worker.onmessage = ({ data }: MessageEvent<unknown>) => {
				clearTimeout(timer)
				resolve(data)
			}
			worker.onerror = (event) => {
				clearTimeout(timer)
				reject(new Error(event.message))
			}
			worker.postMessage({
				type: 'PREPARE',
				operationId,
				generation,
				file: new Blob([new Uint8Array(bytes)]),
				...(limits ? { limits } : {})
			})
			if (cancel) worker.postMessage({ type: 'CANCEL', operationId, generation })
		})
		const admitted = epubParserReplySchema.parse(reply)
		if (admitted.operationId !== operationId || admitted.generation !== generation)
			throw new Error('Unrelated parser reply')
		if (admitted.outcome.kind === 'failed') return admitted.outcome
		const book = admitted.outcome.book
		const chapters = book.chapters.map((chapter) => {
			const document = new DOMParser().parseFromString(chapter.html, 'text/html')
			return {
				path: chapter.path,
				text: chapter.text,
				textAgreement: readableText(document.body) === chapter.text,
				fragmentAgreement: Object.values(chapter.fragments).every((id) =>
					document.getElementById(id)
				),
				unsafe: document.querySelectorAll(
					'script,style,iframe,object,embed,svg,math,form,input,[src],[srcset],[style],[onerror],[onclick]'
				).length,
				unsafeLinks: [...document.querySelectorAll('a[href]')].filter(
					(link) => !/^(?:#|https?:|mailto:)/iu.test(link.getAttribute('href') ?? '')
				).length,
				links: [...document.querySelectorAll('a[data-epub-target]')].map((link) => ({
					path: link.getAttribute('data-epub-target'),
					fragment: link.getAttribute('data-epub-fragment')
				})),
				images: [...document.querySelectorAll('img[data-epub-resource]')].map((image) =>
					image.getAttribute('data-epub-resource')
				)
			}
		})
		return {
			kind: admitted.outcome.kind,
			...(transport
				? {
						transported: {
							...book,
							resources: book.resources.map((resource) => ({
								...resource,
								bytes: [...resource.bytes]
							}))
						}
					}
				: {}),
			metadata: book.publication.metadata,
			navigation: book.publication.navigation,
			chapters,
			resources: book.resources.map((resource) => ({
				path: resource.path,
				mediaType: resource.mediaType,
				bytes: resource.bytes.byteLength
			}))
		}
	} finally {
		worker.terminate()
	}
}

window.prepareEpub = prepareEpub

async function superviseEpub(bytes: number[], cancel: boolean) {
	const worker = new Worker(
		new URL('../../apps/web/tests/epub-storage/transport.worker.ts', import.meta.url),
		{ type: 'module' }
	)
	try {
		return await new Promise<unknown>((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error('Import fixture deadline')), 60000)
			worker.onerror = () => {
				clearTimeout(timer)
				reject(new Error('Import Worker failed'))
			}
			worker.onmessage = ({ data }: MessageEvent<{ type: string }>) => {
				if (data.type === 'PARSER_STARTED') {
					if (cancel) worker.postMessage('CANCEL')
					return
				}
				clearTimeout(timer)
				if (data.type === 'DONE') resolve(data)
				else reject(new Error('Import owner failed'))
			}
			worker.postMessage(new Blob([new Uint8Array(bytes)]))
		})
	} finally {
		worker.terminate()
	}
}
window.superviseEpub = superviseEpub
