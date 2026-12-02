import createDOMPurify from 'dompurify'
import type { BookChapterPayload } from './reader-contracts.js'
import { bookHref } from './routes.js'

/** DOM lease only: persisted markup remains untrusted; image URLs live with this fragment. */
export function savedBookContent(content: BookChapterPayload, document: Document) {
	const window = document.defaultView
	if (!window) throw new Error('Missing book DOM window')
	const fragment = createDOMPurify(window).sanitize(content.chapter.html, {
		RETURN_DOM_FRAGMENT: true,
		ALLOWED_TAGS: [
			'a',
			'p',
			'div',
			'span',
			'article',
			'section',
			'h1',
			'h2',
			'h3',
			'h4',
			'h5',
			'h6',
			'br',
			'hr',
			'em',
			'strong',
			'b',
			'i',
			'u',
			's',
			'small',
			'sub',
			'sup',
			'blockquote',
			'pre',
			'code',
			'ul',
			'ol',
			'li',
			'dl',
			'dt',
			'dd',
			'table',
			'thead',
			'tbody',
			'tfoot',
			'tr',
			'th',
			'td',
			'caption',
			'figure',
			'figcaption',
			'img',
			'abbr',
			'q'
		],
		ALLOWED_ATTR: [
			'id',
			'lang',
			'dir',
			'title',
			'href',
			'alt',
			'width',
			'height',
			'colspan',
			'rowspan',
			'scope',
			'start',
			'value',
			'data-epub-resource',
			'data-epub-target',
			'data-epub-fragment'
		],
		ALLOW_DATA_ATTR: false,
		ALLOW_ARIA_ATTR: false
	})
	const namespace = `clipper-book-${crypto.randomUUID()}-`
	const ids = new Map<string, string>()
	for (const element of fragment.querySelectorAll('[id]')) {
		const original = element.id
		if (ids.has(original)) {
			element.removeAttribute('id')
			continue
		}
		const id = `${namespace}${ids.size}`
		ids.set(original, id)
		element.id = id
		element.setAttribute('tabindex', '-1')
	}
	const fragments = new Map<string, string>()
	for (const [original, prepared] of Object.entries(content.chapter.fragments)) {
		const id = ids.get(prepared)
		if (id) fragments.set(original, id)
	}
	for (const link of fragment.querySelectorAll('a')) {
		const path = link.getAttribute('data-epub-target')
		if (path) {
			const prepared = link.getAttribute('data-epub-fragment') ?? ''
			link.setAttribute(
				'href',
				bookHref(content.book.id, path, prepared.startsWith('epub-') ? prepared.slice(5) : '')
			)
		} else {
			const href = link.getAttribute('href') ?? ''
			link.removeAttribute('href')
			if (/^(?:https?:|mailto:)/iu.test(href)) {
				link.setAttribute('href', href)
				link.setAttribute('rel', 'noreferrer')
				link.setAttribute('data-sveltekit-reload', '')
			}
		}
	}
	const resources = new Map(content.resources.map((resource) => [resource.path, resource]))
	const urls = new Map<string, string>()
	const release = () => {
		for (const url of urls.values()) URL.revokeObjectURL(url)
		urls.clear()
	}
	try {
		for (const image of fragment.querySelectorAll('img[data-epub-resource]')) {
			const path = image.getAttribute('data-epub-resource') ?? ''
			const resource = resources.get(path)
			if (!resource) continue
			let url = urls.get(path)
			if (!url) {
				url = URL.createObjectURL(
					new Blob([new Uint8Array(resource.bytes)], { type: resource.mediaType })
				)
				urls.set(path, url)
			}
			image.setAttribute('src', url)
			image.setAttribute('decoding', 'async')
			image.setAttribute('loading', 'lazy')
		}
		return { fragment, fragments, release }
	} catch (error) {
		release()
		throw error
	}
}
