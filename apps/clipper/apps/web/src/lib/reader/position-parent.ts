import { z } from 'zod'
import { epubSchema, epubChapterSchema } from '../epub/schema.js'
import type { ReaderChange } from './schema.js'

const parentSchema = z.object({ epubId: epubSchema.shape.id.nullable().default(null) })
const chapterSchema = epubChapterSchema.pick({
	id: true,
	epubId: true,
	path: true,
	preparationVersion: true,
	textHash: true,
	linear: true
})
/** Transaction-local eligibility, selected by the shared reader domain chart. */
export function readerPositionParentMatches(
	draft: ReaderChange,
	document: unknown,
	input: unknown
) {
	if (draft.field !== 'position') return true
	const parent = parentSchema.safeParse(document)
	if (!parent.success) return false
	if (draft.value.version === 1) return parent.data.epubId === null
	const chapter = chapterSchema.safeParse(input)
	return (
		chapter.success &&
		chapter.data.id === draft.value.chapterId &&
		chapter.data.epubId === parent.data.epubId &&
		chapter.data.linear &&
		chapter.data.path === draft.value.path &&
		chapter.data.textHash === draft.value.textHash &&
		chapter.data.preparationVersion === draft.value.preparationVersion
	)
}
