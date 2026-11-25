import { legacyTagState, type TagOperation } from '../../capture/legacy-tags.js'
import { tagIdentity, tagVocabularyId } from '../../capture/tags.js'
/** Payload construction only. The initialization chart selects missing rows. */
export async function prepareLegacyTags(libraryId: string, operations: TagOperation[]) {
	const state = legacyTagState(operations)
	const tags = await Promise.all(
		state.vocabulary.map(async (tag) => ({
			...tag,
			libraryId,
			id: await tagVocabularyId(libraryId, tag.key)
		}))
	)
	const memberships = await Promise.all(
		state.memberships.map(async (row) => {
			const identity = await tagIdentity(libraryId, row.documentId, row.name)
			return {
				id: identity.membershipId,
				libraryId,
				documentId: row.documentId,
				tagId: identity.tagId,
				assigned: row.assigned
			}
		})
	)
	return { tags, memberships }
}
