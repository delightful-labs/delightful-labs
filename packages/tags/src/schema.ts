/** Use the caller's native Jazz builders; the feature does not own an SDK copy. */
export function tagFields<Name, Archive>(s: {
	string(): Name
	timestamp(): { optional(): Archive }
}) {
	return { name: s.string(), archivedAt: s.timestamp().optional() }
}
export function assignmentFields<Id, Assigned>(s: {
	uuid(): Id
	boolean(): { default(value: boolean): Assigned }
}) {
	return { tagId: s.uuid(), assigned: s.boolean().default(true) }
}
