import {
	bookPositionSchema,
	bookResumePositionSchema,
	readingMeasurementSchema,
	resumePositionSchema,
	type BookResumePosition,
	type ReadingMeasurement,
	type ResumePosition
} from '../reader/schema.js'
import type { BookMetrics, ReaderBook } from './reader-contracts.js'
import type { z } from 'zod'
import type { chapterMetricSchema } from './reader-contracts.js'

export type BookReadingContext = {
	chapter: z.infer<typeof chapterMetricSchema>
	text: string
	preceding: number
	total: number
	resume: ResumePosition | undefined
	preserveInitialScroll: boolean
}

export function matchingBookResume(
	book: ReaderBook,
	metrics: BookMetrics | undefined,
	input: unknown
) {
	const resume = bookResumePositionSchema.safeParse(input)
	if (!resume.success) return undefined
	const metric = metrics?.find(
		(entry) => entry.id === resume.data.chapterId && entry.path === resume.data.path
	)
	return metric?.linear &&
		metric.extent > resume.data.offset &&
		metric.textHash === resume.data.textHash &&
		metric.preparationVersion === resume.data.preparationVersion &&
		book.epub.preparationVersion === resume.data.preparationVersion
		? resume.data
		: undefined
}

export function nativeBookResume(position: BookResumePosition | undefined) {
	return position ? resumePositionSchema.parse({ ...position, version: 1 }) : undefined
}

/** The immutable chapter and its text coordinate system qualify every write. */
export function positionFromBookMeasurement(
	context: BookReadingContext,
	input: ReadingMeasurement
) {
	const parsed = readingMeasurementSchema.safeParse(input)
	if (!parsed.success || !context.chapter.linear || !context.total) return undefined
	const { extent, atEnd, ...position } = parsed.data
	const end = position.offset + position.quote.length
	if (
		extent !== context.chapter.extent ||
		extent !== context.text.length ||
		context.text.slice(position.offset, end) !== position.quote ||
		context.text.slice(Math.max(0, position.offset - position.prefix.length), position.offset) !==
			position.prefix ||
		context.text.slice(end, end + position.suffix.length) !== position.suffix
	)
		return undefined
	return bookPositionSchema.parse({
		...position,
		version: 2,
		chapterId: context.chapter.id,
		path: context.chapter.path,
		preparationVersion: context.chapter.preparationVersion,
		textHash: context.chapter.textHash,
		progress: (context.preceding + (atEnd ? extent : position.offset)) / context.total
	})
}
