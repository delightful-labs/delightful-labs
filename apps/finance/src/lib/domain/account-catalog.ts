import type { Account, Category, Tag } from '../queries.js'

/** A namespace is native account data. Presentation receives already selected entries. */
export function accountCatalogId(account: Pick<Account, 'id' | 'catalogScope'>) {
	return account.catalogScope === 'account' ? account.id : null
}

export function entriesForAccount<
	Entry extends Pick<Category | Tag, 'organizationId' | 'catalogAccountId'>
>(entries: readonly Entry[], account: Pick<Account, 'id' | 'organizationId' | 'catalogScope'>) {
	return entries.filter(
		(entry) =>
			entry.organizationId === account.organizationId &&
			entry.catalogAccountId === accountCatalogId(account)
	)
}
