import type { SnapshotFrom } from 'xstate'
import { z } from 'zod'
import { relatedRead, settledReads } from 'delightful-local-first/transactions/snapshot'
import { app } from '../../queries.js'
import { selectAccountCatalog } from '../../domain/account-availability.js'
import { stageAccountAvailability } from '../../data/account-availability.js'
import { createManagementFormOptions, managementScope, sameManagementScope } from './management.js'
import {
	createFinancePersistence,
	type FinanceTransactionDb
} from '../persistence/domain-transaction.js'
import { createFinanceFormFeedback, financeFormReasonText } from '../forms/localization.js'
import { m } from '../../paraglide/messages.js'
import type {
	ManagementObservation,
	ManagementScope,
	ManagementReason
} from '../../contracts/management-contract.js'
import type {
	FormOperationInput,
	FormOperationResult,
	FormObservation
} from '../../contracts/form-contract.js'

const selectionSchema = z.strictObject({
	accountId: z.uuid(),
	categoryIds: z.array(z.uuid()),
	tagIds: z.array(z.uuid())
})
type Values = z.output<typeof selectionSchema>
type Input = FormOperationInput<Values, ManagementScope, ManagementObservation>
type Result = FormOperationResult<undefined, ManagementReason>

/** Scoped form and native transaction owners retain cancellation, settlement and rollback. */
export function createAccountCatalogFormOptions(dependencies: {
	binding: object
	observe: () => ManagementObservation
	db: FinanceTransactionDb
	isCurrent: () => boolean
}) {
	const persistence = createFinancePersistence(dependencies.db, {
		parse: (input: Input) => ({
			...input,
			request: { ...input.request, values: selectionSchema.parse(input.request.values) }
		}),
		identity: (input) => ({ operationId: input.request.values.accountId }),
		isCurrentObservation: (input, observation: FormObservation<ManagementObservation>) =>
			dependencies.isCurrent() &&
			sameManagementScope(input.request.scope, managementScope(observation.facts)) &&
			selectAccountCatalog(observation.facts, input.request.values) !== null,
		transaction: {
			readLocal: async (tx, { draft }: { draft: Input }) => {
				const organizationId = draft.request.scope.organizationId
				if (!organizationId) throw new Error('Missing authorized workspace')
				const accountId = draft.request.values.accountId
				const [accounts, categories, tags, accountCategories, accountTags] = await settledReads([
					relatedRead(() => tx.all(app.accounts.where({ organizationId, id: accountId }))),
					relatedRead(() => tx.all(app.categories.where({ organizationId }))),
					relatedRead(() => tx.all(app.tags.where({ organizationId }))),
					relatedRead(() => tx.all(app.accountCategories.where({ organizationId, accountId }))),
					relatedRead(() => tx.all(app.accountTags.where({ organizationId, accountId })))
				])
				return {
					...draft.observation.facts,
					accounts,
					categories,
					tags,
					accountCategories,
					accountTags
				}
			},
			assess: (facts, { draft }) => {
				const plan = selectAccountCatalog(facts, draft.request.values)
				if (!dependencies.isCurrent() || !plan)
					return { outcome: 'blocked', reason: 'unavailableReference' }
				if (plan.categoryIds.length === 0 && plan.tagIds.length === 0)
					return { outcome: 'observed', receipt: { id: plan.accountId } }
				return { outcome: 'eligible' }
			},
			stage: (tx, { draft }, facts) => {
				const plan = selectAccountCatalog(facts, draft.request.values)
				if (!dependencies.isCurrent() || !plan) throw new Error('Finance catalog scope expired')
				stageAccountAvailability(tx, plan)
				return { id: plan.accountId }
			}
		},
		finish: (_input, result): Result =>
			result.outcome === 'succeeded'
				? { outcome: 'succeeded', value: undefined, settlement: 'locallyPersisted' }
				: result.outcome === 'failed'
					? { outcome: 'failed', code: 'operationFailed', settlement: result.settlement }
					: { outcome: result.outcome, settlement: result.settlement }
	})
	return {
		...createManagementFormOptions(dependencies)<
			Values,
			undefined,
			SnapshotFrom<typeof persistence>
		>({
			schema: selectionSchema,
			successContent: 'retain',
			assessmentObservation: ({ request, observation }) => ({
				...observation.facts,
				intent: { kind: 'shareCatalog', ...request.values }
			}),
			persistence
		}),
		feedback: createFinanceFormFeedback<undefined, ManagementReason>({
			subject: () => m['nouns.account']({ count: 1 }),
			reasonText: financeFormReasonText,
			invalidMessages: () => [m['forms.unavailable_reference']()]
		})
	}
}
