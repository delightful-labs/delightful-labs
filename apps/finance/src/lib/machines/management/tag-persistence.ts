import { financeTagWriter } from '../../data/tag-writes.js'
import { tagChangeRefusal, stageTagChange, type TagChange } from 'delightful-tags'
import { app } from '../../queries.js'
import { sameManagementScope, managementScope } from './management.js'
import { canEditCatalog } from '../../domain/organization-permissions.js'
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
	ClassificationManagementValue
} from '../../contracts/management-contract.js'
import { createFinancePersistence } from '../persistence/domain-transaction.js'
import type { FinanceTransactionDb } from '../persistence/domain-transaction.js'
type Values = z.output<typeof tagArchiveSchema>
type Input = FormOperationInput<Values, ManagementScope, ManagementObservation>
type Result = FormOperationResult<ClassificationManagementValue, ManagementReason>
export function createTagManagementPersistence(db: FinanceTransactionDb, isCurrent: () => boolean) {
	return createFinancePersistence(db, {
		isCurrentObservation: (input, { facts }: FormObservation<ManagementObservation>) =>
			sameManagementScope(input.request.scope, managementScope(facts)) &&
			!!facts.organizationId &&
			canEditCatalog(
				facts.membership,
				facts.organizationId,
				facts.tags.find((tag) => tag.id === input.request.values.tagId)?.catalogAccountId ?? null,
				facts.grants
			),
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
				const values = draft.request.values,
					row = tags.find((tag) => tag.id === values.tagId)
				const reason =
					!isCurrent() || !row
						? 'unavailableReference'
						: tagChangeRefusal(
								tags.filter(
									(tag) => tag.kind === row.kind && tag.catalogAccountId === row.catalogAccountId
								),
								change(values)
							)
				return reason ? { outcome: 'blocked', reason } : { outcome: 'eligible' }
			},
			stage: (tx, { draft }, tags) => {
				if (!isCurrent()) throw new Error('Finance tag scope expired')
				const values = draft.request.values,
					row = tags.find((tag) => tag.id === values.tagId)
				if (!row) throw new Error('Missing tag')
				stageTagChange(
					change(values),
					financeTagWriter(
						tx,
						row,
						row.transactionTags.map((link) => ({ id: link.id, tagId: row.id }))
					)
				)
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

function change(values: Values): TagChange {
	if (values.action === 'rename')
		return { action: 'rename', id: values.tagId, name: values.name ?? '' }
	return { action: values.action, id: values.tagId }
}
