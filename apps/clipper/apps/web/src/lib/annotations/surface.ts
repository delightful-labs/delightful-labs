import { readingTextIndex } from '../reader/anchors.js'
/** Native DOM measurement only. Normalization, range capture/resolution and
 * eligibility are worker-owned. Image controls are not part of reader text. */
function textNodes(root: Node) {
	const document = root.ownerDocument
	if (!document) return []
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
	const nodes: Text[] = []
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (node instanceof Text && !node.parentElement?.closest('[data-reader-image]'))
			nodes.push(node)
	}
	return nodes
}
export function measureReaderText(root: HTMLElement, prepared = false) {
	if (prepared) return readingTextIndex(root, true).characters.join('')
	return measureDomText(root)
}
function measureDomText(root: Node) {
	return textNodes(root)
		.map((node) => node.data)
		.join('')
}
export function measureSelection(root: HTMLElement, prepared = false) {
	const selection = root.ownerDocument.getSelection()
	if (!selection?.rangeCount || selection.isCollapsed) return undefined
	const selected = selection.getRangeAt(0)
	if (!root.contains(selected.startContainer) || !root.contains(selected.endContainer))
		return undefined
	if (prepared) {
		const index = readingTextIndex(root, true)
		const boundaryOffset = (end: boolean) => {
			const boundary = selected.cloneRange()
			boundary.collapse(!end)
			const offset = index.points.findIndex(
				(point) => boundary.comparePoint(point.node, point.offset) >= 0
			)
			return offset < 0 ? index.characters.length : offset
		}
		const start = boundaryOffset(false),
			end = boundaryOffset(true)
		return end > start ? { text: index.characters.join(''), start, end } : undefined
	}
	const prefix = root.ownerDocument.createRange()
	prefix.selectNodeContents(root)
	prefix.setEnd(selected.startContainer, selected.startOffset)
	const start = measureDomText(prefix.cloneContents()).length
	prefix.setEnd(selected.endContainer, selected.endOffset)
	const end = measureDomText(prefix.cloneContents()).length
	return { text: measureReaderText(root), start, end }
}
export function renderHighlights(
	root: HTMLElement,
	spans: { start: number; end: number }[],
	name: string,
	prepared = false
) {
	const registry = typeof CSS === 'undefined' ? undefined : CSS.highlights
	if (!registry || typeof Highlight === 'undefined') return () => {}
	const nodes = textNodes(root)
	const index = prepared ? readingTextIndex(root, true) : undefined
	function endpoint(offset: number) {
		if (index) {
			if (offset === index.characters.length) {
				const last = index.points.at(-1)
				return last ? { node: last.node, offset: last.offset + last.length } : undefined
			}
			return index.points[offset]
		}
		let remaining = offset
		for (const node of nodes) {
			if (remaining <= node.length) return { node, offset: remaining }
			remaining -= node.length
		}
		return undefined
	}
	const ranges = spans.flatMap((span) => {
		const start = endpoint(span.start),
			end = endpoint(span.end)
		if (!start || !end) return []
		const range = root.ownerDocument.createRange()
		range.setStart(start.node, start.offset)
		range.setEnd(end.node, end.offset)
		return [range]
	})
	registry.set(name, new Highlight(...ranges))
	return () => registry.delete(name)
}
