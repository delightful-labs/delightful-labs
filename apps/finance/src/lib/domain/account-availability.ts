import type { AccountCategory, AccountTag, Category, Tag, OrganizationMember } from '../queries.js'
import { canWriteAccount, isWorkspaceAdmin } from './organization-permissions.js'

export type AccountAvailability = {
	accountCategories: readonly AccountCategory[]
	accountTags: readonly AccountTag[]
}

type Access = AccountAvailability & {
	organizationId: string | null
	membership: OrganizationMember | null | undefined
	grants: Parameters<typeof canWriteAccount>[3]
}

export function categoryAvailableForAccount(facts: Access, categoryId: string, accountId: string) {
	return (
		isWorkspaceAdmin(facts.membership, facts.organizationId) ||
		facts.accountCategories.some(
			(link) =>
				link.organizationId === facts.organizationId &&
				link.accountId === accountId &&
				link.categoryId === categoryId
		)
	)
}

export function tagAvailableForAccount(facts: Access, tagId: string, accountId: string) {
	return (
		isWorkspaceAdmin(facts.membership, facts.organizationId) ||
		facts.accountTags.some(
			(link) =>
				link.organizationId === facts.organizationId &&
				link.accountId === accountId &&
				link.tagId === tagId
		)
	)
}

export function canManageCategory(facts: Access, categoryId: string) {
	return (
		isWorkspaceAdmin(facts.membership, facts.organizationId) ||
		facts.accountCategories.some(
			(link) =>
				link.categoryId === categoryId &&
				link.organizationId === facts.organizationId &&
				canWriteAccount(facts.membership, facts.organizationId, link.accountId, facts.grants)
		)
	)
}

export function canManageTag(facts: Access, tagId: string) {
	return (
		isWorkspaceAdmin(facts.membership, facts.organizationId) ||
		facts.accountTags.some(
			(link) =>
				link.tagId === tagId &&
				link.organizationId === facts.organizationId &&
				canWriteAccount(facts.membership, facts.organizationId, link.accountId, facts.grants)
		)
	)
}

export function categoriesForAccount(
	facts: Access & { categories: readonly Category[] },
	accountId: string
) {
	return facts.categories.filter(
		(category) =>
			category.organizationId === facts.organizationId &&
			categoryAvailableForAccount(facts, category.id, accountId)
	)
}

export function tagsForAccount(facts: Access & { tags: readonly Tag[] }, accountId: string) {
	return facts.tags.filter(
		(tag) =>
			tag.organizationId === facts.organizationId &&
			tagAvailableForAccount(facts, tag.id, accountId)
	)
}

type SystemCategory = Pick<Category, 'id' | 'organizationId' | 'kind' | 'isSystem' | 'deleted'> & {
	systemPurpose?: 'transfer' | null | undefined
	archivedAt: Date | number | null
}

export function systemCategoriesForAccount(
	categories: readonly SystemCategory[],
	organizationId: string,
	preferredIds: readonly string[] = []
) {
	const available = categories.filter(
		(category) =>
			category.organizationId === organizationId &&
			category.isSystem &&
			category.systemPurpose !== 'transfer' &&
			!category.deleted &&
			category.archivedAt === null
	)
	return ['expense', 'income'].flatMap((kind) => {
		const category =
			available.find((row) => row.kind === kind && preferredIds.includes(row.id)) ??
			available.find((row) => row.kind === kind)
		return category ? [category] : []
	})
}

/** Required defaults are linked once when an account is created. Existing identities remain intact. */
export function requiredAccountCategoryIds(
	categories: readonly SystemCategory[],
	organizationId: string
) {
	const defaults = systemCategoriesForAccount(categories, organizationId)
	if (defaults.length !== 2) throw new Error('Required account category unavailable')
	return defaults.map((category) => category.id)
}

export type AccountAvailabilityPlan = Readonly<{
	organizationId: string
	accountId: string
	categoryIds: readonly string[]
	tagIds: readonly string[]
}>

/** Owners explicitly expose existing definitions; linked tag categories travel with them. */
export function selectAccountCatalog(
	facts: Access & {
		accounts: readonly { id: string; organizationId: string; archivedAt: Date | null }[]
		categories: readonly Category[]
		tags: readonly Tag[]
	},
	selection: { accountId: string; categoryIds: readonly string[]; tagIds: readonly string[] }
): AccountAvailabilityPlan | null {
	const organizationId = facts.organizationId
	if (!organizationId || !isWorkspaceAdmin(facts.membership, organizationId)) return null
	if (
		!facts.accounts.some(
			(row) =>
				row.id === selection.accountId &&
				row.organizationId === organizationId &&
				row.archivedAt === null
		)
	)
		return null
	const tags = selection.tagIds.map((id) =>
		facts.tags.find(
			(row) => row.id === id && row.organizationId === organizationId && row.archivedAt === null
		)
	)
	if (tags.some((row) => !row)) return null
	const categoryIds = [
		...new Set([
			...selection.categoryIds,
			...tags.flatMap((tag) => (tag?.categoryId ? [tag.categoryId] : []))
		])
	]
	if (
		!categoryIds.every((id) =>
			facts.categories.some(
				(row) =>
					row.id === id &&
					row.organizationId === organizationId &&
					!row.deleted &&
					row.archivedAt === null
			)
		)
	)
		return null
	if (
		!tags.every(
			(tag) =>
				!tag?.categoryId ||
				facts.categories.some((row) => row.id === tag.categoryId && row.kind === tag.kind)
		)
	)
		return null
	return missingAccountAvailability(facts, {
		organizationId,
		accountId: selection.accountId,
		categoryIds,
		tagIds: selection.tagIds
	})
}

/** Missing local links are safe additions, never evidence of global absence or authority. */
export function missingAccountAvailability(
	facts: AccountAvailability,
	selection: AccountAvailabilityPlan
): AccountAvailabilityPlan {
	return {
		...selection,
		categoryIds: [...new Set(selection.categoryIds)].filter(
			(categoryId) =>
				!facts.accountCategories.some(
					(link) =>
						link.organizationId === selection.organizationId &&
						link.accountId === selection.accountId &&
						link.categoryId === categoryId
				)
		),
		tagIds: [...new Set(selection.tagIds)].filter(
			(tagId) =>
				!facts.accountTags.some(
					(link) =>
						link.organizationId === selection.organizationId &&
						link.accountId === selection.accountId &&
						link.tagId === tagId
				)
		)
	}
}
