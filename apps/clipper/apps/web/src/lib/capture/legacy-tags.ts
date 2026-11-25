import { z } from 'zod'
import { lowercaseUuidSchema } from '../validation/values.js'
import { causalHeads, causalParentsSchema } from './causal.js'
import { tagSchema, type Tag } from './tags.js'
export const tagOperationSchema = tagSchema.safeExtend({
	documentId: lowercaseUuidSchema,
	assigned: z.boolean(),
	parents: causalParentsSchema
})
export type TagOperation = z.infer<typeof tagOperationSchema>
/** Finite import source, including vocabulary with no remaining assigned document. */
export function legacyTagState(operations: TagOperation[]) {
	const vocabulary = new Map<string, Tag>()
	const groups = new Map<string, TagOperation[]>()
	for (const row of [...operations].sort((a, b) => a.id.localeCompare(b.id))) {
		if (!vocabulary.has(row.key)) vocabulary.set(row.key, { key: row.key, name: row.name })
		const key = JSON.stringify([row.documentId, row.key])
		const group = groups.get(key) ?? []
		group.push(row)
		groups.set(key, group)
	}
	return {
		vocabulary: [...vocabulary.values()],
		memberships: [...groups.values()].flatMap((rows) => {
			const head = causalHeads(rows).at(-1)
			return head
				? [{ documentId: head.documentId, key: head.key, name: head.name, assigned: head.assigned }]
				: []
		})
	}
}
