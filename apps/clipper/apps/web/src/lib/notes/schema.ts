import { z } from 'zod'
import { lowercaseUuidSchema, utf8StringSchema } from '../validation/values.js'

const NOTE_TEXT_LIMIT = 262144
export const noteTextSchema = z
	.string()
	.max(NOTE_TEXT_LIMIT)
	.pipe(utf8StringSchema(NOTE_TEXT_LIMIT))
const revisionIdsSchema = z
	.array(lowercaseUuidSchema)
	.max(4096)
	.refine((ids) => new Set(ids).size === ids.length)

/** The draft format remains independent of the retired revision runtime. */
export const noteTargetSchema = z.object({
	libraryId: lowercaseUuidSchema,
	noteId: lowercaseUuidSchema
})
export type NoteTarget = z.infer<typeof noteTargetSchema>
export const noteDraftSchema = noteTargetSchema.extend({
	text: noteTextSchema,
	sequence: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
	baseRevisionIds: revisionIdsSchema
})
export type NoteDraft = z.infer<typeof noteDraftSchema>
export const noteDraftRecordSchema = z.object({
	writerId: lowercaseUuidSchema,
	draft: noteDraftSchema
})
export type NoteDraftRecord = z.infer<typeof noteDraftRecordSchema>
export function sameNote(a: NoteTarget, b: NoteTarget) {
	return a.libraryId === b.libraryId && a.noteId === b.noteId
}
export function acknowledgesNoteDraft(draft: NoteDraft, acknowledgment: NoteDraft) {
	return (
		sameNote(draft, acknowledgment) &&
		draft.sequence === acknowledgment.sequence &&
		draft.text === acknowledgment.text &&
		draft.baseRevisionIds.length === acknowledgment.baseRevisionIds.length &&
		draft.baseRevisionIds.every((id) => acknowledgment.baseRevisionIds.includes(id))
	)
}
