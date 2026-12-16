import type { ResumePosition, ReadingMeasurement } from './schema.js'
import { readableTextPoints } from './text.js'
type Point = { node: Text; offset: number; length: number }
/** Version 1: Unicode code points with whitespace runs collapsed; original DOM nodes are unchanged. */
function isTextNode(node: Node): node is Text {
	return node.nodeType === node.TEXT_NODE
}
export function readingTextIndex(
	root: HTMLElement,
	prepared = false
): { characters: string[]; points: Point[]; prepared: boolean } {
	if (prepared) return { ...readableTextPoints(root), prepared: true }
	const points: Point[] = [],
		characters: string[] = []
	const walker = root.ownerDocument.createTreeWalker(root, 4)
	let node: Node | null
	let space: Point | undefined
	while ((node = walker.nextNode())) {
		if (!isTextNode(node) || node.parentElement?.closest('[data-reader-image]')) continue
		const text = node
		let offset = 0
		for (const character of text.data) {
			const point = { node: text, offset, length: character.length }
			offset += character.length
			if (/\s/u.test(character)) {
				if (characters.length) space ??= point
				continue
			}
			if (space) {
				characters.push(' ')
				points.push(space)
				space = undefined
			}
			characters.push(character)
			points.push(point)
		}
	}
	return { characters, points, prepared: false }
}
export type ReadingTextIndex = ReturnType<typeof readingTextIndex>
export function quoteMatches(index: ReadingTextIndex, position: ResumePosition) {
	const { characters } = index,
		{ offset, quote, prefix, suffix } = position
	const length = (value: string) => (index.prepared ? value.length : Array.from(value).length)
	const end = offset + length(quote)
	return (
		characters.slice(offset, end).join('') === quote &&
		characters.slice(Math.max(0, offset - length(prefix)), offset).join('') === prefix &&
		characters.slice(end, end + length(suffix)).join('') === suffix
	)
}
export function rangeAt(index: ReadingTextIndex, offset: number) {
	const point = index.points[offset]
	if (!point) return undefined
	const range = point.node.ownerDocument.createRange()
	range.setStart(point.node, point.offset)
	range.setEnd(point.node, point.offset + point.length)
	return range
}
export function measurementAt(
	index: ReadingTextIndex,
	offset: number,
	atEnd: boolean,
	interactedAt = new Date()
): ReadingMeasurement | undefined {
	if (!index.points[offset]) return undefined
	if (
		index.prepared &&
		/[\uDC00-\uDFFF]/u.test(index.characters[offset] ?? '') &&
		/[\uD800-\uDBFF]/u.test(index.characters[offset - 1] ?? '')
	)
		offset--
	const boundary = (offset: number, direction: number) =>
		index.prepared &&
		/[\uDC00-\uDFFF]/u.test(index.characters[offset] ?? '') &&
		/[\uD800-\uDBFF]/u.test(index.characters[offset - 1] ?? '')
			? offset + direction
			: offset
	const end = boundary(Math.min(index.characters.length, offset + 80), 1)
	return {
		version: 1,
		offset,
		quote: index.characters.slice(offset, end).join(''),
		prefix: index.characters.slice(boundary(Math.max(0, offset - 24), -1), offset).join(''),
		suffix: index.characters.slice(end, boundary(end + 24, 1)).join(''),
		interactedAt,
		extent: index.points.length,
		atEnd
	}
}

export function sameReadingLocation(a: ReadingMeasurement | undefined, b: ReadingMeasurement) {
	return (
		a?.offset === b.offset && a.quote === b.quote && a.extent === b.extent && a.atEnd === b.atEnd
	)
}
