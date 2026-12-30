import { m } from '../../paraglide/messages.js'
import { createFinanceFormFeedback, financeFormReasonText } from '../forms/localization.js'
import { TRANSACTION_SOURCE } from '#lib/domain/transaction-source.js'
import { PAYMENT_METHOD } from '#lib/domain/payment-method.js'
import { ORGANIZATION_ROLE } from '#lib/domain/organization-role.js'
import { EXPENSE, transactionPages } from '#lib/domain/transaction-kind.js'
import { createTransactionSubmissionMachine } from './transaction-submission.js'
import type { TransactionSaveDb } from './transaction-save.js'
import type { TransferMutationGateway } from '../transfers/internal-transfer-mutation-request.js'
import { workspaceHref } from '../../domain/workspace-routes.js'
import { parseAmountMinor } from '#lib/domain/money.js'
import { prepareTagSelection } from 'delightful-tags'
import type {
	FormCapability,
	FormChildEvent,
	FormObservation
} from '#lib/contracts/form-contract.js'
import type {
	TransactionEntryObservation,
	TransactionEntryReason,
	TransactionEntryScope
} from '#lib/contracts/transaction-entry-contract.js'
import { canWriteAccount } from '#lib/domain/organization-permissions.js'
import {
	categoryAvailableForAccount,
	tagAvailableForAccount,
	tagsForAccount
} from '../../domain/account-availability.js'
import { createSingleWriteFormOptions } from '../forms/scoped-form-policy.js'
import {
	independentTransactionFormSchema,
	defaultTransactionCategory,
	type TransactionSaveValues
} from '#lib/validation/transactions.js'
import type { AppTransaction, IncomePaymentMethod } from '#lib/domain/transaction.js'
import { z } from 'zod'
import { validateAttachmentSelection } from '#lib/domain/transaction-attachments.js'
import { setup, types } from 'xstate'
import type { SnapshotFrom } from 'xstate'
import type { EventPayload } from '../../contracts/event-payload.js'

export function transactionEntryScope(f: TransactionEntryObservation): TransactionEntryScope {
	return {
		identityId: f.identityId,
		organizationId: f.organizationId,
		binding: f.binding,
		kind: f.kind,
		...(f.transactionId === undefined ? {} : { transactionId: f.transactionId })
	}
}
export function sameTransactionEntryScope(a: TransactionEntryScope, b: TransactionEntryScope) {
	return (
		a.identityId === b.identityId &&
		a.organizationId === b.organizationId &&
		a.binding === b.binding &&
		a.kind === b.kind &&
		a.transactionId === b.transactionId
	)
}
export function writableTransactionAccounts<
	AccountRow extends TransactionEntryObservation['accounts'][number]
>(
	f: Omit<
		Pick<
			TransactionEntryObservation,
			'accounts' | 'organizationId' | 'membership' | 'identityId' | 'grants'
		>,
		'accounts'
	> & { accounts: readonly AccountRow[] }
) {
	return f.accounts.filter(
		(a) =>
			a.organizationId === f.organizationId &&
			a.archivedAt === null &&
			f.membership?.userId === f.identityId &&
			canWriteAccount(f.membership, f.organizationId, a.id, f.grants)
	)
}
export function applicableTransactionCategories(
	f: TransactionEntryObservation,
	accountId?: string
) {
	const accounts = writableTransactionAccounts(f).filter(
		(account) => accountId === undefined || account.id === accountId
	)
	return f.categories.filter(
		(c) =>
			c.organizationId === f.organizationId &&
			c.kind === f.kind &&
			c.archivedAt === null &&
			accounts.some(
				(account) =>
					categoryAvailableForAccount(f, c.id, account.id) ||
					Boolean(
						(f.transaction?.internalTransferId || f.transaction?.categoryId === c.id) &&
						c.isSystem &&
						c.systemPurpose === 'transfer'
					)
			)
	)
}
export function applicableTransactionTags(f: TransactionEntryObservation, accountId?: string) {
	const accounts = writableTransactionAccounts(f).filter(
		(account) => accountId === undefined || account.id === accountId
	)
	return f.tags.filter(
		(tag) =>
			tag.organizationId === f.organizationId &&
			tag.kind === f.kind &&
			tag.archivedAt === null &&
			accounts.some((account) => tagAvailableForAccount(f, tag.id, account.id))
	)
}

export function transactionAccountOptions(facts: TransactionEntryObservation) {
	return writableTransactionAccounts(facts).map((account) => {
		const categories = applicableTransactionCategories(facts, account.id)
		return {
			accountId: account.id,
			categories,
			defaultCategoryId:
				defaultTransactionCategory({
					organizationId: facts.organizationId,
					kind: facts.kind,
					categories
				})?.id ?? null,
			tagSuggestions: applicableTransactionTags(facts, account.id).map(({ id, name }) => ({
				id,
				name
			}))
		}
	})
}
export function createTransactionEntryAvailability(binding: object) {
	const events0 = {
		INVALIDATE: types<EventPayload<FormChildEvent<TransactionEntryObservation>, 'INVALIDATE'>>(),
		CANCEL: types<EventPayload<FormChildEvent<TransactionEntryObservation>, 'CANCEL'>>(),
		SHUTDOWN: types<EventPayload<FormChildEvent<TransactionEntryObservation>, 'SHUTDOWN'>>(),
		OBSERVE: types<EventPayload<FormChildEvent<TransactionEntryObservation>, 'OBSERVE'>>()
	}

	return setup({
		schemas: {
			context: types<{ observation: FormObservation<TransactionEntryObservation> }>(),
			events: events0,
			input: types<FormObservation<TransactionEntryObservation>>()
		},
		guards: {
			transactionUnavailable: ({ context }) =>
				Boolean(context.observation.facts.transactionId) && !context.observation.facts.transaction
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
				always: (args) => {
					if (
						(({
							context: {
								observation: { facts: f }
							}
						}) => !f.sessionReady || !f.identityId || f.binding !== binding)(args)
					) {
						return { target: 'sessionUnavailable' }
					}
					if (
						(({
							context: {
								observation: { facts: f }
							}
						}) => !f.organizationId)(args)
					) {
						return { target: 'selectWorkspace' }
					}
					if (
						(({
							context: {
								observation: { facts: f }
							}
						}) => f.failed)(args)
					) {
						return { target: 'loadFailed' }
					}
					if (
						(({
							context: {
								observation: { facts: f }
							}
						}) => f.loading)(args)
					) {
						return { target: 'loading' }
					}
					if (args.guards.transactionUnavailable(args)) {
						return { target: 'transactionUnavailable' }
					}
					if (
						(({
							context: {
								observation: { facts: f }
							}
						}) =>
							f.membership?.userId !== f.identityId ||
							f.membership?.organizationId !== f.organizationId ||
							f.membership?.role === ORGANIZATION_ROLE.VIEWER)(args)
					) {
						return { target: 'readOnly' }
					}
					if (
						(({
							context: {
								observation: { facts: f }
							}
						}) =>
							!f.accounts.some(
								(a) => a.organizationId === f.organizationId && a.archivedAt === null
							))(args)
					) {
						return { target: 'noAccounts' }
					}
					if (
						(({
							context: {
								observation: { facts: f }
							}
						}) => writableTransactionAccounts(f).length === 0)(args)
					) {
						return { target: 'readOnly' }
					}
					if (
						(({
							context: {
								observation: { facts: f }
							}
						}) => applicableTransactionCategories(f).length === 0)(args)
					) {
						return { target: 'noCategories' }
					}
					if (
						(({
							context: {
								observation: { facts: f }
							}
						}) =>
							(f.intent !== undefined && !validTransactionReferences(f, f.intent)) ||
							(f.transaction !== undefined &&
								f.transaction !== null &&
								(!validTransactionReferences(f, transactionAsInput(f.transaction)) ||
									(f.transaction.source === TRANSACTION_SOURCE.SIMPLEFIN &&
										!f.transaction.externalId?.trim()) ||
									f.transaction.organizationId !== f.organizationId ||
									f.transaction.id !== f.transactionId ||
									(f.transaction.paymentMethod === PAYMENT_METHOD.CHECK && !f.transaction.check))))(
							args
						)
					) {
						return { target: 'unavailableReference' }
					}
					return { target: 'checkingTags' }
				}
			},
			checkingTags: {
				always: ({ context }) => {
					const f = context.observation.facts
					const account = f.accounts.find(
						(row) => row.id === (f.intent?.accountId ?? f.transaction?.accountId)
					)
					const links = (f.transaction?.tags ?? []).map((link) => ({
						id: link.id,
						tagId: link.tagId,
						assigned: link.assigned
					}))
					const plan = prepareTagSelection(
						(account ? tagsForAccount(f, account.id) : f.tags).filter(
							(tag) => tag.kind === f.kind && tag.organizationId === f.organizationId
						),
						links,
						f.intent?.tags ?? [],
						f.intent?.newTags ?? []
					)
					return plan.outcome === 'blocked'
						? { target: 'unavailableReference' }
						: { target: 'ready' }
				}
			},
			sessionUnavailable: {},
			selectWorkspace: {},
			loadFailed: {},
			loading: {},
			readOnly: {},
			noAccounts: {},
			noCategories: {},
			transactionUnavailable: {},
			unavailableReference: {},
			linkedTransferRequiresUnlink: {},
			ready: {}
		}
	})
}
export function selectTransactionEntryAvailability(
	s: SnapshotFrom<ReturnType<typeof createTransactionEntryAvailability>>
): FormCapability<TransactionEntryScope, TransactionEntryReason> {
	const { revision, facts } = s.context.observation
	const state = s.value
	if (state === 'checking' || state === 'checkingTags')
		throw new Error('Unassessed transaction entry')
	return {
		revision,
		scope: transactionEntryScope(facts),
		readiness: state === 'ready' ? { kind: 'ready' } : { kind: 'blocked', reason: state }
	}
}
type TransactionFormPolicyDependencies = {
	binding: object
	observe: () => TransactionEntryObservation
}
function transactionFormPolicy(deps: TransactionFormPolicyDependencies) {
	const availability = createTransactionEntryAvailability(deps.binding)
	const common = {
		availability,
		selectAvailability: selectTransactionEntryAvailability,
		scopeOf: transactionEntryScope,
		sameScope: sameTransactionEntryScope,
		observe: deps.observe,
		classifyBlocked: (reason: TransactionEntryReason): 'denied' | 'unavailable' =>
			reason === 'readOnly' ? 'denied' : 'unavailable'
	}
	const schema = independentTransactionFormSchema(() => {
		const facts = deps.observe()
		return {
			...facts,
			categories: applicableTransactionCategories(facts),
			accountOptions: transactionAccountOptions(facts)
		}
	})
	return { common, schema }
}

function withAttachmentSelectionValidation(
	schema: ReturnType<typeof independentTransactionFormSchema>,
	observe: () => TransactionEntryObservation
) {
	return z.preprocess(
		(input, ctx) => {
			if (!isFormRecord(input)) return input
			const { attachments, ...values } = input
			const selected = (Array.isArray(attachments) ? attachments : []).filter(
				(file) =>
					!(
						typeof File !== 'undefined' &&
						file instanceof File &&
						file.name === '' &&
						file.size === 0
					)
			)
			const files = selected.filter(
				(file): file is File => typeof File !== 'undefined' && file instanceof File
			)
			if (files.length !== selected.length) {
				ctx.addIssue({ code: 'custom', path: ['attachments'], message: 'invalidSelection' })
				return z.NEVER
			}
			const selection = validateAttachmentSelection(
				files,
				observe().transaction?.attachments?.length ?? 0
			)
			if (selection.kind !== 'accepted') {
				ctx.addIssue({ code: 'custom', path: ['attachments'], message: selection.kind })
				return z.NEVER
			}
			return { values, attachments: files }
		},
		z
			.object({
				values: z.unknown(),
				attachments: z.array(
					z.custom<File>((value) => typeof File !== 'undefined' && value instanceof File)
				)
			})
			.transform(async ({ values, attachments }, ctx) => {
				const parsed = await schema.safeParseAsync(values)
				if (!parsed.success) {
					for (const issue of parsed.error.issues) ctx.addIssue({ ...issue })
					return z.NEVER
				}
				return { ...parsed.data, attachments }
			})
	)
}

function isFormRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function createTransactionEntryFormOptions(
	deps: TransactionFormPolicyDependencies & {
		db: TransactionSaveDb
		navigate?: ((destination: string, signal: AbortSignal) => Promise<void>) | undefined
	}
) {
	const { common, schema } = transactionFormPolicy(deps)
	const availability = common.availability
	const persistence = createTransactionSubmissionMachine(deps.db, deps.observe)
	const options = createSingleWriteFormOptions<
		TransactionSaveValues,
		void,
		TransactionEntryReason,
		TransactionEntryScope,
		TransactionEntryObservation,
		SnapshotFrom<typeof availability>,
		SnapshotFrom<typeof persistence>
	>({
		...common,
		feedback: createFinanceFormFeedback<void, TransactionEntryReason>({
			subject: () => m['nouns.transaction']({ count: 1 }),
			reasonText: financeFormReasonText,
			invalidMessages: () => [m['forms.validation_error']()]
		}),
		schema: withAttachmentSelectionValidation(schema, deps.observe),
		mode: 'create',
		successContent: 'replace',
		assessmentObservation: ({ request, observation }) => ({
			...observation.facts,
			intent: request.values
		}),
		persistence
	})
	const navigate = deps.navigate
	return navigate
		? {
				...options,
				complete: (scope: TransactionEntryScope, signal: AbortSignal) =>
					navigate(workspaceHref(scope.organizationId, transactionPages[scope.kind].path), signal)
			}
		: options
}

export function createTransactionEditFormOptions(
	deps: TransactionFormPolicyDependencies & {
		db: TransactionSaveDb
		transferGateway?: TransferMutationGateway
	}
) {
	const { common, schema } = transactionFormPolicy(deps)
	const availability = common.availability
	const persistence = createTransactionSubmissionMachine(
		deps.db,
		deps.observe,
		deps.transferGateway
	)
	return createSingleWriteFormOptions<
		TransactionSaveValues,
		void,
		TransactionEntryReason,
		TransactionEntryScope,
		TransactionEntryObservation,
		SnapshotFrom<typeof availability>,
		SnapshotFrom<typeof persistence>
	>({
		...common,
		feedback: createFinanceFormFeedback<void, TransactionEntryReason>({
			subject: () => m['nouns.transaction']({ count: 1 }),
			reasonText: financeFormReasonText,
			invalidMessages: () => [m['forms.validation_error']()]
		}),
		schema: withAttachmentSelectionValidation(schema, deps.observe),
		mode: 'edit',
		initialValues: (facts) => {
			const initial = facts.transaction ? transactionAsInput(facts.transaction) : undefined
			if (!initial) throw new Error('Missing transaction')
			return initial
		},
		valuesEqual: (draft, original) => {
			if (!isTransactionFormDraft(draft)) return false
			const selected =
				'attachments' in draft && Array.isArray(draft.attachments) ? draft.attachments : []
			const files = selected.filter(
				(file): file is File => typeof File !== 'undefined' && file instanceof File
			)
			if (files.length !== selected.length || files.length > 0) return false
			const values = draft
			const amount = parseAmountMinor(values.amount, original.money.currency)
			const sortedTagIds = (values: readonly string[]) => [...new Set(values)].sort()
			return (
				values.accountId === original.accountId &&
				values.categoryId === original.categoryId &&
				amount.kind === 'valid' &&
				amount.amountMinor === original.money.amountMinor &&
				values.bookedOn === original.bookedOn &&
				(values.description ?? '').trim() === (original.description ?? '') &&
				(values.memo ?? '').trim() === (original.memo ?? '') &&
				JSON.stringify(sortedTagIds(values.tags ?? [])) ===
					JSON.stringify(sortedTagIds(original.tags ?? [])) &&
				(values.paymentMethod || null) === original.paymentMethod &&
				(original.paymentMethod !== PAYMENT_METHOD.CHECK ||
					(original.check.kind === 'existing' &&
						values.checkId === original.check.id &&
						((values.checkNumber === undefined && values.checkDate === undefined) ||
							((values.checkNumber ?? '').trim() === original.check.values?.checkNumber &&
								values.checkDate === original.check.values?.checkDate))))
			)
		},
		successContent: 'retain',
		resetOnSuccess: true,
		assessmentObservation: ({ request, observation }) => ({
			...observation.facts,
			intent: request.values
		}),
		persistence
	})
}

function transactionAsInput(
	transaction: NonNullable<TransactionEntryObservation['transaction']>
): TransactionSaveValues {
	const base = {
		accountId: transaction.accountId,
		organizationId: transaction.organizationId,
		categoryId: transaction.categoryId,
		kind: transaction.kind,
		bookedOn: transaction.bookedOn,
		money: { amountMinor: transaction.amountMinor, currency: transaction.currency },
		description: transaction.description ?? undefined,
		memo: transaction.memo ?? undefined,
		source:
			transaction.source === TRANSACTION_SOURCE.SIMPLEFIN
				? ({
						source: TRANSACTION_SOURCE.SIMPLEFIN,
						externalId: transaction.externalId ?? ''
					} satisfies TransactionSaveValues['source'])
				: ({ source: TRANSACTION_SOURCE.MANUAL } satisfies TransactionSaveValues['source']),
		tags:
			transaction.tags?.flatMap((link) => (link.tag && link.assigned ? [link.tag.id] : [])) ?? []
	}
	if (transaction.paymentMethod === PAYMENT_METHOD.CHECK && transaction.checkId)
		return {
			...base,
			paymentMethod: PAYMENT_METHOD.CHECK,
			check: {
				kind: 'existing',
				id: transaction.checkId,
				...(transaction.check
					? {
							values: {
								checkNumber: transaction.check.checkNumber,
								checkDate: transaction.check.checkDate
							}
						}
					: {})
			}
		}
	return {
		...base,
		paymentMethod:
			transaction.paymentMethod === PAYMENT_METHOD.CHECK ? null : transaction.paymentMethod,
		checkId: null
	}
}

function isTransactionFormDraft(value: unknown): value is Record<string, unknown> &
	Pick<AppTransaction, 'accountId' | 'categoryId' | 'bookedOn'> &
	Partial<Pick<AppTransaction, 'description' | 'memo' | 'tags'>> & {
		checkNumber?: string
		checkDate?: string
	} & {
		amount: string
		paymentMethod?: IncomePaymentMethod | ''
	} {
	return (
		typeof value === 'object' &&
		value !== null &&
		'accountId' in value &&
		typeof value.accountId === 'string' &&
		'categoryId' in value &&
		typeof value.categoryId === 'string' &&
		'amount' in value &&
		typeof value.amount === 'string' &&
		'bookedOn' in value &&
		typeof value.bookedOn === 'string' &&
		(!('description' in value) || typeof value.description === 'string') &&
		(!('memo' in value) || typeof value.memo === 'string') &&
		(!('checkId' in value) || typeof value.checkId === 'string') &&
		(!('checkNumber' in value) || typeof value.checkNumber === 'string') &&
		(!('checkDate' in value) || typeof value.checkDate === 'string') &&
		(!('paymentMethod' in value) ||
			value.paymentMethod === '' ||
			value.paymentMethod === PAYMENT_METHOD.CASH ||
			value.paymentMethod === PAYMENT_METHOD.CHECK ||
			value.paymentMethod === PAYMENT_METHOD.TRANSFER ||
			value.paymentMethod === PAYMENT_METHOD.ELECTRONIC) &&
		(!('tags' in value) ||
			(Array.isArray(value.tags) && value.tags.every((tag: unknown) => typeof tag === 'string')))
	)
}

function validTransactionReferences(
	facts: TransactionEntryObservation,
	transaction: TransactionSaveValues
) {
	return (
		transaction.organizationId === facts.organizationId &&
		transaction.kind === facts.kind &&
		writableTransactionAccounts(facts).some(
			(account) =>
				account.id === transaction.accountId && account.currency === transaction.money.currency
		) &&
		applicableTransactionCategories(facts, transaction.accountId).some(
			(category) => category.id === transaction.categoryId
		)
	)
}
