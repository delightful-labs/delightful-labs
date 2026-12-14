import type { FormIssue } from '../../contracts/form-contract.js'
import { createFinanceFormFeedback, financeFormReasonText } from '../forms/localization.js'
import { m } from '../../paraglide/messages.js'
import { setup, types, type SnapshotFrom } from 'xstate'
import {
	createScopedFormMachine,
	selectScopedFormObservation,
	selectScopedFormView
} from '../forms/scoped-form.js'
import {
	workerClassificationForms,
	classificationForm,
	type ClassificationForm,
	type WorkerClassificationLabels,
	type WorkerFormCommand
} from '../../contracts/worker-forms.js'

import { createManagementFormOptions } from './management.js'
import { categoryFormSchema, categoryArchiveSchema } from '../../validation/categories.js'
import { tagFormSchema, tagArchiveSchema } from '../../validation/tags.js'
import type { Category, Tag } from '../../queries.js'
import type {
	ManagementObservation,
	ManagementReason,
	ClassificationManagementValue
} from '../../contracts/management-contract.js'
import type { z } from 'zod'
type Dependencies<Result, Values> = {
	binding: object
	observe: () => ManagementObservation
	create: (organizationId: string, values: Values) => Promise<Result>
}
export function createCategoryManagementFormOptions(
	dependencies: Dependencies<Category, z.output<typeof categoryFormSchema>> & {
		manage: (id: string, values: z.output<typeof categoryArchiveSchema>) => Promise<unknown>
	}
) {
	const formOptions = createManagementFormOptions(dependencies)

	const options = formOptions({
		schema: categoryFormSchema,
		successContent: 'replace',
		assessmentObservation: ({ request, observation }) => ({
			...observation.facts,
			intent: {
				kind: 'createCategory',
				name: request.values.name,
				categoryKind: request.values.kind,
				catalogAccountId: request.values.catalogAccountId ?? null
			}
		}),
		write: async ({ request }) => {
			const id = request.scope.organizationId
			if (id === null) throw new Error('Missing authorized workspace')
			return dependencies.create(id, request.values)
		}
	})
	const archiveOptions = formOptions({
		schema: categoryArchiveSchema,
		successContent: 'retain',
		assessmentObservation: ({ request, observation }) => ({
			...observation.facts,
			intent: {
				kind: 'archiveCategory',
				id: request.values.categoryId,
				organizationId: request.values.organizationId,
				...(request.values.action ? { action: request.values.action } : {}),
				...(request.values.name !== undefined ? { name: request.values.name } : {})
			}
		}),
		write: async ({ request, observation }) => {
			const row = observation.facts.categories.find((row) => row.id === request.values.categoryId)
			if (!row) throw new Error('Missing authorized record')
			await dependencies.manage(row.id, request.values)
			return {
				name: request.values.name ?? row.name,
				action: (request.values.action ?? 'archive') === 'archive' ? 'archived' : 'saved'
			} satisfies import('../../contracts/management-contract.js').ClassificationManagementValue
		}
	})
	return {
		create: { ...options, feedback: classificationFeedback<Category>('category', true) },
		archive: {
			...archiveOptions,
			feedback: classificationFeedback<ClassificationManagementValue>('category', false)
		}
	}
}

export function createTagManagementFormOptions(
	dependencies: Dependencies<Tag, z.output<typeof tagFormSchema>> & {
		persistence: ReturnType<typeof import('./tag-persistence.js').createTagManagementPersistence>
	}
) {
	const formOptions = createManagementFormOptions(dependencies)

	const options = formOptions({
		schema: tagFormSchema,
		successContent: 'replace',
		assessmentObservation: ({ request, observation }) => ({
			...observation.facts,
			intent: {
				kind: 'createTag',
				name: request.values.name,
				tagKind: request.values.kind,
				categoryId: request.values.categoryId,
				catalogAccountId: request.values.catalogAccountId ?? null
			}
		}),
		write: async ({ request }) => {
			const id = request.scope.organizationId
			if (id === null) throw new Error('Missing authorized workspace')
			return dependencies.create(id, request.values)
		}
	})
	const archiveOptions = formOptions<
		z.output<typeof tagArchiveSchema>,
		import('../../contracts/management-contract.js').ClassificationManagementValue,
		SnapshotFrom<ReturnType<typeof import('./tag-persistence.js').createTagManagementPersistence>>
	>({
		schema: tagArchiveSchema,
		successContent: 'retain',
		assessmentObservation: ({ request, observation }) => ({
			...observation.facts,
			intent: {
				kind: 'archiveTag',
				id: request.values.tagId,
				organizationId: request.values.organizationId,
				action: request.values.action,
				...(request.values.name !== undefined ? { name: request.values.name } : {})
			}
		}),
		persistence: dependencies.persistence
	})
	return {
		create: { ...options, feedback: classificationFeedback<Tag>('tag', true) },
		archive: {
			...archiveOptions,
			feedback: classificationFeedback<ClassificationManagementValue>('tag', false)
		}
	}
}

function classificationSubject(kind: 'category' | 'tag', count = 1): string {
	if (kind === 'category') return m['nouns.category']({ count })
	return m['nouns.tag']({ count })
}
function classificationValidation(
	kind: 'category' | 'tag',
	creating: boolean,
	issues: readonly FormIssue[]
): readonly string[] {
	const subject = classificationSubject(kind)
	if (kind === 'tag')
		return creating
			? [m['forms.enter_subject']({ subject: m['labels.subject_name']({ subject }) })]
			: []
	const name = m['forms.enter_subject']({ subject: m['labels.subject_name']({ subject }) })
	if (!creating || !issues.some((issue) => issue.path[0] === 'kind')) return [name]
	return [
		name,
		m['forms.select_subject']({
			subject: m['labels.subject_type']({ subject: m['nouns.transaction']({ count: 1 }) })
		})
	]
}
function classificationFeedback<Result extends { name: string; action?: 'archived' | 'saved' }>(
	kind: 'category' | 'tag',
	creating: boolean
) {
	return createFinanceFormFeedback<Result, ManagementReason>({
		subject: () => classificationSubject(kind),
		reasonText: financeFormReasonText,
		invalidMessages: (issues) => classificationValidation(kind, creating, issues),
		successMessage: (value) => {
			const input = { subject: classificationSubject(kind), name: value.name }
			if (value.action === 'archived') return m['status.archived_subject_name'](input)
			return m['status.saved_subject_name'](input)
		}
	})
}

function classificationCategoryLabel(row: Category | Tag, categories: readonly Category[]): string {
	const subject = m['nouns.category']({ count: 1 })
	if (!('categoryId' in row) || !row.categoryId) return m['labels.no_subject']({ subject })
	return (
		categories.find((category) => category.id === row.categoryId && !category.deleted)?.name ??
		m['status.unavailable_subject']({ subject })
	)
}

function classificationLabels(kind: 'category' | 'tag', observation: ManagementObservation) {
	const subject = ({ count }: { count: number }) => classificationSubject(kind, count)
	const rows =
		kind === 'category' ? observation.categories.filter((row) => !row.deleted) : observation.tags
	return {
		loading: m['status.loading_subject']({ subject: subject({ count: 2 }) }),
		error: m['errors.load_subject']({ subject: subject({ count: 2 }) }),
		form: {
			add: m['actions.add_subject']({ subject: subject({ count: 1 }) }),
			account: m['nouns.account']({ count: 1 }),
			name: m['labels.subject_name']({ subject: subject({ count: 1 }) }),
			kind: m['labels.subject_type']({ subject: m['nouns.transaction']({ count: 1 }) }),
			expense: m['nouns.expense']({ count: 2 }),
			income: m['nouns.income']({ count: 1 }),
			kindHelp: m['forms.select_subject']({
				subject: m['labels.subject_type']({ subject: m['nouns.transaction']({ count: 1 }) })
			}),
			category: m['nouns.category']({ count: 1 }),
			noCategory: m['labels.no_subject']({ subject: m['nouns.category']({ count: 1 }) })
		},
		name: subject({ count: 2 }),
		filter: m['labels.status_subject']({ subject: m['nouns.archive']({ count: 1 }) }),
		actions: m['labels.actions'](),
		search: m['actions.search_subject']({ subject: subject({ count: 2 }) }),
		active: m['archive_filter.active'](),
		archived: m['archive_filter.archived'](),
		all: m['archive_filter.all'](),
		save: m['actions.save'](),
		cancel: m['actions.cancel'](),
		empty: m['labels.no_subjects_yet']({ subjects: subject({ count: 2 }) }),
		kind: m['labels.subject_type']({ subject: m['nouns.transaction']({ count: 1 }) }),
		transactions: m['nouns.transaction']({ count: 2 }),
		tags: m['nouns.tag']({ count: 2 }),
		category: m['nouns.category']({ count: 1 }),
		rows: rows.map((row) => ({
			id: row.id,
			name: row.name,
			archived: !!row.archivedAt,
			kindLabel:
				row.kind === 'expense' ? m['nouns.expense']({ count: 2 }) : m['nouns.income']({ count: 1 }),
			categoryLabel: classificationCategoryLabel(row, observation.categories),
			actions: {
				edit: m['actions.edit_subject']({ subject: row.name }),
				archive: m['actions.archive_subject']({ subject: row.name }),
				restore: m['actions.restore_subject']({ subject: row.name }),
				delete: m['actions.delete_subject']({ subject: row.name })
			}
		}))
	}
}

/** One workspace-bound classification feature; scoped forms retain policy and writes. */
export function createClassificationOwner(options: {
	categories: ReturnType<typeof createCategoryManagementFormOptions>
	tags: ReturnType<typeof createTagManagementFormOptions>
}) {
	const createCategory = createScopedFormMachine(options.categories.create)
	const archiveCategory = createScopedFormMachine(options.categories.archive)
	const createTag = createScopedFormMachine(options.tags.create)
	const archiveTag = createScopedFormMachine(options.tags.archive)

	const logic = setup({
		schemas: {
			context: types<{ observation: ManagementObservation }>(),
			input: types<ManagementObservation>(),
			output: types<{ outcome: 'closed' }>(),
			meta: types<{
				labels?: (observation: ManagementObservation) => WorkerClassificationLabels
			}>(),
			events: {
				OBSERVE: types<{ observation: ManagementObservation }>(),
				CLASSIFICATION: types<{ form: ClassificationForm; command: WorkerFormCommand }>(),
				RESET: types(),
				SHUTDOWN: types()
			},
			children: {
				createCategory: types<import('xstate').ActorRefFrom<typeof createCategory>>(),
				archiveCategory: types<import('xstate').ActorRefFrom<typeof archiveCategory>>(),
				createTag: types<import('xstate').ActorRefFrom<typeof createTag>>(),
				archiveTag: types<import('xstate').ActorRefFrom<typeof archiveTag>>()
			}
		},
		actors: { createCategory, archiveCategory, createTag, archiveTag }
	}).createMachine({
		id: 'classification',
		initial: 'running',
		context: ({ input }) => ({ observation: input }),
		output: () => ({ outcome: 'closed' }),
		states: {
			running: {
				meta: {
					labels: (observation) => ({
						category: classificationLabels('category', observation),
						tag: classificationLabels('tag', observation)
					})
				},
				type: 'parallel',
				onDone: { target: 'closed' },
				states: {
					control: {
						initial: 'accepting',
						states: {
							accepting: {
								on: {
									'xstate.done.actor': ({ event }) =>
										classificationForm.options.some((form) => form === event.actorId)
											? { target: 'failed' }
											: undefined,
									OBSERVE: ({ event }, enq) => {
										for (const form of classificationForm.options) enq.sendTo(form, event)
										return { context: { observation: event.observation } }
									},
									CLASSIFICATION: ({ event }, enq) => enq.sendTo(event.form, event.command),
									RESET: ({ event }, enq) => {
										for (const form of classificationForm.options) enq.sendTo(form, event)
									},
									SHUTDOWN: ({ event }, enq) => {
										for (const form of classificationForm.options) enq.sendTo(form, event)
										return { target: 'draining' }
									}
								}
							},
							draining: { type: 'final' },
							// Keep sibling resource owners alive after an unexpected failure.
							failed: { id: 'classification-failed' }
						}
					},
					createCategory: {
						initial: 'active',
						invoke: {
							id: 'createCategory',
							src: 'createCategory',
							input: ({ context }) => context.observation,
							onSnapshot: {},
							onDone: { target: '.closed' },
							onError: { target: '#classification-failed' }
						},
						states: { active: {}, closed: { type: 'final' } }
					},
					archiveCategory: {
						initial: 'active',
						invoke: {
							id: 'archiveCategory',
							src: 'archiveCategory',
							input: ({ context }) => context.observation,
							onSnapshot: {},
							onDone: { target: '.closed' },
							onError: { target: '#classification-failed' }
						},
						states: { active: {}, closed: { type: 'final' } }
					},
					createTag: {
						initial: 'active',
						invoke: {
							id: 'createTag',
							src: 'createTag',
							input: ({ context }) => context.observation,
							onSnapshot: {},
							onDone: { target: '.closed' },
							onError: { target: '#classification-failed' }
						},
						states: { active: {}, closed: { type: 'final' } }
					},
					archiveTag: {
						initial: 'active',
						invoke: {
							id: 'archiveTag',
							src: 'archiveTag',
							input: ({ context }) => context.observation,
							onSnapshot: {},
							onDone: { target: '.closed' },
							onError: { target: '#classification-failed' }
						},
						states: { active: {}, closed: { type: 'final' } }
					}
				}
			},
			closed: { type: 'final' }
		}
	})
	/** Public projection of this owner's fixed invocations; no copied child lifecycle. */
	function selectReport(snapshot: SnapshotFrom<typeof logic>) {
		const createCategory = snapshot.children.createCategory?.getSnapshot()
		const archiveCategory = snapshot.children.archiveCategory?.getSnapshot()
		const createTag = snapshot.children.createTag?.getSnapshot()
		const archiveTag = snapshot.children.archiveTag?.getSnapshot()
		const observation = snapshot.context.observation
		const view =
			createCategory &&
			archiveCategory &&
			createTag &&
			archiveTag &&
			[createCategory, archiveCategory, createTag, archiveTag].every(
				(child) => selectScopedFormObservation(child) === observation
			)
				? workerClassificationForms.safeParse({
						labels: Object.values(snapshot.getMeta())
							.find((meta) => meta?.labels)
							?.labels?.(observation),
						createCategory: selectScopedFormView(createCategory, options.categories.create),
						archiveCategory: selectScopedFormView(archiveCategory, options.categories.archive),
						createTag: selectScopedFormView(createTag, options.tags.create),
						archiveTag: selectScopedFormView(archiveTag, options.tags.archive)
					})
				: undefined
		return {
			observation,
			failed: snapshot.matches({ running: { control: 'failed' } }) || view?.success === false,
			view: view?.success ? view.data : null
		}
	}
	return { logic, selectReport }
}
