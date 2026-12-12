import { app } from '../../queries.js'
import { sameManagementScope, managementScope, tagNameCollision } from './management.js'
import { canEditCategoriesAndTags } from '../../domain/organization-permissions.js'
import { tagArchiveSchema } from '../../validation/tags.js'
import type { z } from 'zod'
import type {
	FormOperationInput,
	FormOperationResult,
	FormObservation
} from '../../contracts/form-contract.js'
import type {
	ManagementScope,
	ManagementObservation,
	ManagementReason,
	TagManagementValue
} from '../../contracts/management-contract.js'
import { createFinancePersistence } from '../persistence/domain-transaction.js'
import type { FinanceTransactionDb } from '../persistence/domain-transaction.js'
type Values = z.output<typeof tagArchiveSchema>
type Input = FormOperationInput<Values, ManagementScope, ManagementObservation>
type Result = FormOperationResult<TagManagementValue, ManagementReason>
export function createTagManagementPersistence(db: FinanceTransactionDb, isCurrent: () => boolean) {
	return createFinancePersistence(db, {
		isCurrentObservation: (input, { facts }: FormObservation<ManagementObservation>) =>
			sameManagementScope(input.request.scope, managementScope(facts)) &&
			!!facts.organizationId &&
			canEditCategoriesAndTags(facts.membership, facts.organizationId),
		parse: (input: Input) => ({
			...input,
			request: { ...input.request, values: tagArchiveSchema.parse(input.request.values) }
		}),
		identity: (input) => ({
			operationId: input.request.values.tagId,
			workspaceId: input.request.values.organizationId
		}),
		transaction: {
			readLocal: (tx, { draft }: { draft: Input }) =>
				tx.all(
					app.tags
						.where({ organizationId: draft.request.values.organizationId })
						.include({ transactionTags: true })
				),
			assess: (tags, { draft }) => {
				const values = draft.request.values
				const row = tags.find((tag) => tag.id === values.tagId)
				return isCurrent() &&
					row &&
					(!(values.action === 'rename' || values.action === 'restore') ||
						!tagNameCollision(tags, row.kind, values.name ?? row.name, row.id))
					? { outcome: 'eligible' }
					: { outcome: 'blocked', reason: 'unavailableReference' }
			},
			stage: (tx, { draft }, tags) => {
				if (!isCurrent()) throw new Error('Finance tag scope expired')
				const values = draft.request.values
				const row = tags.find((tag) => tag.id === values.tagId)
				if (!row) throw new Error('Missing tag')
				if (values.action === 'delete') {
					for (const link of row.transactionTags) tx.delete(app.transactionTags, link.id)
					tx.delete(app.tags, row.id)
				} else if (values.action === 'rename' && values.name !== undefined)
					tx.update(app.tags, row.id, { name: values.name })
				else
					tx.update(app.tags, row.id, {
						archivedAt: values.action === 'archive' ? new Date() : null
					})
				return { id: row.id }
			}
		},
		finish: (input, result): Result =>
			result.outcome === 'succeeded'
				? {
						outcome: 'succeeded',
						value: {
							name:
								input.request.values.name ??
								input.observation.facts.tags.find((tag) => tag.id === input.request.values.tagId)
									?.name ??
								'',
							message:
								input.request.values.action === 'archive'
									? 'status.archived_subject_name'
									: 'status.saved_subject_name'
						},
						settlement: 'locallyPersisted'
					}
				: result.outcome === 'failed'
					? { outcome: 'failed', code: 'operationFailed', settlement: result.settlement }
					: { outcome: result.outcome, settlement: result.settlement }
	})
}
