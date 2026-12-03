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
