import { z } from 'zod'
import { normalizeTagName, isValidTagName } from 'delightful-tags'
export { tagComparisonKey, tagSelectionChange } from 'delightful-tags'
export type { Tag } from 'delightful-tags'
import { lowercaseUuidSchema } from '../validation/values.js'
import type { LibraryArticle } from '../contracts/articles.js'

export const tagNameSchema = z.string().refine(isValidTagName).transform(normalizeTagName)
export { isValidTagName }
export const tagRequestSchema = z.object({
	id: lowercaseUuidSchema,
	field: z.literal('tag'),
	value: lowercaseUuidSchema,
	assigned: z.boolean(),
	name: tagNameSchema.optional()
})
export function matchesTags(row: Pick<LibraryArticle, 'tags'>, ids: readonly string[]) {
	return ids.every((id) => row.tags?.some((tag) => tag.id === id))
}
export const tagSchema = z.object({
	id: lowercaseUuidSchema,
	libraryId: lowercaseUuidSchema,
	name: z.string().transform(normalizeTagName),
	archivedAt: z.date().nullable().optional()
})
export const tagMembershipSchema = z.object({
	id: lowercaseUuidSchema,
	libraryId: lowercaseUuidSchema,
	documentId: lowercaseUuidSchema,
	tagId: lowercaseUuidSchema,
	assigned: z.boolean()
})
export const nativeTagSchema = tagSchema
	.safeExtend({ memberships: z.array(tagMembershipSchema) })
	.refine((row) =>
		row.memberships.every((link) => link.tagId === row.id && link.libraryId === row.libraryId)
	)
export type NativeTag = z.infer<typeof nativeTagSchema>
export function indexNativeTags(tags: readonly NativeTag[]) {
	const ordered = [...tags].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
	const vocabulary = ordered.filter((tag) => !tag.archivedAt).map(({ id, name }) => ({ id, name }))
	const assigned = new Map<string, { id: string; name: string }[]>()
	const empty: { id: string; name: string }[] = []
	for (const tag of ordered)
		for (const link of tag.memberships) {
			if (!link.assigned) continue
			const values = assigned.get(link.documentId) ?? []
			if (!values.some((item) => item.id === tag.id)) values.push({ id: tag.id, name: tag.name })
			assigned.set(link.documentId, values)
		}
	return { vocabulary, assigned, empty }
}
