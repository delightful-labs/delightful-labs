import { expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { readingTextIndex, measurementAt, quoteMatches, rangeAt } from '../reader/anchors.js'
import { readableText } from '../reader/text.js'
import { bookContentFixture } from './fixtures.test-support.js'
import {
	positionFromBookMeasurement,
	matchingBookResume,
	type BookReadingContext
} from './position.js'
import { encodeResumePosition, decodeResumePosition } from '../reader/schema.js'
import { measureReaderText, measureSelection } from '../annotations/surface.js'

it('measures a book selection across blocks and inline Unicode in prepared UTF-16 coordinates', () => {
	const dom = new JSDOM('<article><p>Before😀</p><p><em>Café</em> 🦊 end<br>next</p></article>')
	try {
		const root = dom.window.document.querySelector('article'),
			first = root?.querySelector('p')?.firstChild,
			second = root?.querySelectorAll('p')[1]?.childNodes[1]
		if (!root || !first || !second) throw new Error('Missing selection DOM')
		const range = dom.window.document.createRange()
		range.setStart(first, 6)
		range.setEnd(second, 4)
		const selection = dom.window.getSelection()
		if (!selection) throw new Error('Missing native selection')
		selection.addRange(range)
		const measured = measureSelection(root, true)
		expect(measureReaderText(root, true)).toBe('Before😀\n\nCafé 🦊 end\nnext')
		expect(measured?.text.slice(measured.start, measured.end)).toBe('😀\n\nCafé 🦊 ')
		expect(measured?.start).toBe(6)
		expect(measured?.end).toBe('Before😀\n\nCafé 🦊 '.length)
	} finally {
		dom.window.close()
	}
})

it('indexes prepared UTF-16 text with structural newlines and native Unicode ranges', () => {
	const dom = new JSDOM(
		'<div><h2> Heading 😀 </h2><p>First<br>second\n\n\nline.</p><ul><li>Item</li></ul></div>'
	)
	try {
		const root = dom.window.document.querySelector('div')
		if (!root) throw new Error('Missing book DOM')
		const index = readingTextIndex(root, true),
			text = readableText(root)
		expect(index.characters.join('')).toBe(text)
		expect(index.points).toHaveLength(text.length)
		const emoji = text.indexOf('😀')
		expect(rangeAt(index, emoji)?.toString()).toBe('😀')
		const measured = measurementAt(index, emoji + 1, false)
		if (!measured) throw new Error('Missing book measurement')
		expect(measured.offset).toBe(emoji)
		expect(measured.quote.startsWith('😀')).toBe(true)
		expect(quoteMatches(index, measured)).toBe(true)
		expect(quoteMatches(index, { ...measured, prefix: 'incorrect' })).toBe(false)
	} finally {
		dom.window.close()
	}
})

function fixture() {
	const content = bookContentFixture()
	const text = content.chapter.text
	const context: BookReadingContext = {
		chapter: { ...content.chapter, extent: text.length },
		text,
		preceding: 100,
		total: 200,
		resume: undefined,
		preserveInitialScroll: false
	}
	const measurement = {
		version: 1,
		offset: 0,
		quote: text,
		prefix: '',
		suffix: '',
		interactedAt: new Date('2026-12-02T12:00:00Z'),
		extent: text.length,
		atEnd: false
	} satisfies import('../reader/schema.js').ReadingMeasurement
	return { content, context, measurement }
}

it('qualifies chapter coordinates and saves whole-book progress without completing an earlier chapter', () => {
	const f = fixture(),
		position = positionFromBookMeasurement(f.context, f.measurement)
	expect(position).toMatchObject({
		version: 2,
		chapterId: f.content.chapter.id,
		path: f.content.chapter.path,
		progress: 0.5
	})
	expect(positionFromBookMeasurement(f.context, { ...f.measurement, atEnd: true })?.progress).toBe(
		(100 + f.measurement.extent) / 200
	)
	expect(
		positionFromBookMeasurement(
			{ ...f.context, total: 100 + f.measurement.extent },
			{ ...f.measurement, atEnd: true }
		)?.progress
	).toBe(1)
	expect(
		positionFromBookMeasurement(f.context, { ...f.measurement, quote: 'different' })
	).toBeUndefined()
	expect(
		positionFromBookMeasurement(f.context, { ...f.measurement, extent: f.measurement.extent + 1 })
	).toBeUndefined()
	expect(
		positionFromBookMeasurement(
			{ ...f.context, chapter: { ...f.context.chapter, linear: false } },
			f.measurement
		)
	).toBeUndefined()
	expect(positionFromBookMeasurement({ ...f.context, total: 0 }, f.measurement)).toBeUndefined()
})

it('retains version 1 and version 2 date encoding and rejects another chapter/hash for resume', () => {
	const f = fixture(),
		position = positionFromBookMeasurement(f.context, f.measurement)
	if (!position) throw new Error('Missing qualified book position')
	const { progress: _progress, ...anchor } = position
	expect(decodeResumePosition(encodeResumePosition(anchor))).toEqual(anchor)
	const metrics = [f.context.chapter]
	expect(matchingBookResume(f.content.book, metrics, anchor)).toEqual(anchor)
	expect(
		matchingBookResume(f.content.book, metrics, { ...anchor, chapterId: crypto.randomUUID() })
	).toBeUndefined()
	expect(
		matchingBookResume(f.content.book, metrics, { ...anchor, textHash: '1'.repeat(64) })
	).toBeUndefined()
	const { extent: _extent, atEnd: _end, ...article } = f.measurement
	expect(decodeResumePosition(encodeResumePosition(article))).toEqual(article)
})
