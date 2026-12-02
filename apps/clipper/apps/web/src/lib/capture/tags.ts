import { z } from 'zod'
import { scopedId } from './scoped-id.js'
import { tagComparisonKey } from 'delightful-ui/tags'
export { tagComparisonKey } from 'delightful-ui/tags'
import { lowercaseUuidSchema } from '../validation/values.js'
import type { LibraryArticle } from '../contracts/articles.js'
/** The package's pinned folding table is part of durable key version 1; do not upgrade it silently. */
export const tagNameSchema = z
	.string()
	.max(256)
	.refine((value) => !/[\uD800-\uDFFF]/u.test(value))
	.transform((value) => value.trim().normalize('NFC'))
	.refine((value) => Array.from(value).length >= 1 && Array.from(value).length <= 64)
export function isValidTagName(value: string) {
	return tagNameSchema.safeParse(value).success
}
export function tagKey(name: string) {
	return 'cf-1.1.2:' + tagComparisonKey(tagNameSchema.parse(name))
}
export type Tag = Pick<z.infer<typeof tagSchema>, 'key' | 'name'>
export const tagRequestSchema = z.object({
	id: lowercaseUuidSchema,
	field: z.literal('tag'),
	value: tagNameSchema,
	assigned: z.boolean()
})
export function matchesTags(row: Pick<LibraryArticle, 'tags'>, keys: readonly string[]) {
	return keys.every((key) => row.tags?.some((tag) => tag.key === key))
}

export type TagSelectionChange =
	| { kind: 'invalid' | 'unchanged' }
	| { kind: 'changed'; name: string; assigned: boolean }
const tagSelectionSchema = z.array(tagNameSchema).max(4096)
/** DUI emits a complete selection; native membership changes remain one desired-value operation. */
export function tagSelectionChange(previous: readonly Tag[], names: unknown): TagSelectionChange {
	const parsed = tagSelectionSchema.safeParse(names)
	if (!parsed.success) return { kind: 'invalid' }
	const before = new Map(previous.map((tag) => [tag.key, tag.name]))
	const after = new Map(parsed.data.map((name) => [tagKey(name), name]))
	const added = [...after].filter(([key]) => !before.has(key))
	const removed = [...before].filter(([key]) => !after.has(key))
	if (!added.length && !removed.length) return { kind: 'unchanged' }
	if (added.length + removed.length !== 1) return { kind: 'invalid' }
	const item = added[0] ?? removed[0]
	if (!item) return { kind: 'invalid' }
	return { kind: 'changed', name: item[1], assigned: added.length === 1 }
}

export const tagSchema = z
	.object({
		id: lowercaseUuidSchema,
		libraryId: lowercaseUuidSchema,
		key: z.string().min(1).max(512),
		name: tagNameSchema,
		archivedAt: z.date().nullable().optional()
	})
	.refine((row) => row.key === tagKey(row.name))
export const tagMembershipSchema = z.object({
	id: tagSchema.shape.id,
	libraryId: tagSchema.shape.libraryId,
	documentId: lowercaseUuidSchema,
	tagId: lowercaseUuidSchema,
	assigned: z.boolean()
})
export const nativeTagSchema = tagSchema
	.safeExtend({ memberships: z.array(tagMembershipSchema) })
	.refine((row) =>
		row.memberships.every((item) => item.tagId === row.id && item.libraryId === row.libraryId)
	)
export type NativeTag = z.infer<typeof nativeTagSchema>
export function tagVocabularyId(libraryId: string, key: string) {
	return scopedId(['clipper.tag.1', libraryId, key])
}
export async function tagIdentity(libraryId: string, documentId: string, name: string) {
	const key = tagKey(name)
	const tagId = await tagVocabularyId(libraryId, key)
	const membershipId = await scopedId(['clipper.document-tag.1', libraryId, documentId, key])
	return { key, tagId, membershipId }
}
/** Native tags are indexed once for each actual vocabulary/membership observation. */
export function indexNativeTags(tags: readonly NativeTag[]) {
	const ordered = [...tags].sort((a, b) => a.key.localeCompare(b.key) || a.id.localeCompare(b.id))
	const vocabulary: Tag[] = []
	const seen = new Set<string>()
	for (const tag of ordered) {
		if (tag.archivedAt || seen.has(tag.key)) continue
		seen.add(tag.key)
		vocabulary.push({ key: tag.key, name: tag.name })
	}
	const assigned = new Map<string, Tag[]>()
	const empty: Tag[] = []
	for (const tag of ordered)
		for (const membership of tag.memberships) {
			if (!membership.assigned) continue
			const values = assigned.get(membership.documentId) ?? []
			if (!values.some((item) => item.key === tag.key))
				values.push({ key: tag.key, name: tag.name })
			assigned.set(membership.documentId, values)
		}
	return { vocabulary, assigned, empty }
}
