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
import { canEditCatalog } from '#lib/domain/organization-permissions.js'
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

function editableCatalog(facts: ManagementObservation, catalogAccountId: string | null) {
	return (
		canEditCatalog(facts.membership, facts.organizationId, catalogAccountId, facts.grants) &&
		(catalogAccountId === null ||
			facts.accounts.some(
				(row) =>
					row.id === catalogAccountId &&
					row.organizationId === facts.organizationId &&
					row.catalogScope === 'account'
			))
	)
}

export function managementCatalogs(facts: ManagementObservation, workspaceName: string) {
	return [
		...(editableCatalog(facts, null) ? [{ catalogAccountId: null, name: workspaceName }] : []),
		...facts.accounts
			.filter((row) => editableCatalog(facts, row.id))
			.map((row) => ({ catalogAccountId: row.id, name: row.name }))
	].map((catalog) => ({
		...catalog,
		categories: facts.categories.filter(
			(row) => row.catalogAccountId === catalog.catalogAccountId && row.archivedAt === null
		)
	}))
}

function intentCatalog(facts: ManagementObservation) {
	const intent = facts.intent
	if (intent?.kind === 'archiveCategory')
		return facts.categories.find((row) => row.id === intent.id)?.catalogAccountId ?? null
	if (intent?.kind === 'archiveTag')
		return facts.tags.find((row) => row.id === intent.id)?.catalogAccountId ?? null
	return intent?.catalogAccountId ?? null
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
					const catalogAccountId = intentCatalog(f)
					if (!f.sessionReady || !f.identityId || f.binding !== binding)
						return { target: 'sessionUnavailable' }
					if (!f.organizationId) return { target: 'selectWorkspace' }
					if (f.failed) return { target: 'loadFailed' }
					if (f.loading) return { target: 'loading' }
					if (
						f.membership?.userId !== f.identityId ||
						(intent
							? !editableCatalog(f, catalogAccountId)
							: !editableCatalog(f, null) &&
								!f.accounts.some((account) => editableCatalog(f, account.id)))
					)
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
									row.catalogAccountId === catalogAccountId &&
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
						intent.action === 'delete' &&
						catalogAccountId === null &&
						f.membership?.role !== 'owner' &&
						f.membership?.role !== 'admin'
					)
						return { target: 'readOnly' }
					if (
						intent?.kind === 'archiveTag' &&
						(intent.action === 'rename' || intent.action === 'restore')
					) {
						const tag = f.tags.find((tag) => tag.id === intent.id)
						if (
							tag &&
							tagNameCollision(
								f.tags.filter((row) => row.catalogAccountId === catalogAccountId),
								tag.kind,
								intent.name ?? tag.name,
								tag.id
							)
						)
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
								category.catalogAccountId === catalogAccountId &&
								category.archivedAt === null
						)
					)
						return { target: 'unavailableReference' }
					if (
						intent?.kind === 'createTag' &&
						tagNameCollision(
							f.tags.filter(
								(tag) =>
									tag.organizationId === f.organizationId &&
									tag.catalogAccountId === catalogAccountId
							),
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
								category.catalogAccountId === catalogAccountId &&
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
	action: 'archive' | 'delete' = 'archive'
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
