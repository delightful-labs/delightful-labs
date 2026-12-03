import { z } from 'zod'

export const archivePathSchema = z
	.string()
	.min(1)
	.max(4096)
	.refine(
		(path) =>
			!path.startsWith('/') &&
			!path.includes('\\') &&
			!Array.from(path).some(
				(character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127
			) &&
			!path.split('/').some((part) => !part || part === '.' || part === '..')
	)
const byteLimit = z
	.number()
	.int()
	.positive()
	.max(1024 * 1024 * 1024)
export const limitsSchema = z.object({
	archiveBytes: byteLimit.default(50 * 1024 * 1024),
	expandedBytes: byteLimit.default(250 * 1024 * 1024),
	entries: z.number().int().positive().max(10000).default(5000),
	chapterBytes: byteLimit.default(8 * 1024 * 1024),
	chapterTextUnits: z
		.number()
		.int()
		.positive()
		.max(10_000_000)
		.default(4 * 1024 * 1024),
	resourceBytes: byteLimit.default(20 * 1024 * 1024),
	processingMs: z.number().int().positive().max(120000).default(30000)
})
export type EpubLimits = z.infer<typeof limitsSchema>
export const defaultLimits = limitsSchema.parse({})
export const preparationVersion = 'structural-1'
export const metadataSchema = z.object({
	title: z.string().max(4096),
	creator: z.string().max(4096),
	language: z.string().max(256),
	identifier: z.string().max(4096),
	direction: z.enum(['ltr', 'rtl', 'auto'])
})
export const chapterReferenceSchema = z.object({
	path: archivePathSchema,
	index: z.number().int().nonnegative(),
	linear: z.boolean()
})
export const navigationTargetSchema = z.object({
	label: z.string().max(4096),
	path: archivePathSchema,
	fragment: z.string().max(4096),
	depth: z.number().int().min(0).max(64)
})
export const resourceReferenceSchema = z.object({
	path: archivePathSchema,
	mediaType: z.enum(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
})
export const publicationSchema = z.object({
	metadata: metadataSchema,
	chapters: z.array(chapterReferenceSchema).min(1).max(5000),
	navigation: z.array(navigationTargetSchema).max(5000),
	resources: z.array(resourceReferenceSchema).max(5000)
})
export type EpubPublication = z.infer<typeof publicationSchema>
export const preparedChapterSchema = chapterReferenceSchema.extend({
	preparationVersion: z.literal(preparationVersion),
	html: z.string().max(16 * 1024 * 1024),
	text: z.string().max(10_000_000),
	textHash: z.string().regex(/^[a-f0-9]{64}$/u),
	fragments: z.record(z.string(), z.string()),
	resources: z.array(resourceReferenceSchema).max(5000)
})
export type PreparedChapter = z.infer<typeof preparedChapterSchema>
export const preparedResourceSchema = resourceReferenceSchema.extend({
	bytes: z.instanceof(Uint8Array)
})
export const preparedBookSchema = z.object({
	publication: publicationSchema,
	preparationVersion: z.literal(preparationVersion),
	chapters: z.array(preparedChapterSchema).min(1).max(5000),
	resources: z.array(preparedResourceSchema).max(5000),
	sourceBytes: z.number().int().nonnegative()
})
export type PreparedBook = z.infer<typeof preparedBookSchema>
export const failureCodeSchema = z.enum([
	'invalidBook',
	'unsupportedBook',
	'unsafePath',
	'limitExceeded',
	'missingResource',
	'canceled',
	'timedOut',
	'parserFailed',
	'releaseFailed'
])
export type EpubFailureCode = z.infer<typeof failureCodeSchema>
export const preparationOutcomeSchema = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('prepared'), book: preparedBookSchema }),
	z.object({ kind: z.literal('failed'), code: failureCodeSchema })
])
export type EpubPreparationOutcome = z.infer<typeof preparationOutcomeSchema>

export function epubFailure(code: EpubFailureCode): Error {
	return new Error(code, { cause: { epubCode: code } })
}
export function classifyEpubFailure(error: unknown): EpubFailureCode {
	if (error instanceof Error) {
		const cause = z.object({ epubCode: failureCodeSchema }).safeParse(error.cause)
		if (cause.success) return cause.data.epubCode
		if (error.name === 'AbortError') return 'canceled'
	}
	return 'parserFailed'
}
