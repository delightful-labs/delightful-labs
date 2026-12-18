import { fromHtml } from 'hast-util-from-html'
import {
	archivePathSchema,
	defaultLimits,
	epubFailure,
	preparedChapterSchema
} from './contracts.js'

/** Inspect our prepared profile without loading an archive or the EPUB engine. */
export function preparedChapterResourcePaths(html: string): string[] {
	const tree = fromHtml(preparedChapterSchema.shape.html.parse(html), { fragment: true })
	const pending = [...tree.children]
	const paths = new Set<string>()
	while (pending.length) {
		const node = pending.pop()
		if (node?.type !== 'element') continue
		if (node.tagName === 'img' && typeof node.properties.dataEpubResource === 'string') {
			paths.add(archivePathSchema.parse(node.properties.dataEpubResource))
			if (paths.size > defaultLimits.entries) throw epubFailure('limitExceeded')
		}
		for (const child of node.children) pending.push(child)
	}
	return [...paths].sort()
}
