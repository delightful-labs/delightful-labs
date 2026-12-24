import type { SnapshotFrom } from 'xstate'
import { relatedRead, settledReads } from 'delightful-local-first/transactions/snapshot'
import { app } from '../../queries.js'
import { readAccountAccess } from '../../data/accounts.js'
import { accountRenameSchema } from '../../validation/accounts.js'
import { m } from '../../paraglide/messages.js'
import {
	canRenameAccount,
	createManagementFormOptions,
	managementScope,
	sameManagementScope
} from '../management/management.js'
import {
	createFinancePersistence,
	type FinanceTransactionDb
} from '../persistence/domain-transaction.js'
import { createFinanceFormFeedback, financeFormReasonText } from '../forms/localization.js'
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
import type { z } from 'zod'

type Values = z.output<typeof accountRenameSchema>
type Input = FormOperationInput<Values, ManagementScope, ManagementObservation>
type Result = FormOperationResult<{ name: string }, ManagementReason>

/** Scoped forms own admission; the shared transaction chart owns read, assess,
 * stage, commit, local settlement and interrupted-write draining. */
type Dependencies = {
	binding: object
	observe: () => ManagementObservation
	db: FinanceTransactionDb
	isCurrent: () => boolean
}

export function createAccountRenamePersistence(dependencies: Dependencies) {
	function eligible(input: Input, facts: ManagementObservation) {
		return (
			dependencies.isCurrent() &&
			sameManagementScope(input.request.scope, managementScope(facts)) &&
			input.request.values.organizationId === facts.organizationId &&
			canRenameAccount(facts, input.request.values.accountId)
		)
	}
	return createFinancePersistence(dependencies.db, {
		parse: (input: Input) => ({
			...input,
			request: { ...input.request, values: accountRenameSchema.parse(input.request.values) }
		}),
		identity: (input) => ({ operationId: input.request.values.accountId }),
		isCurrentObservation: (input, observation: FormObservation<ManagementObservation>) =>
			eligible(input, observation.facts),
		transaction: {
			readLocal: async (tx, { draft }: { draft: Input }) => {
				const { organizationId, accountId } = draft.request.values
				const identityId = draft.request.scope.identityId
				if (!identityId) throw new Error('Missing authorized identity')
				const [accounts, access] = await settledReads([
					relatedRead(() => tx.all(app.accounts.where({ organizationId, id: accountId }))),
					relatedRead(() => readAccountAccess(tx, { organizationId, identityId }))
				])
				return { ...draft.observation.facts, accounts, ...access }
			},
			assess: (facts, { draft }) =>
				eligible(draft, facts)
					? { outcome: 'eligible' }
					: { outcome: 'blocked', reason: 'readOnly' },
			stage: (tx, { draft }, facts) => {
				if (!eligible(draft, facts)) throw new Error('Account rename scope expired')
				const { accountId, name } = draft.request.values
				tx.update(app.accounts, accountId, { name })
				return { id: accountId }
			}
		},
		finish: (input, result): Result =>
			result.outcome === 'succeeded'
				? {
						outcome: 'succeeded',
						value: { name: input.request.values.name },
						settlement: 'locallyPersisted'
					}
				: result.outcome === 'failed'
					? { outcome: 'failed', code: 'operationFailed', settlement: result.settlement }
					: { outcome: result.outcome, settlement: result.settlement }
	})
}

export function createAccountRenameFormOptions(dependencies: Dependencies) {
	const persistence = createAccountRenamePersistence(dependencies)
	return {
		...createManagementFormOptions(dependencies)<
			Values,
			{ name: string },
			SnapshotFrom<typeof persistence>
		>({
			schema: accountRenameSchema,
			successContent: 'retain',
			assessmentObservation: ({ request, observation }) => ({
				...observation.facts,
				intent: {
					kind: 'renameAccount',
					accountId: request.values.accountId,
					organizationId: request.values.organizationId
				}
			}),
			persistence
		}),
		feedback: createFinanceFormFeedback<{ name: string }, ManagementReason>({
			subject: () => m['nouns.account']({ count: 1 }),
			reasonText: financeFormReasonText,
			invalidMessages: () => [
				m['forms.enter_subject']({
					subject: m['labels.subject_name']({ subject: m['nouns.account']({ count: 1 }) })
				})
			],
			successMessage: (value) =>
				m['status.saved_subject_name']({
					subject: m['nouns.account']({ count: 1 }),
					name: value.name
				})
		})
	}
}
