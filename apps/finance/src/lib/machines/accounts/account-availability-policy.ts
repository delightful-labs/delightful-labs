import { systemCategoriesForAccount } from '../../domain/account-availability.js'
import { required } from '../../domain/required.js'
import { initialTransition, setup, types } from 'xstate'

export type AccountAvailabilityFacts = Readonly<{
	organizationId: string
	accountId: string
	categories: readonly {
		id: string
		organizationId: string
		kind: 'expense' | 'income'
		isSystem: boolean
		systemPurpose?: 'transfer' | null | undefined
		deleted: boolean
		archivedAt: number | null
	}[]
	tags: readonly {
		id: string
		organizationId: string
		kind: 'expense' | 'income'
		categoryId: string | null
	}[]
	transactions: readonly { categoryId: string; kind: 'expense' | 'income' }[]
	assignments: readonly { tagId: string; assigned: boolean }[]
	categoryIds: readonly string[]
	tagIds: readonly string[]
}>
export type { AccountAvailabilityPlan } from '../../domain/account-availability.js'
import type { AccountAvailabilityPlan } from '../../domain/account-availability.js'
type Result =
	{ outcome: 'ready'; additions: readonly AccountAvailabilityPlan[] } | { outcome: 'blocked' }
function referencesMatch(facts: AccountAvailabilityFacts) {
	return (
		facts.transactions.every((transaction) =>
			facts.categories.some(
				(category) =>
					category.id === transaction.categoryId &&
					category.organizationId === facts.organizationId &&
					category.kind === transaction.kind
			)
		) &&
		facts.assignments.every(
			(assignment) =>
				!assignment.assigned ||
				facts.tags.some(
					(tag) => tag.id === assignment.tagId && tag.organizationId === facts.organizationId
				)
		) &&
		systemCategoriesForAccount(facts.categories, facts.organizationId, facts.categoryIds).length ===
			2
	)
}
function availabilityAdditions(facts: AccountAvailabilityFacts): AccountAvailabilityPlan {
	const tags = facts.tags.filter((tag) =>
		facts.assignments.some((assignment) => assignment.assigned && assignment.tagId === tag.id)
	)
	const usedCategoryIds = new Set([
		...facts.transactions.map((transaction) => transaction.categoryId),
		...systemCategoriesForAccount(facts.categories, facts.organizationId, facts.categoryIds).map(
			(category) => category.id
		),
		...tags.flatMap((tag) => (tag.categoryId === null ? [] : [tag.categoryId]))
	])
	return {
		organizationId: facts.organizationId,
		accountId: facts.accountId,
		categoryIds: facts.categories
			.filter(
				(category) =>
					category.organizationId === facts.organizationId &&
					usedCategoryIds.has(category.id) &&
					!facts.categoryIds.includes(category.id)
			)
			.map((category) => category.id),
		tagIds: tags.filter((tag) => !facts.tagIds.includes(tag.id)).map((tag) => tag.id)
	}
}

/** First sharing grants availability to existing identities; it never rewrites financial history. */
export const accountAvailabilityPolicy = setup({
	schemas: {
		input: types<AccountAvailabilityFacts>(),
		context: types<{ facts: AccountAvailabilityFacts; result: Result | undefined }>(),
		output: types<Result>()
	}
}).createMachine({
	id: 'finance-account-availability-policy',
	context: ({ input }) => ({ facts: input, result: undefined }),
	initial: 'checkingReferences',
	output: ({ context }) => required(context.result),
	states: {
		checkingReferences: {
			type: 'choice',
			choice: ({ context }) =>
				referencesMatch(context.facts) ? { target: 'ready' } : { target: 'blocked' }
		},
		ready: {
			type: 'final',
			entry: ({ context }) => ({
				context: { result: { outcome: 'ready', additions: [availabilityAdditions(context.facts)] } }
			})
		},
		blocked: { type: 'final', entry: () => ({ context: { result: { outcome: 'blocked' } } }) }
	}
})
export function assessAccountAvailability(facts: AccountAvailabilityFacts): Result {
	return required(initialTransition(accountAvailabilityPolicy, facts)[0].output)
}
