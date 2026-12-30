import {
	missingAccountAvailability,
	type AccountAvailabilityPlan
} from '../../domain/account-availability.js'
import { stageAccountAvailability } from '../../data/account-availability.js'
import { relatedRead, settledReads } from '../persistence/related-snapshot.js'
import type { NativeTransactionCall } from 'delightful-local-first/transactions/contracts'
import { financeTagWriter } from '../../data/tag-writes.js'
import type { PaymentMethod } from '#lib/domain/payment-method.js'
import { TRANSACTION_SOURCE, type TransactionSource } from '#lib/domain/transaction-source.js'
import type { TransactionKind } from '#lib/domain/transaction-kind.js'
import type { Db as JazzDb } from 'jazz-tools'
import { z } from 'zod'
import {
	app,
	type AccountCategory,
	type AccountTag,
	type Tag,
	type TransactionRow,
	type Check
} from '#lib/queries.js'
import { prepareTagSelection, stageTagSelection, type SelectionPlan } from 'delightful-tags'
import { independentTransactionSchema } from '#lib/validation/transactions.js'
import type { IndependentTransaction } from '#lib/domain/transaction.js'
import type { FormInterruption, FormSettlement } from '#lib/contracts/form-contract.js'
import { transferEditRequiresUnlink } from '#lib/contracts/transaction-save-contract.js'
import { setup, types, createAsyncLogic, matchesState } from 'xstate'
import type { OutputFrom } from 'xstate'
import {
	createFinancePersistence,
	type FinanceDomainInput
} from '../persistence/domain-transaction.js'

type TransactionDb = Pick<JazzDb, 'beginTransaction'>
type Transaction = ReturnType<TransactionDb['beginTransaction']>
const inputSchema = z.strictObject({
	transactionId: z.uuid(),
	values: independentTransactionSchema,
	mode: z.enum(['create', 'edit']).optional(),
	moveCheckFromAccountId: z.uuid().optional()
})
export type IndependentTransactionInput = z.output<typeof inputSchema>
export type IndependentTransactionEvent = { type: 'CANCEL' | 'INVALIDATE' | 'SHUTDOWN' }
export type IndependentTransactionResult =
	| { outcome: 'succeeded' | FormInterruption; transactionId: string; settlement: FormSettlement }
	| {
			outcome: 'failed'
			transactionId: string
			settlement: FormSettlement
			reason?: 'linkedTransferRequiresUnlink'
	  }
type Plan = {
	availability: AccountAvailabilityPlan
	moveCheck?: { id: string; accountId: string } | undefined
	row: {
		organizationId: string
		accountId: string
		categoryId: string
		amountMinor: number
		currency: string
		kind: TransactionKind
		bookedOn: string
		description: string | null
		memo: string | null
		source: TransactionSource
		externalId?: string
		paymentMethod: PaymentMethod | null
		checkId: string | null
	}
	selection: Extract<SelectionPlan, { outcome: 'eligible' }>
}
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing transaction resource')
	return value
}

export function planTransaction(
	values: IndependentTransaction,
	tags: readonly Tag[],
	links: readonly { id: string; tagId: string; assigned: boolean }[] = []
): Plan {
	const selection = prepareTagSelection(tags, links, values.tags ?? [], values.newTags ?? [])
	if (selection.outcome !== 'eligible') throw new Error(selection.reason)
	const row: Plan['row'] = {
		organizationId: values.organizationId,
		accountId: values.accountId,
		categoryId: values.categoryId,
		amountMinor: values.money.amountMinor,
		currency: values.money.currency,
		kind: values.kind,
		bookedOn: values.bookedOn,
		description: values.description ?? null,
		memo: values.memo ?? null,
		source: values.source.source,
		...(values.source.source === TRANSACTION_SOURCE.SIMPLEFIN
			? { externalId: values.source.externalId }
			: {}),
		paymentMethod: values.paymentMethod,
		checkId: values.checkId
	}
	return {
		row,
		selection,
		availability: {
			organizationId: row.organizationId,
			accountId: row.accountId,
			categoryIds: [],
			tagIds: []
		}
	}
}
const read = createAsyncLogic({
	run: async ({
		input
	}: {
		input: { call: NativeTransactionCall; tx: Transaction; values: IndependentTransaction }
	}) =>
		input.call(async () => {
			const [tags, category, accountCategories, accountTags] = await settledReads([
				relatedRead(() =>
					input.tx.all(
						app.tags.where({
							organizationId: input.values.organizationId,
							kind: input.values.kind
						}),
						{ tier: 'local-first' }
					)
				),
				relatedRead(() =>
					input.tx.one(app.categories.where({ id: input.values.categoryId }), {
						tier: 'local-first'
					})
				),
				relatedRead(() =>
					input.tx.all(
						app.accountCategories.where({
							organizationId: input.values.organizationId,
							accountId: input.values.accountId
						}),
						{ tier: 'local-first' }
					)
				),
				relatedRead(() =>
					input.tx.all(
						app.accountTags.where({
							organizationId: input.values.organizationId,
							accountId: input.values.accountId
						}),
						{ tier: 'local-first' }
					)
				)
			])
			return { tags, category, accountCategories, accountTags }
		})
})

const readEdit = createAsyncLogic({
	run: async ({ input }: { input: { call: NativeTransactionCall; tx: Transaction; id: string } }) =>
		input.call(async () => {
			const [rows, links, expenseTransfers, incomeTransfers] = await settledReads([
				relatedRead(() =>
					input.tx.all(app.transactions.where({ id: input.id }), { tier: 'local-first' })
				),
				relatedRead(() =>
					input.tx.all(app.transactionTags.where({ transactionId: input.id }), {
						tier: 'local-first'
					})
				),
				relatedRead(() =>
					input.tx.all(app.internalTransfers.where({ expenseTransactionId: input.id }), {
						tier: 'local-first'
					})
				),
				relatedRead(() =>
					input.tx.all(app.internalTransfers.where({ incomeTransactionId: input.id }), {
						tier: 'local-first'
					})
				)
			])
			return {
				existing: rows[0],
				links,
				transfers: [...expenseTransfers, ...incomeTransfers]
			}
		})
})
type EditSnapshot = OutputFrom<typeof readEdit>
function editable(existing: TransactionRow | undefined, values: IndependentTransaction) {
	return (
		existing !== undefined &&
		existing.organizationId === values.organizationId &&
		existing.kind === values.kind &&
		existing.source === values.source.source &&
		(values.source.source !== TRANSACTION_SOURCE.SIMPLEFIN ||
			existing.externalId === values.source.externalId)
	)
}
const readMoveCheck = createAsyncLogic({
	run: ({ input }: { input: { call: NativeTransactionCall; tx: Transaction; id: string } }) =>
		input.call(() => input.tx.all(app.checks.where({ id: input.id }), { tier: 'local-first' }))
})
const prepare = createAsyncLogic({
	run: ({
		input
	}: {
		input: {
			values: IndependentTransaction
			tags: readonly Tag[]
			accountCategories: readonly AccountCategory[]
			accountTags: readonly AccountTag[]
			edit: EditSnapshot | undefined
			moveCheck: Check | undefined
		}
	}) => {
		const plan = planTransaction(input.values, input.tags, input.edit?.links)
		plan.availability = missingAccountAvailability(input, {
			organizationId: input.values.organizationId,
			accountId: input.values.accountId,
			categoryIds: [input.values.categoryId],
			tagIds: plan.selection.assignments
				.filter(
					(assignment) =>
						assignment.assigned &&
						!plan.selection.creations.some((tag) => tag.id === assignment.tagId)
				)
				.map((assignment) => assignment.tagId)
		})
		plan.moveCheck = input.moveCheck
			? { id: input.moveCheck.id, accountId: input.values.accountId }
			: undefined
		return Promise.resolve(plan)
	}
})
type StageInput = {
	call: NativeTransactionCall
	tx: Transaction
	plan: Plan
	transactionId: string
	edit?: EditSnapshot | undefined
}
export function stageTransactionTags({
	tx,
	plan,
	transactionId
}: Pick<StageInput, 'tx' | 'plan' | 'transactionId'>) {
	stageAccountAvailability(tx, plan.availability)
	stageTagSelection(
		plan.selection,
		financeTagWriter(
			tx,
			{
				organizationId: plan.row.organizationId,
				kind: plan.row.kind,
				categoryId: plan.row.categoryId,
				accountId: plan.row.accountId
			},
			[],
			transactionId
		)
	)
}
const stage = createAsyncLogic({
	run: ({ input }: { input: StageInput }) =>
		input.call(() => {
			input.tx.insert(app.transactions, input.plan.row, { id: input.transactionId })
			stageTransactionTags(input)
			return Promise.resolve()
		})
})
const update = createAsyncLogic({
	run: ({ input }: { input: StageInput }) =>
		input.call(() => {
			if (input.plan.moveCheck)
				input.tx.update(app.checks, input.plan.moveCheck.id, {
					accountId: input.plan.moveCheck.accountId
				})
			input.tx.update(app.transactions, input.transactionId, input.plan.row)
			stageTransactionTags(input)
			return Promise.resolve()
		})
})

type DomainInput = FinanceDomainInput<IndependentTransactionInput>
type Context = {
	call: NativeTransactionCall
	input: IndependentTransactionInput
	owner: DomainInput['owner']
	tx: Transaction
	transactionId: string
	values: IndependentTransaction
	tags: readonly Tag[]
	accountCategories: readonly AccountCategory[]
	accountTags: readonly AccountTag[]
	edit: EditSnapshot | undefined
	moveCheck: Check | undefined
	plan: Plan | undefined
	blockedReason: string
}
const actors = { read, readEdit, readMoveCheck, prepare, stage, update }
const domain = setup({
	schemas: {
		context: types<Context>(),
		input: types<DomainInput>(),
		events: { STAGE: types(), CANCEL: types(), SHUTDOWN: types() },
		output: types<{ id: string }>(),
		children: {
			read: types<import('xstate').ActorRefFrom<typeof read>>(),
			readEdit: types<import('xstate').ActorRefFrom<typeof readEdit>>(),
			readMoveCheck: types<import('xstate').ActorRefFrom<typeof readMoveCheck>>(),
			prepare: types<import('xstate').ActorRefFrom<typeof prepare>>(),
			stage: types<import('xstate').ActorRefFrom<typeof stage>>(),
			update: types<import('xstate').ActorRefFrom<typeof update>>()
		}
	},
	actors,
	guards: {
		interrupted: ({ value }) => matchesState({ running: { control: 'interrupted' } }, value)
	}
}).createMachine({
	id: 'independent-transaction-domain',
	context: ({ input }) => ({
		input: input.attempt.draft,
		owner: input.owner,
		tx: input.resource,
		call: input.call,
		transactionId: input.attempt.draft.transactionId,
		values: input.attempt.draft.values,
		tags: [],
		accountCategories: [],
		accountTags: [],
		edit: undefined,
		moveCheck: undefined,
		plan: undefined,
		blockedReason: 'unavailable'
	}),
	initial: 'running',
	output: ({ context }) => ({ id: context.transactionId }),
	states: {
		running: {
			type: 'parallel',
			states: {
				control: {
					initial: 'active',
					states: {
						active: {
							on: { CANCEL: { target: 'interrupted' }, SHUTDOWN: { target: 'interrupted' } }
						},
						interrupted: { on: { CANCEL: {}, SHUTDOWN: {} } }
					}
				},
				flow: {
					initial: 'selecting',
					states: {
						selecting: {
							type: 'choice',
							choice: ({ context }) =>
								context.input.mode === 'edit' ? { target: 'readingEdit' } : { target: 'reading' }
						},
						assessingTags: {
							type: 'choice',
							choice: (args) =>
								args.guards.interrupted(args) ||
								prepareTagSelection(
									args.context.tags,
									args.context.edit?.links ?? [],
									args.context.values.tags ?? [],
									args.context.values.newTags ?? []
								).outcome === 'blocked'
									? { target: 'blocked' }
									: { target: 'planning' }
						},
						ready: {
							entry: ({ context }, enq) => {
								enq.sendTo(context.owner, { type: 'PREPARED', assessment: { outcome: 'eligible' } })
							},
							on: { STAGE: { target: 'selectingMutation' } }
						},
						selectingMutation: {
							type: 'choice',
							choice: (args) =>
								args.guards.interrupted(args)
									? { target: '#independent-transaction-domain.done' }
									: args.context.input.mode === 'edit'
										? { target: 'updating' }
										: { target: 'staging' }
						},
						blocked: {
							entry: ({ context }, enq) => {
								enq.sendTo(context.owner, {
									type: 'PREPARED',
									assessment: { outcome: 'blocked', reason: context.blockedReason }
								})
							}
						},
						readingEdit: {
							invoke: {
								src: 'readEdit',
								input: ({ context }) => ({
									tx: required(context.tx),
									call: context.call,
									id: context.transactionId
								}),
								onDone: (args) => {
									return { target: 'checkingEdit', context: { edit: args.event.output } }
								},
								onError: { target: 'blocked' }
							}
						},
						checkingEdit: {
							always: (args) => {
								const { context } = args
								if (matchesState({ running: { control: 'interrupted' } }, args.value)) {
									return { target: 'blocked' }
								}
								if (
									editable(context.edit?.existing, required(context.values)) &&
									transferEditRequiresUnlink(
										context.edit?.existing,
										required(context.values),
										(context.edit?.transfers.length ?? 0) > 0
									)
								) {
									return {
										target: 'blocked',
										context: { blockedReason: 'linkedTransferRequiresUnlink' }
									}
								}
								if (editable(context.edit?.existing, required(context.values))) {
									return { target: 'assessingMove' }
								}
								return { target: 'blocked' }
							}
						},
						assessingMove: {
							type: 'choice',
							choice: (args) => {
								if (matchesState({ running: { control: 'interrupted' } }, args.value)) {
									return { target: 'blocked' }
								}
								if (args.context.input?.moveCheckFromAccountId !== undefined) {
									return { target: 'readingMoveCheck' }
								}
								return { target: 'reading' }
							}
						},
						readingMoveCheck: {
							invoke: {
								src: 'readMoveCheck',
								input: ({ context }) => ({
									tx: required(context.tx),
									call: context.call,
									id: required(required(context.values).checkId ?? undefined)
								}),
								onDone: (args) => {
									return { target: 'checkingMove', context: { moveCheck: args.event.output[0] } }
								},
								onError: { target: 'blocked' }
							}
						},
						checkingMove: {
							type: 'choice',
							choice: (args) => {
								const { context } = args
								if (matchesState({ running: { control: 'interrupted' } }, args.value)) {
									return { target: 'blocked' }
								}
								if (
									context.moveCheck !== undefined &&
									context.moveCheck.id === context.edit?.existing?.checkId &&
									context.moveCheck.id === context.values?.checkId &&
									context.moveCheck.organizationId === context.values?.organizationId &&
									context.moveCheck.accountId === context.input?.moveCheckFromAccountId &&
									context.moveCheck.accountId === context.edit?.existing?.accountId
								) {
									return { target: 'reading' }
								}
								return { target: 'blocked' }
							}
						},
						reading: {
							invoke: {
								src: 'read',
								input: ({ context }) => ({
									tx: required(context.tx),
									call: context.call,
									values: required(context.values)
								}),
								onDone: (args) => {
									if (matchesState({ running: { control: 'interrupted' } }, args.value)) {
										return { target: 'blocked' }
									}
									const category = args.event.output.category
									if (
										!category ||
										category.organizationId !== args.context.values.organizationId ||
										category.kind !== args.context.values.kind ||
										category.deleted ||
										category.archivedAt !== null
									)
										return { target: 'blocked' }

									return {
										target: 'assessingTags',
										context: {
											tags: args.event.output.tags,
											accountCategories: args.event.output.accountCategories,
											accountTags: args.event.output.accountTags
										}
									}
								},
								onError: { target: 'blocked' }
							}
						},
						planning: {
							invoke: {
								src: 'prepare',
								input: ({ context }) => ({
									values: required(context.values),
									tags: context.tags,
									accountCategories: context.accountCategories,
									accountTags: context.accountTags,
									edit: context.edit,
									moveCheck: context.moveCheck
								}),
								onDone: (args) => ({ target: 'ready', context: { plan: args.event.output } }),
								onError: { target: 'blocked' }
							}
						},
						updating: {
							invoke: {
								src: 'update',
								input: ({ context }) => ({
									tx: required(context.tx),
									call: context.call,
									plan: required(context.plan),
									transactionId: context.transactionId,
									edit: context.edit
								}),
								onDone: { target: '#independent-transaction-domain.done' }
							}
						},
						staging: {
							invoke: {
								src: 'stage',
								input: ({ context }) => ({
									tx: required(context.tx),
									call: context.call,
									plan: required(context.plan),
									transactionId: context.transactionId
								}),
								onDone: { target: '#independent-transaction-domain.done' }
							}
						}
					}
				}
			}
		},
		done: { type: 'final' }
	}
})
export function createIndependentTransactionPersistenceMachine(db: TransactionDb) {
	return createFinancePersistence(db, {
		parse: (input: IndependentTransactionInput) => inputSchema.parse(input),
		identity: (input) => ({
			operationId: input.transactionId
		}),
		spawnDomain: (spawn, input) => spawn(domain, { input }),
		finish: (input, completion): IndependentTransactionResult =>
			completion.outcome === 'failed'
				? {
						outcome: 'failed',
						transactionId: input.transactionId,
						settlement: completion.settlement,
						...(completion.reason === 'linkedTransferRequiresUnlink'
							? { reason: completion.reason }
							: {})
					}
				: {
						outcome: completion.outcome,
						transactionId: input.transactionId,
						settlement: completion.settlement
					}
	})
}
