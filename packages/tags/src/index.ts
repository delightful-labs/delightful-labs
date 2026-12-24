import { caseFold } from 'unicode-case-folding'

export type Tag = {
	id: string
	name: string
	archivedAt?: Date | null | undefined
}
export type Assignment = { id: string; tagId: string; assigned: boolean }
export type NewTag = { id: string; name: string }
export type TagChange =
	| { action: 'create' | 'rename'; id: string; name: string }
	| { action: 'archive' | 'restore' | 'delete'; id: string }
export type TagReason = 'invalidName' | 'duplicateName' | 'unavailableReference'
export function normalizeTagName(name: string) {
	return name.trim().normalize('NFC')
}
/** The existing cf-1.1.2 folding table is deliberately pinned. */
export function tagComparisonKey(name: string) {
	return caseFold(normalizeTagName(name)).normalize('NFC')
}
export function isValidTagName(value: string) {
	const name = normalizeTagName(value)
	return (
		value.length <= 256 &&
		!/[\uD800-\uDFFF]/u.test(value) &&
		Array.from(name).length >= 1 &&
		Array.from(name).length <= 64
	)
}
export function newTag(name: string): NewTag | undefined {
	return isValidTagName(name)
		? { id: crypto.randomUUID(), name: normalizeTagName(name) }
		: undefined
}
export function tagNameCollision(
	tags: readonly Tag[],
	name: string,
	excludeId?: string
) {
	const key = tagComparisonKey(name)
	return tags.some(
		(tag) =>
			tag.id !== excludeId &&
			!tag.archivedAt &&
			tagComparisonKey(tag.name) === key
	)
}
/** The binding supplies only records in the authorized ownership/kind namespace. */
export function tagChangeRefusal(
	tags: readonly Tag[],
	change: TagChange
): TagReason | undefined {
	const tag = tags.find((tag) => tag.id === change.id)
	if (change.action !== 'create' && !tag) return 'unavailableReference'
	if ('name' in change && !isValidTagName(change.name)) return 'invalidName'
	if (change.action === 'create' && tag) return 'unavailableReference'
	if (
		(change.action === 'create' ||
			change.action === 'rename' ||
			change.action === 'restore') &&
		tagNameCollision(
			tags,
			'name' in change ? change.name : (tag?.name ?? ''),
			change.action === 'create' ? undefined : change.id
		)
	)
		return 'duplicateName'
	return undefined
}
export type TagWriter = {
	insertTag: (id: string, values: { name: string; archivedAt: null }) => void
	updateTag: (
		id: string,
		values: { name: string } | { archivedAt: Date | null }
	) => void
	deleteTag: (id: string) => void
	deleteAssignments: (tagId: string) => void
}
/** Selected native effects only. The existing caller owns the transaction and settlement. */
export function stageTagChange(change: TagChange, writer: TagWriter) {
	if (change.action === 'create')
		writer.insertTag(change.id, {
			name: normalizeTagName(change.name),
			archivedAt: null
		})
	else if (change.action === 'rename')
		writer.updateTag(change.id, { name: normalizeTagName(change.name) })
	else if (change.action === 'delete') {
		writer.deleteAssignments(change.id)
		writer.deleteTag(change.id)
	} else
		writer.updateTag(change.id, {
			archivedAt: change.action === 'archive' ? new Date() : null
		})
}
export type SelectionPlan =
	| {
			outcome: 'eligible'
			creations: NewTag[]
			assignments: { id?: string; tagId: string; assigned: boolean }[]
	  }
	| { outcome: 'blocked'; reason: TagReason }
export function prepareTagSelection(
	tags: readonly Tag[],
	assignments: readonly Assignment[],
	ids: readonly string[],
	creations: readonly NewTag[] = []
): SelectionPlan {
	const vocabulary = [...tags]
	const pending: NewTag[] = []
	for (const creation of creations) {
		const existing = vocabulary.find((tag) => tag.id === creation.id)
		if (
			existing &&
			tagComparisonKey(existing.name) === tagComparisonKey(creation.name)
		)
			continue
		const reason = tagChangeRefusal(vocabulary, {
			action: 'create',
			...creation
		})
		if (reason) return { outcome: 'blocked', reason }
		vocabulary.push(creation)
		pending.push(creation)
	}
	for (const id of ids) {
		const tag = vocabulary.find((tag) => tag.id === id)
		if (
			!tag ||
			(tag.archivedAt &&
				!assignments.some((link) => link.tagId === id && link.assigned))
		)
			return { outcome: 'blocked', reason: 'unavailableReference' }
	}
	return {
		outcome: 'eligible',
		creations: pending.filter((tag) => ids.includes(tag.id)),
		assignments: [
			...assignments
				.filter((link) => link.assigned !== ids.includes(link.tagId))
				.map((link) => ({
					id: link.id,
					tagId: link.tagId,
					assigned: ids.includes(link.tagId)
				})),
			...[...new Set(ids)]
				.filter((id) => !assignments.some((link) => link.tagId === id))
				.map((tagId) => ({ tagId, assigned: true }))
		]
	}
}
export type AssignmentWriter = Pick<TagWriter, 'insertTag'> & {
	insertAssignment: (id: string, tagId: string, assigned: boolean) => void
	updateAssignment: (id: string, assigned: boolean) => void
}
export function stageTagSelection(
	plan: Extract<SelectionPlan, { outcome: 'eligible' }>,
	writer: AssignmentWriter
) {
	for (const tag of plan.creations)
		writer.insertTag(tag.id, {
			name: normalizeTagName(tag.name),
			archivedAt: null
		})
	for (const link of plan.assignments) {
		if (link.id) writer.updateAssignment(link.id, link.assigned)
		else writer.insertAssignment(crypto.randomUUID(), link.tagId, link.assigned)
	}
}
/** TagInput emits IDs; one gesture adds/removes one ID, independent of display spelling. */
export function tagSelectionChange(
	previous: readonly string[],
	selected: readonly string[]
) {
	const added = selected.filter((id) => !previous.includes(id)),
		removed = previous.filter((id) => !selected.includes(id))
	if (!added.length && !removed.length)
		return { kind: 'unchanged' } satisfies { kind: 'unchanged' }
	if (added.length + removed.length !== 1)
		return { kind: 'invalid' } satisfies { kind: 'invalid' }
	const id = added[0] ?? removed[0]
	if (!id) return { kind: 'invalid' } satisfies { kind: 'invalid' }
	return { kind: 'changed', id, assigned: added.length === 1 } satisfies {
		kind: 'changed'
		id: string
		assigned: boolean
	}
}
