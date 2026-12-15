import { stableUuid } from './stable-uuid.js'
/** Legacy catalog ownership is input provenance only. Never merge definitions by name. */
export type LegacyAvailabilitySource = {
	accounts: readonly {
		id: string
		organizationId: string
		catalogScope?: 'account' | null | undefined
	}[]
	categories: readonly {
		id: string
		organizationId: string
		catalogAccountId?: string | null | undefined
		isSystem: boolean
	}[]
	tags: readonly {
		id: string
		organizationId: string
		catalogAccountId?: string | null | undefined
		categoryId: string | null
	}[]
	transactions: readonly { id: string; accountId: string; categoryId: string }[]
	transactionTags: readonly {
		id: string
		transactionId: string
		tagId: string
		assigned?: boolean | undefined
	}[]
}
export function legacyAccountAvailability(source: LegacyAvailabilitySource) {
	return source.accounts.map((account) => {
		const transactions = source.transactions.filter(
			(transaction) => transaction.accountId === account.id
		)
		const transactionIds = new Set(transactions.map((transaction) => transaction.id))
		const tagIds = new Set(
			source.transactionTags
				.filter(
					(assignment) =>
						assignment.assigned !== false && transactionIds.has(assignment.transactionId)
				)
				.map((assignment) => assignment.tagId)
		)
		const scopeId = account.catalogScope === 'account' ? account.id : null
		const tags = source.tags.filter(
			(tag) =>
				tag.organizationId === account.organizationId &&
				(tag.catalogAccountId ?? null) === scopeId &&
				(scopeId !== null || tagIds.has(tag.id))
		)
		const categoryIds = new Set([
			...transactions.map((transaction) => transaction.categoryId),
			...tags.flatMap((tag) => (tag.categoryId === null ? [] : [tag.categoryId]))
		])
		return {
			organizationId: account.organizationId,
			accountId: account.id,
			categoryIds: source.categories
				.filter(
					(category) =>
						category.organizationId === account.organizationId &&
						(category.catalogAccountId ?? null) === scopeId &&
						(scopeId !== null || category.isSystem || categoryIds.has(category.id))
				)
				.map((category) => category.id),
			tagIds: tags.map((tag) => tag.id)
		}
	})
}

/** Deterministic preparation from the coherent pre-cutover snapshot; performs no database writes. */
export async function prepareLegacyAccountAvailability(source: LegacyAvailabilitySource) {
	const availability = legacyAccountAvailability(source)
	const accountCategories = await Promise.all(
		availability.flatMap((account) =>
			account.categoryIds.map(async (categoryId) => ({
				id: await stableUuid(account.accountId, 'category:' + categoryId),
				organizationId: account.organizationId,
				accountId: account.accountId,
				categoryId
			}))
		)
	)
	const accountTags = await Promise.all(
		availability.flatMap((account) =>
			account.tagIds.map(async (tagId) => ({
				id: await stableUuid(account.accountId, 'tag:' + tagId),
				organizationId: account.organizationId,
				accountId: account.accountId,
				tagId
			}))
		)
	)
	return { accountCategories, accountTags }
}

export function copyLegacyAvailabilitySource(
	source: LegacyAvailabilitySource
): LegacyAvailabilitySource {
	return {
		accounts: source.accounts.map(({ id, organizationId, catalogScope }) => ({
			id,
			organizationId,
			catalogScope: catalogScope ?? null
		})),
		categories: source.categories.map(({ id, organizationId, catalogAccountId, isSystem }) => ({
			id,
			organizationId,
			catalogAccountId: catalogAccountId ?? null,
			isSystem
		})),
		tags: source.tags.map(({ id, organizationId, catalogAccountId, categoryId }) => ({
			id,
			organizationId,
			catalogAccountId: catalogAccountId ?? null,
			categoryId
		})),
		transactions: source.transactions.map(({ id, accountId, categoryId }) => ({
			id,
			accountId,
			categoryId
		})),
		transactionTags: source.transactionTags.map(({ id, transactionId, tagId, assigned }) => ({
			id,
			transactionId,
			tagId,
			assigned: assigned ?? true
		}))
	}
}
