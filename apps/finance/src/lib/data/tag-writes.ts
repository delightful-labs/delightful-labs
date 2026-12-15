import type { Transaction } from 'jazz-tools'
import type { TagWriter, AssignmentWriter } from 'delightful-tags'
import { app, type Tag } from '../queries.js'
/** Native relationships and Finance's approved classification fields only. */
export function financeTagWriter(
	tx: Pick<Transaction<'mergeable'>, 'insert' | 'update' | 'delete'>,
	scope: Pick<Tag, 'organizationId' | 'kind' | 'categoryId'> & {
		accountId?: string
	},
	links: readonly { id: string; tagId: string }[] = [],
	transactionId?: string
): TagWriter & AssignmentWriter {
	return {
		insertTag: (id, values) => {
			const initialAvailabilityId = scope.accountId ? crypto.randomUUID() : null
			tx.insert(
				app.tags,
				{
					organizationId: scope.organizationId,
					kind: scope.kind,
					categoryId: scope.categoryId,
					initialAvailabilityId,
					...values
				},
				{ id }
			)
			if (scope.accountId && initialAvailabilityId)
				tx.insert(
					app.accountTags,
					{ organizationId: scope.organizationId, accountId: scope.accountId, tagId: id },
					{ id: initialAvailabilityId }
				)
		},
		updateTag: (id, values) => tx.update(app.tags, id, values),
		deleteTag: (id) => tx.delete(app.tags, id),
		deleteAssignments: (tagId) => {
			for (const link of links) if (link.tagId === tagId) tx.delete(app.transactionTags, link.id)
		},
		insertAssignment: (id, tagId, assigned) => {
			if (!transactionId) throw new Error('Missing assignment target')
			tx.insert(
				app.transactionTags,
				{
					organizationId: scope.organizationId,
					accountId: scope.accountId ?? null,
					transactionId,
					tagId,
					assigned
				},
				{ id }
			)
		},
		updateAssignment: (id, assigned) => tx.update(app.transactionTags, id, { assigned })
	}
}
