const blocks = new Set([
	'P',
	'DIV',
	'ARTICLE',
	'SECTION',
	'H1',
	'H2',
	'H3',
	'H4',
	'H5',
	'H6',
	'LI',
	'UL',
	'OL',
	'BLOCKQUOTE',
	'PRE',
	'TR',
	'FIGCAPTION',
	'DL',
	'DT',
	'DD'
])
function project(node: Node): string {
	if (node.nodeType === 3) return node.textContent ?? ''
	if (node.nodeType !== 1) return ''
	const tag = node.nodeName
	if (tag === 'BR') return '\n'
	const value = Array.from(node.childNodes, project).join('')
	return blocks.has(tag) ? `\n${value}\n` : value
}

export function readableText(root: Node) {
	return project(root)
		.replace(/\n{3,}/g, '\n\n')
		.trim()
}

/** Native DOM coordinates for the same structural text projection, in UTF-16. */
export function readableTextPoints(root: Node) {
	const characters: string[] = []
	const points: ({ node: Text; offset: number; length: number } | undefined)[] = []
	const pending: { node: Node; close?: boolean }[] = [{ node: root }]
	const append = (
		character: string,
		point: { node: Text; offset: number; length: number } | undefined
	) => {
		if (character === '\n' && characters.at(-1) === '\n' && characters.at(-2) === '\n') return
		characters.push(character)
		points.push(point)
	}
	function isText(node: Node): node is Text {
		return node.nodeType === 3
	}
	while (pending.length) {
		const entry = pending.pop()
		if (!entry) continue
		const node = entry.node
		if (isText(node)) {
			for (let offset = 0; offset < node.data.length; offset++) {
				const first = node.data.charCodeAt(offset),
					next = node.data.charCodeAt(offset + 1)
				const length =
					first >= 0xd800 && first <= 0xdbff && next >= 0xdc00 && next <= 0xdfff ? 2 : 1
				append(node.data[offset] ?? '', { node, offset, length })
			}
			continue
		}
		if (node.nodeType !== 1) continue
		const block = blocks.has(node.nodeName)
		if (node.nodeName === 'BR' || block) {
			append('\n', undefined)
		}
		if (entry.close || node.nodeName === 'BR') continue
		if (block) pending.push({ node, close: true })
		for (const child of Array.from(node.childNodes).reverse()) pending.push({ node: child })
	}
	const raw = characters.join('')
	const start = raw.length - raw.trimStart().length,
		end = raw.trimEnd().length
	const selected = points.slice(start, end)
	let next = selected.find((point) => point !== undefined)
	for (let i = selected.length - 1; i >= 0; i--) {
		if (selected[i]) next = selected[i]
		else selected[i] = next
	}
	return {
		characters: characters.slice(start, end),
		points: selected.flatMap((point) => (point ? [point] : []))
	}
}
