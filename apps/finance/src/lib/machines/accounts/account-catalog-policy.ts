import { initialTransition, setup, types } from 'xstate'

type Category = Readonly<{
	id: string
	organizationId: string
	catalogAccountId: string | null
	name: string
	kind: 'expense' | 'income'
	isSystem: boolean
	deleted: boolean
	archivedAt: number | null
}>
type Tag = Readonly<{
	id: string
	organizationId: string
	catalogAccountId: string | null
	name: string
	kind: 'expense' | 'income'
	categoryId: string | null
	archivedAt: number | null
}>
export type AccountCatalogFacts = Readonly<{
	organizationId: string
	accountId: string
	scope: 'account' | null
	categories: readonly Category[]
	tags: readonly Tag[]
	transactions: readonly { id: string; categoryId: string; kind: 'expense' | 'income' }[]
	assignments: readonly { id: string; tagId: string; assigned: boolean }[]
}>
export type AccountCatalogCopy = Readonly<{
	organizationId: string
	accountId: string
	existingCategoryIds: readonly string[]
	existingTagIds: readonly string[]
	categories: readonly Category[]
	tags: readonly Tag[]
	transactions: readonly { id: string; categoryId: string }[]
	assignments: readonly { id: string; tagId: string }[]
}>
type Result = { outcome: 'ready'; copies: readonly AccountCatalogCopy[] } | { outcome: 'blocked' }
type Context = {
	facts: AccountCatalogFacts
	categories: readonly Category[]
	tags: readonly Tag[]
	result: Result | undefined
}
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing catalog policy fact')
	return value
}
const inCatalog = (scope: string | null, facts: AccountCatalogFacts) =>
	scope === facts.accountId || (facts.scope === null && scope === null)
function usedTags(facts: AccountCatalogFacts) {
	// Native unassignment retains the link with assigned=false. That retained
	// relationship must not publish a removed workspace tag or its private parent.
	const ids = new Set(facts.assignments.filter((row) => row.assigned).map((row) => row.tagId))
	return facts.tags.filter(
		(tag) =>
			tag.organizationId === facts.organizationId &&
			inCatalog(tag.catalogAccountId, facts) &&
			(ids.has(tag.id) || tag.catalogAccountId === facts.accountId)
	)
}
function usedCategories(facts: AccountCatalogFacts, tags: readonly Tag[]) {
	const ids = new Set([
		...facts.transactions.map((row) => row.categoryId),
		...tags.flatMap((row) => (row.categoryId === null ? [] : [row.categoryId]))
	])
	return facts.categories.filter(
		(category) =>
			category.organizationId === facts.organizationId &&
			inCatalog(category.catalogAccountId, facts) &&
			(ids.has(category.id) || category.isSystem || category.catalogAccountId === facts.accountId)
	)
}
function sourceReferencesMatch(facts: AccountCatalogFacts) {
	return (
		facts.transactions.every((transaction) =>
			facts.categories.some(
				(category) =>
					category.id === transaction.categoryId &&
					category.organizationId === facts.organizationId &&
					category.kind === transaction.kind &&
					inCatalog(category.catalogAccountId, facts)
			)
		) &&
		facts.assignments.every(
			(link) =>
				!link.assigned ||
				facts.tags.some(
					(tag) =>
						tag.id === link.tagId &&
						tag.organizationId === facts.organizationId &&
						inCatalog(tag.catalogAccountId, facts)
				)
		)
	)
}

/** Pure first-sharing policy: preserve already isolated catalogs, otherwise copy
 * used history/supporting parents and system categories without touching private originals. */
export const accountCatalogPolicy = setup({
	schemas: {
		input: types<AccountCatalogFacts>(),
		context: types<Context>(),
		output: types<Result>()
	}
}).createMachine({
	id: 'finance-account-catalog-policy',
	context: ({ input }) => ({ facts: input, categories: [], tags: [], result: undefined }),
	initial: 'checkingReferences',
	output: ({ context }) => required(context.result),
	states: {
		checkingReferences: {
			type: 'choice',
			choice: ({ context }) =>
				sourceReferencesMatch(context.facts)
					? { target: 'selectingEntries' }
					: { target: 'blocked' }
		},
		selectingEntries: {
			always: ({ context }) => {
				const tags = usedTags(context.facts)
				return {
					target: 'checkingSystemCategories',
					context: { tags, categories: usedCategories(context.facts, tags) }
				}
			}
		},
		checkingSystemCategories: {
			type: 'choice',
			choice: ({ context }) =>
				['expense', 'income'].every(
					(kind) =>
						context.categories.filter(
							(row) => row.isSystem && !row.deleted && row.kind === kind && row.archivedAt === null
						).length === 1
				)
					? { target: 'checkingTagParents' }
					: { target: 'blocked' }
		},
		checkingTagParents: {
			type: 'choice',
			choice: ({ context }) =>
				context.tags.every(
					(tag) =>
						tag.categoryId === null ||
						context.categories.some(
							(category) =>
								category.id === tag.categoryId &&
								category.kind === tag.kind &&
								category.catalogAccountId === tag.catalogAccountId
						)
				)
					? { target: 'selectingScope' }
					: { target: 'blocked' }
		},
		selectingScope: {
			type: 'choice',
			choice: ({ context }) =>
				context.facts.scope === 'account'
					? { target: 'alreadyIsolated' }
					: { target: 'copyingCatalog' }
		},
		alreadyIsolated: {
			type: 'final',
			entry: () => ({ context: { result: { outcome: 'ready', copies: [] } } })
		},
		copyingCatalog: {
			type: 'final',
			entry: ({ context }) => ({
				context: {
					result: {
						outcome: 'ready',
						copies: [
							{
								organizationId: context.facts.organizationId,
								accountId: context.facts.accountId,
								existingCategoryIds: context.categories
									.filter((row) => row.catalogAccountId === context.facts.accountId)
									.map((row) => row.id),
								existingTagIds: context.tags
									.filter((row) => row.catalogAccountId === context.facts.accountId)
									.map((row) => row.id),
								categories: context.categories.filter((row) => row.catalogAccountId === null),
								tags: context.tags.filter((row) => row.catalogAccountId === null),
								transactions: context.facts.transactions.map(({ id, categoryId }) => ({
									id,
									categoryId
								})),
								assignments: context.facts.assignments
									.filter((link) => context.tags.some((tag) => tag.id === link.tagId))
									.map(({ id, tagId }) => ({ id, tagId }))
							}
						]
					}
				}
			})
		},
		blocked: { type: 'final', entry: () => ({ context: { result: { outcome: 'blocked' } } }) }
	}
})

export function assessAccountCatalog(facts: AccountCatalogFacts): Result {
	return required(initialTransition(accountCatalogPolicy, facts)[0].output)
}
