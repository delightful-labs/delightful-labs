import { isWorkspaceAdmin } from '../../domain/organization-permissions.js'
import { tagNameCollision as sharedTagNameCollision } from 'delightful-tags'
import type { Snapshot } from 'xstate'
import type { FormPersistence } from '../forms/scoped-form-write.js'
import { normalizedName } from '#lib/domain/names.js'
import type { z } from 'zod'
import { createSingleWriteFormOptions } from '../forms/scoped-form-policy.js'
import type {
	FormOperationInput,
	FormCapability,
	FormChildEvent,
	FormObservation
} from '#lib/contracts/form-contract.js'
import type {
	ManagementObservation,
	ManagementReason,
	ManagementScope
} from '#lib/contracts/management-contract.js'
import { canWriteAccount, canEditAccountSettings } from '#lib/domain/organization-permissions.js'
import {
	canManageCategory,
	selectAccountCatalog,
	canManageTag,
	categoriesForAccount
} from '../../domain/account-availability.js'
import { setup, types, initialTransition } from 'xstate'
import type { SnapshotFrom } from 'xstate'
import type { EventPayload } from '../../contracts/event-payload.js'

/** Finance selects its kind namespace; shared code owns name equivalence. */
export function tagNameCollision(
	tags: ManagementObservation['tags'],
	kind: ManagementObservation['tags'][number]['kind'],
	name: string,
	excludeId?: string
) {
	return sharedTagNameCollision(
		tags.filter((tag) => tag.kind === kind),
		name,
		excludeId
	)
}

export function managementScope(facts: ManagementObservation): ManagementScope {
	return {
		identityId: facts.identityId,
		organizationId: facts.organizationId,
		binding: facts.binding
	}
}
export function sameManagementScope(a: ManagementScope, b: ManagementScope) {
	return (
		a.identityId === b.identityId &&
		a.organizationId === b.organizationId &&
		a.binding === b.binding
	)
}

function canCreateInAccount(facts: ManagementObservation, accountId: string | null) {
	if (accountId === null) return isWorkspaceAdmin(facts.membership, facts.organizationId)
	return (
		facts.accounts.some(
			(account) =>
				account.id === accountId &&
				account.organizationId === facts.organizationId &&
				account.archivedAt === null
		) && canWriteAccount(facts.membership, facts.organizationId, accountId, facts.grants)
	)
}

export function managementAccounts(facts: ManagementObservation) {
	if (isWorkspaceAdmin(facts.membership, facts.organizationId)) return []
	return facts.accounts
		.filter((account) => canCreateInAccount(facts, account.id))
		.map((account) => ({
			accountId: account.id,
			name: account.name,
			categories: categoriesForAccount(facts, account.id).filter(
				(category) => !category.deleted && category.archivedAt === null
			)
		}))
}

function canManageIntent(facts: ManagementObservation) {
	const intent = facts.intent
	if (intent?.kind === 'renameAccount')
		return (
			intent.organizationId === facts.organizationId && canRenameAccount(facts, intent.accountId)
		)
	if (intent?.kind === 'shareCatalog') return selectAccountCatalog(facts, intent) !== null
	if (intent?.kind === 'archiveCategory') return canManageCategory(facts, intent.id)
	if (intent?.kind === 'archiveTag') return canManageTag(facts, intent.id)
	if (intent) return canCreateInAccount(facts, intent.accountId ?? null)
	return (
		canCreateInAccount(facts, null) ||
		facts.accounts.some((account) => canCreateInAccount(facts, account.id))
	)
}

export function canRenameAccount(facts: ManagementObservation, accountId: string) {
	return (
		facts.sessionReady &&
		!!facts.binding &&
		!!facts.identityId &&
		!!facts.organizationId &&
		!facts.loading &&
		!facts.failed &&
		facts.membership?.userId === facts.identityId &&
		facts.accounts.some(
			(account) =>
				account.id === accountId &&
				account.organizationId === facts.organizationId &&
				account.archivedAt === null
		) &&
		canEditAccountSettings(facts.membership, facts.organizationId, accountId, facts.grants)
	)
}
export function createManagementAvailability(binding: object) {
	const events0 = {
		INVALIDATE: types<EventPayload<FormChildEvent<ManagementObservation>, 'INVALIDATE'>>(),
		CANCEL: types<EventPayload<FormChildEvent<ManagementObservation>, 'CANCEL'>>(),
		SHUTDOWN: types<EventPayload<FormChildEvent<ManagementObservation>, 'SHUTDOWN'>>(),
		OBSERVE: types<EventPayload<FormChildEvent<ManagementObservation>, 'OBSERVE'>>()
	}

	return setup({
		schemas: {
			context: types<{ observation: FormObservation<ManagementObservation> }>(),
			events: events0,
			input: types<FormObservation<ManagementObservation>>()
		}
	}).createMachine({
		initial: 'checking',
		context: ({ input }) => ({ observation: input }),
		on: {
			OBSERVE: (args) => {
				return { target: '.checking', context: { observation: args.event.observation } }
			}
		},
		states: {
			checking: {
				type: 'choice',
				choice: ({ context }) => {
					const f = context.observation.facts,
						intent = f.intent
					if (!f.sessionReady || !f.identityId || f.binding !== binding)
						return { target: 'sessionUnavailable' }
					if (!f.organizationId) return { target: 'selectWorkspace' }
					if (f.failed) return { target: 'loadFailed' }
					if (f.loading) return { target: 'loading' }
					if (f.membership?.userId !== f.identityId || !canManageIntent(f))
						return { target: 'readOnly' }
					if (
						intent?.kind === 'archiveCategory' &&
						f.categories.some(
							(c) => c.id === intent.id && c.organizationId === f.organizationId && c.isSystem
						)
					)
						return { target: 'protectedRecord' }
					if (
						intent?.kind === 'archiveCategory' &&
						(intent.organizationId !== f.organizationId ||
							!f.categories.some(
								(c) =>
									c.id === intent.id &&
									c.organizationId === f.organizationId &&
									!c.deleted &&
									((intent.action ?? 'archive') !== 'archive' || c.archivedAt === null)
							))
					)
						return { target: 'unavailableReference' }
					if (
						intent?.kind === 'archiveCategory' &&
						(intent.action === 'rename' || intent.action === 'restore')
					) {
						const category = f.categories.find((row) => row.id === intent.id)
						if (
							category &&
							f.categories.some(
								(row) =>
									row.id !== category.id &&
									row.kind === category.kind &&
									!row.deleted &&
									row.archivedAt === null &&
									normalizedName(row.name) === normalizedName(intent.name ?? category.name)
							)
						)
							return { target: 'duplicateName' }
					}
					if (
						intent?.kind === 'archiveTag' &&
						(intent.organizationId !== f.organizationId ||
							!f.tags.some(
								(t) =>
									t.id === intent.id &&
									t.organizationId === f.organizationId &&
									((intent.action ?? 'archive') !== 'archive' || t.archivedAt === null)
							))
					)
						return { target: 'unavailableReference' }
					if (
						intent?.kind === 'archiveTag' &&
						(intent.action === 'rename' || intent.action === 'restore')
					) {
						const tag = f.tags.find((tag) => tag.id === intent.id)
						if (tag && tagNameCollision(f.tags, tag.kind, intent.name ?? tag.name, tag.id))
							return { target: 'duplicateName' }
					}
					if (
						intent?.kind === 'createTag' &&
						intent.categoryId !== null &&
						!f.categories.some(
							(category) =>
								category.id === intent.categoryId &&
								category.organizationId === f.organizationId &&
								category.kind === intent.tagKind &&
								category.archivedAt === null
						)
					)
						return { target: 'unavailableReference' }
					if (
						intent?.kind === 'createTag' &&
						tagNameCollision(
							f.tags.filter((tag) => tag.organizationId === f.organizationId),
							intent.tagKind,
							intent.name
						)
					)
						return { target: 'duplicateName' }
					if (
						intent?.kind === 'createCategory' &&
						f.categories.some(
							(category) =>
								category.organizationId === f.organizationId &&
								category.archivedAt === null &&
								category.kind === intent.categoryKind &&
								normalizedName(category.name) === normalizedName(intent.name)
						)
					)
						return { target: 'duplicateName' }
					return { target: 'ready' }
				}
			},
			sessionUnavailable: {},
			selectWorkspace: {},
			loadFailed: {},
			loading: {},
			readOnly: {},
			protectedRecord: {},
			unavailableReference: {},
			duplicateName: {},
			ready: {}
		}
	})
}
export function selectManagementAvailability(
	snapshot: SnapshotFrom<ReturnType<typeof createManagementAvailability>>
): FormCapability<ManagementScope, ManagementReason> {
	const { revision, facts } = snapshot.context.observation
	const state = snapshot.value
	if (state === 'checking') throw new Error('Unassessed management policy')
	return {
		revision,
		scope: managementScope(facts),
		readiness: state === 'ready' ? { kind: 'ready' } : { kind: 'blocked', reason: state }
	}
}
/** Uses exactly the same policy for each row as the pre-write assessment. */
export function selectManagementArchiveIds(
	facts: ManagementObservation,
	binding: object,
	kind: 'archiveCategory' | 'archiveTag',
	action: 'archive' | 'rename' = 'archive'
) {
	// Pure projection of the same guards through a resource-free chart.
	const machine = createManagementAvailability(binding)
	return (kind === 'archiveCategory' ? facts.categories : facts.tags)
		.filter((row) => {
			const snapshot = selectManagementAvailability(
				initialTransition(machine, {
					revision: 0,
					facts: {
						...facts,
						intent: { kind, id: row.id, organizationId: row.organizationId, action }
					}
				})[0]
			)
			return snapshot.readiness.kind === 'ready'
		})
		.map((row) => row.id)
}

/** Shared management policy binding; integrations supply each form's unique write and intent. */
export function createManagementFormOptions(dependencies: {
	binding: object
	observe: () => ManagementObservation
}) {
	const availability = createManagementAvailability(dependencies.binding)
	return function formOptions<
		Values,
		Result,
		PersistenceSnapshot extends Snapshot<
			import('../../contracts/form-contract.js').FormOperationResult<Result, ManagementReason>
		> = Snapshot<
			import('../../contracts/form-contract.js').FormOperationResult<Result, ManagementReason>
		>
	>(
		options: {
			schema: z.ZodType<Values>
			successContent: 'retain' | 'replace'
			assessmentObservation?: (
				input: FormOperationInput<Values, ManagementScope, ManagementObservation>
			) => ManagementObservation
		} & FormPersistence<
			Values,
			Result,
			ManagementReason,
			ManagementScope,
			ManagementObservation,
			PersistenceSnapshot
		>
	) {
		return createSingleWriteFormOptions<
			Values,
			Result,
			ManagementReason,
			ManagementScope,
			ManagementObservation,
			SnapshotFrom<typeof availability>,
			PersistenceSnapshot
		>({
			...options,
			mode: 'create',
			availability,
			selectAvailability: selectManagementAvailability,
			scopeOf: managementScope,
			sameScope: sameManagementScope,
			observe: dependencies.observe,
			classifyBlocked: (reason) =>
				reason === 'readOnly' || reason === 'protectedRecord' ? 'denied' : 'unavailable'
		})
	}
}
