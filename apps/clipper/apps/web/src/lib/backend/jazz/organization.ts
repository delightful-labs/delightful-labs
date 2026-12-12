import { createWorkspaceCreationTransaction } from 'delightful-local-first/workspace/creation/workflow'
import {
	tagChangeRefusal,
	stageTagChange,
	prepareTagSelection,
	stageTagSelection
} from 'delightful-tags'
import { documentRecord } from './document-record.js'
import { z } from 'zod'
import { nativeTagSchema, type NativeTag } from '../../capture/tags.js'
import { ReadTier, type Db } from 'jazz-tools'
import { organizationRequestSchema, tagManagementChange } from '../../capture/organization.js'
import {
	createOrganizationMachine,
	prepareOrganizationDraft,
	type OrganizationDraft
} from '../../machines/storage/organize.js'
import { transactionLifecycle, transactionReceipt } from './transaction.js'
import { app } from './jazz.generated.js'
import { documentsQuery } from './queries.js'
export function createOrganizationRecords(
	db: Pick<Db, 'one' | 'all' | 'beginTransaction' | 'subscribe'>,
	libraryId: string,
	isCurrent: () => boolean
) {
	const stage = createWorkspaceCreationTransaction({
		...transactionLifecycle(db, isCurrent),
		readLocal: async (resource, { draft }: { draft: OrganizationDraft }) => {
			const [document, tags, assignments] = await Promise.all([
				resource.tx.one(documentsQuery.where({ id: draft.id, libraryId }), {
					tier: ReadTier.LocalFirst
				}),
				resource.tx.all(app.tags.where({ libraryId }).include({ memberships: true }), {
					tier: ReadTier.LocalFirst
				}),
				resource.tx.all(app.documentTags.where({ libraryId, documentId: draft.id }), {
					tier: ReadTier.LocalFirst
				})
			])
			return { document, tags, assignments }
		},
		assess: (facts, { draft }) => {
			const change = tagManagementChange(draft)
			const reason = change
				? tagChangeRefusal(facts.tags, change)
				: !facts.document
					? 'unavailableReference'
					: undefined
			if (reason) return { outcome: 'blocked', reason }
			if (draft.field === 'tag') return selection(facts, draft)
			return { outcome: 'eligible' }
		},
		stage: (resource, { draft }, facts) => {
			const writer = {
				insertTag: (id: string, values: { name: string; archivedAt: null }) =>
					resource.tx.insert(app.tags, { libraryId, ...values }, { id }),
				updateTag: (id: string, values: { name: string } | { archivedAt: Date | null }) =>
					resource.tx.update(app.tags, id, values),
				deleteTag: (id: string) => resource.tx.delete(app.tags, id),
				deleteAssignments: (id: string) => {
					for (const link of facts.tags.find((tag) => tag.id === id)?.memberships ?? [])
						resource.tx.delete(app.documentTags, link.id)
				},
				insertAssignment: (id: string, tagId: string, assigned: boolean) =>
					resource.tx.insert(
						app.documentTags,
						{ libraryId, documentId: draft.id, tagId, assigned },
						{ id }
					),
				updateAssignment: (id: string, assigned: boolean) =>
					resource.tx.update(app.documentTags, id, { assigned })
			}
			const change = tagManagementChange(draft)
			if (change) stageTagChange(change, writer)
			else if (draft.field === 'tag') {
				const plan = selection(facts, draft)
				if (plan.outcome !== 'eligible') throw new Error('Tag selection no longer available')
				stageTagSelection(plan, writer)
			} else {
				const document = documentRecord(facts.document, libraryId)
				if (draft.field === 'favorite')
					resource.tx.update(app.libraryDocuments, document.id, { favorite: draft.value })
				else if (draft.field === 'status')
					resource.tx.update(app.libraryDocuments, document.id, { status: draft.value })
				else if (draft.field === 'trashed')
					resource.tx.update(app.libraryDocuments, document.id, { trashed: draft.value })
			}
			return transactionReceipt(resource)
		}
	})
	function selection(
		facts: { tags: NativeTag[]; assignments: { id: string; tagId: string; assigned: boolean }[] },
		draft: Extract<OrganizationDraft, { field: 'tag' }>
	) {
		const ids = new Set(facts.assignments.filter((link) => link.assigned).map((link) => link.tagId))
		if (draft.assigned) ids.add(draft.value)
		else ids.delete(draft.value)
		return prepareTagSelection(
			facts.tags,
			facts.assignments,
			[...ids],
			draft.name === undefined ? [] : [{ id: draft.value, name: draft.name }]
		)
	}
	return {
		machine: createOrganizationMachine(
			(spawn, input) => spawn(stage, { input }),
			isCurrent,
			(request) => prepareOrganizationDraft(libraryId, organizationRequestSchema.parse(request))
		),
		subscribeTags: (next: (rows: NativeTag[]) => void, error: () => void) =>
			db.subscribe(
				app.tags.where({ libraryId }).include({ memberships: true }),
				{
					onUpdate: (rows) => {
						const parsed = z.array(nativeTagSchema).safeParse(rows)
						if (!parsed.success) {
							error()
							return
						}
						next(parsed.data)
					},
					onError: error
				},
				{ tier: ReadTier.LocalFirst }
			)
	}
}
