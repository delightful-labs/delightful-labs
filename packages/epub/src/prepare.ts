import { fromHtml } from 'hast-util-from-html'
import { sanitize } from 'hast-util-sanitize'
import { toHtml } from 'hast-util-to-html'
import { decodeXml } from './engine.js'
import {
	epubFailure,
	preparedChapterSchema,
	preparationVersion,
	type EpubLimits,
	type EpubPublication
} from './contracts.js'
import { resolveArchiveReference } from './paths.js'

type Node = ReturnType<typeof fromHtml>['children'][number]
const blocks = new Set([
	'p',
	'div',
	'article',
	'section',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'li',
	'ul',
	'ol',
	'blockquote',
	'pre',
	'tr',
	'figcaption',
	'dl',
	'dt',
	'dd'
])
function project(node: Node): string {
	if (node.type === 'text') return node.value
	if (node.type !== 'element') return ''
	if (node.tagName === 'br') return '\n'
	const value = node.children.map(project).join('')
	return blocks.has(node.tagName) ? `\n${value}\n` : value
}

/** Pure tree preparation plus one digest; never binds a live resource URL. */
export async function prepareChapter(
	bytes: Uint8Array,
	chapter: EpubPublication['chapters'][number],
	publication: EpubPublication,
	limits: EpubLimits
) {
	const document = fromHtml(decodeXml(bytes))
	const html = document.children.find((n) => n.type === 'element' && n.tagName === 'html')
	if (!html || html.type !== 'element') throw epubFailure('invalidBook')
	const body = html.children.find((n) => n.type === 'element' && n.tagName === 'body')
	if (!body || body.type !== 'element') throw epubFailure('invalidBook')
	const inherited = {
		lang: body.properties.lang ?? html.properties.lang,
		dir: body.properties.dir ?? html.properties.dir
	}
	const tree = sanitize(
		{
			type: 'root',
			children: [
				{ type: 'element', tagName: 'div', properties: inherited, children: body.children }
			]
		},
		{
			tagNames: [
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
			attributes: {
				'*': ['id', 'lang', 'dir', 'title'],
				a: ['href'],
				img: ['src', 'alt', 'width', 'height'],
				ol: ['start'],
				li: ['value'],
				td: ['colSpan', 'rowSpan'],
				th: ['colSpan', 'rowSpan', 'scope']
			},
			protocols: { href: ['http', 'https', 'mailto'], src: ['http', 'https'] },
			clobber: ['id'],
			clobberPrefix: 'epub-',
			strip: [
				'script',
				'style',
				'iframe',
				'object',
				'embed',
				'svg',
				'math',
				'form',
				'input',
				'button',
				'textarea',
				'select',
				'template'
			]
		}
	)
	if (tree.type !== 'root') throw epubFailure('invalidBook')
	const fragments = new Map<string, string>()
	const used = new Map<string, EpubPublication['resources'][number]>()
	const chapterPaths = new Set(publication.chapters.map((entry) => entry.path))
	const resources = new Map(publication.resources.map((resource) => [resource.path, resource]))
	const visit = (node: Node) => {
		if (node.type !== 'element') return
		const id = node.properties.id
		if (typeof id === 'string' && id.startsWith('epub-')) fragments.set(id.slice(5), id)
		if (node.tagName === 'img') {
			const source = node.properties.src
			delete node.properties.src
			if (typeof source === 'string') {
				try {
					const target = resolveArchiveReference(source, chapter.path)
					const resource = resources.get(target.path)
					if (resource) {
						node.properties.dataEpubResource = resource.path
						used.set(resource.path, resource)
					}
				} catch {
					/* External and unsupported images retain their alternative text. */
				}
			}
		}
		if (node.tagName === 'a' && typeof node.properties.href === 'string') {
			const href = node.properties.href
			if (!/^(?:https?:|mailto:)/iu.test(href)) {
				delete node.properties.href
				try {
					const target = resolveArchiveReference(href, chapter.path)
					if (chapterPaths.has(target.path)) {
						node.properties.dataEpubTarget = target.path
						node.properties.dataEpubFragment = target.fragment ? `epub-${target.fragment}` : ''
						node.properties.href = target.fragment
							? `#epub-${encodeURIComponent(target.fragment)}`
							: '#'
					}
				} catch {
					/* Invalid archive links become ordinary text. */
				}
			}
		}
		for (const child of node.children) visit(child)
	}
	for (const child of tree.children) visit(child)
	// The first pass removed source data-*; this pass revalidates the admitted URLs.
	const finalTree = sanitize(tree, {
		tagNames: [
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
		attributes: {
			'*': ['id', 'lang', 'dir', 'title'],
			a: ['href', 'dataEpubTarget', 'dataEpubFragment'],
			img: ['alt', 'width', 'height', 'dataEpubResource'],
			ol: ['start'],
			li: ['value'],
			td: ['colSpan', 'rowSpan'],
			th: ['colSpan', 'rowSpan', 'scope']
		},
		protocols: { href: ['http', 'https', 'mailto'] },
		clobber: []
	})
	if (finalTree.type !== 'root') throw epubFailure('invalidBook')
	const text = finalTree.children
		.map(project)
		.join('')
		.replace(/\n{3,}/gu, '\n\n')
		.trim()
	if (text.length > limits.chapterTextUnits) throw epubFailure('limitExceeded')
	const digest = new Uint8Array(
		await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
	)
	const textHash = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
	return preparedChapterSchema.parse({
		...chapter,
		preparationVersion,
		html: toHtml(finalTree),
		text,
		textHash,
		fragments: Object.fromEntries(fragments),
		resources: [...used.values()]
	})
}
