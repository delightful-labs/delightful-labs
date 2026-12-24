import type { Category, Tag, OrganizationMember, Account } from '../queries.js'
import type { ScopedFormView } from './form-contract.js'
export type ManagementScope = {
	identityId: string | null
	organizationId: string | null
	binding: object | null
}
export const MANAGEMENT_REASON = Object.freeze({
	sessionUnavailable: 'sessionUnavailable',
	selectWorkspace: 'selectWorkspace',
	loading: 'loading',
	loadFailed: 'loadFailed',
	readOnly: 'readOnly',
	unavailableReference: 'unavailableReference',
	protectedRecord: 'protectedRecord',
	duplicateName: 'duplicateName'
})
export type ManagementReason = (typeof MANAGEMENT_REASON)[keyof typeof MANAGEMENT_REASON]

export type ManagementObservation = ManagementScope &
	import('../domain/account-availability.js').AccountAvailability & {
		sessionReady: boolean
		membership: OrganizationMember | null | undefined
		loading: boolean
		failed: boolean
		categories: readonly Category[]
		tags: readonly Tag[]
		accounts: readonly Account[]
		grants: readonly (import('./transaction-entry-contract.js').TransactionEntryObservation['grants'][number] & {
			sharingBundle?: import('../validation/accounts.js').AccountSharingBundle | null
		})[]
		intent?:
			| {
					kind: 'renameAccount'
					accountId: string
					organizationId: string
			  }
			| {
					kind: 'shareCatalog'
					accountId: string
					categoryIds: readonly string[]
					tagIds: readonly string[]
			  }
			| {
					kind: 'archiveCategory'
					id: string
					organizationId: string
					action?: 'archive' | 'rename' | 'restore'
					name?: string
			  }
			| {
					kind: 'archiveTag'
					id: string
					organizationId: string
					action?: 'archive' | 'rename' | 'restore'
					name?: string
			  }
			| {
					kind: 'createCategory'
					name: string
					categoryKind: Category['kind']
					accountId?: string | null
			  }
			| {
					kind: 'createTag'
					name: string
					tagKind: Category['kind']
					categoryId: string | null
					accountId?: string | null
			  }
	}
export type ManagementView<Result> = ScopedFormView<Result, ManagementReason>

export type ClassificationManagementValue = {
	name: string
	action: 'archived' | 'saved'
}
