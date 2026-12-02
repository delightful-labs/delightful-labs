import type { PaymentMethod } from '#lib/domain/payment-method.js'
import { TRANSACTION_SOURCE, type TransactionSource } from '#lib/domain/transaction-source.js'
import type { TransactionKind } from '#lib/domain/transaction-kind.js'
import type { Db as JazzDb } from 'jazz-tools'
import { z } from 'zod'
import { app, type Tag, type TransactionRow, type Check } from '#lib/queries.js'
import { tagComparisonKey as normalizedName } from 'delightful-ui/tags'
import { appTagSchema } from '#lib/validation/tags.js'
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
	remove: string[]
	tags: { id: string; values: ReturnType<typeof appTagSchema.parse> | undefined }[]
}
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing transaction resource')
	return value
}

function hasArchivedSelection(
	values: IndependentTransaction,
	tags: readonly Tag[],
	retained: readonly Tag[]
) {
	const names = values.tags ?? []
	const retainedNames = new Set(retained.map((tag) => normalizedName(tag.name)))
	return names.some(
		(name) =>
			!retainedNames.has(normalizedName(name)) &&
			!tags.some(
				(tag) =>
					tag.organizationId === values.organizationId &&
					tag.kind === values.kind &&
					!tag.archivedAt &&
					normalizedName(tag.name) === normalizedName(name)
			) &&
			tags.some(
				(tag) =>
					tag.organizationId === values.organizationId &&
					tag.kind === values.kind &&
					Boolean(tag.archivedAt) &&
					normalizedName(tag.name) === normalizedName(name)
			)
	)
}
function hasAmbiguousSelection(
	values: IndependentTransaction,
	tags: readonly Tag[],
	retained: readonly Tag[]
) {
	const names = values.tags ?? []
	if (
		names.some(
			(name) =>
				retained.filter((tag) => normalizedName(tag.name) === normalizedName(name)).length > 1
		)
	)
		return true
	return names.some(
		(name) =>
			!retained.some((tag) => normalizedName(tag.name) === normalizedName(name)) &&
			tags.filter(
				(tag) =>
					tag.organizationId === values.organizationId &&
					tag.kind === values.kind &&
					!tag.archivedAt &&
					normalizedName(tag.name) === normalizedName(name)
			).length > 1
	)
}

function planTransaction(
	values: IndependentTransaction,
	tags: readonly Tag[],
	retained: readonly Tag[] = []
): Plan {
	const names = values.tags ?? []
	const active = tags.filter(
		(tag) =>
			tag.organizationId === values.organizationId && tag.kind === values.kind && !tag.archivedAt
	)
	const additions = names.map((name) => {
		const tag = [...retained, ...active].find(
			(candidate) => normalizedName(candidate.name) === normalizedName(name)
		)
		return {
			id: tag?.id ?? crypto.randomUUID(),
			values: tag
				? undefined
				: appTagSchema.parse({
						organizationId: values.organizationId,
						kind: values.kind,
						name,
						categoryId: values.categoryId
					})
		}
	})
	const uniqueTags = additions.filter(
		(tag, index) => additions.findIndex((candidate) => candidate.id === tag.id) === index
	)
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
	return { row, tags: uniqueTags, remove: [] }
}
const read = createAsyncLogic({
	run: ({ input }: { input: { tx: Transaction; values: IndependentTransaction } }) =>
		input.tx.all(
			app.tags.where({ organizationId: input.values.organizationId, kind: input.values.kind }),
			{ tier: 'local-first' }
		)
})
const readEdit = createAsyncLogic({
	run: async ({ input }: { input: { tx: Transaction; id: string } }) => {
		const results = await Promise.allSettled([
			Promise.resolve().then(() =>
				input.tx.all(app.transactions.where({ id: input.id }), { tier: 'local-first' })
			),
			Promise.resolve().then(() =>
				input.tx.all(app.transactionTags.where({ transactionId: input.id }), {
					tier: 'local-first'
				})
			),
			Promise.resolve().then(() =>
				input.tx.all(app.internalTransfers.where({ expenseTransactionId: input.id }), {
					tier: 'local-first'
				})
			),
			Promise.resolve().then(() =>
				input.tx.all(app.internalTransfers.where({ incomeTransactionId: input.id }), {
					tier: 'local-first'
				})
			)
		])
		const [rows, links, expenseTransfers, incomeTransfers] = results
		if (rows.status === 'rejected') throw rows.reason
		if (links.status === 'rejected') throw links.reason
		if (expenseTransfers.status === 'rejected') throw expenseTransfers.reason
		if (incomeTransfers.status === 'rejected') throw incomeTransfers.reason
		return {
			existing: rows.value[0],
			links: links.value,
			transfers: [...expenseTransfers.value, ...incomeTransfers.value]
		}
	}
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
	run: ({ input }: { input: { tx: Transaction; id: string } }) =>
		input.tx.all(app.checks.where({ id: input.id }), { tier: 'local-first' })
})
const prepare = createAsyncLogic({
	run: ({
		input
	}: {
		input: {
			values: IndependentTransaction
			tags: readonly Tag[]
			edit: EditSnapshot | undefined
			moveCheck: Check | undefined
		}
	}) => {
		const retained = input.tags.filter(
			(tag) =>
				tag.organizationId === input.values.organizationId &&
				tag.kind === input.values.kind &&
				input.edit?.links.some((link) => link.tagId === tag.id)
		)
		const plan = planTransaction(input.values, input.tags, retained)
		plan.moveCheck = input.moveCheck
			? { id: input.moveCheck.id, accountId: input.values.accountId }
			: undefined
		const desired = new Set(plan.tags.map((tag) => tag.id))
		plan.remove =
			input.edit?.links.filter((link) => !desired.has(link.tagId)).map((link) => link.id) ?? []
		plan.tags = plan.tags.filter((tag) => !input.edit?.links.some((link) => link.tagId === tag.id))
		return Promise.resolve(plan)
	}
})
type StageInput = {
	tx: Transaction
	plan: Plan
	transactionId: string
	edit?: EditSnapshot | undefined
}
function stageTags({ tx, plan, transactionId }: StageInput) {
	for (const id of plan.remove) tx.delete(app.transactionTags, id)
	for (const tag of plan.tags) {
		if (tag.values) tx.insert(app.tags, tag.values, { id: tag.id })
		tx.insert(app.transactionTags, {
			organizationId: plan.row.organizationId,
			transactionId,
			tagId: tag.id
		})
	}
}
const stage = createAsyncLogic({
	run: ({ input }: { input: StageInput }) => {
		input.tx.insert(app.transactions, input.plan.row, { id: input.transactionId })
		stageTags(input)
		return Promise.resolve()
	}
})
const update = createAsyncLogic({
	run: ({ input }: { input: StageInput }) => {
		if (input.plan.moveCheck)
			input.tx.update(app.checks, input.plan.moveCheck.id, {
				accountId: input.plan.moveCheck.accountId
			})
		input.tx.update(app.transactions, input.transactionId, input.plan.row)
		stageTags(input)
		return Promise.resolve()
	}
})

type DomainInput = FinanceDomainInput<IndependentTransactionInput>
type Context = {
	input: IndependentTransactionInput
	owner: DomainInput['owner']
	tx: Transaction
	transactionId: string
	values: IndependentTransaction
	tags: readonly Tag[]
	edit: EditSnapshot | undefined
	moveCheck: Check | undefined
	plan: Plan | undefined
	blockedReason: string
}
const actors = { read, readEdit, readMoveCheck, prepare, stage, update }
function retainedTags(context: Context) {
	return context.tags.filter(
		(tag) =>
			tag.organizationId === context.values.organizationId &&
			tag.kind === context.values.kind &&
			context.edit?.links.some((link) => link.tagId === tag.id)
	)
}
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
		transactionId: input.attempt.draft.transactionId,
		values: input.attempt.draft.values,
		tags: [],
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
								context.input.mode === 'edit'
									? { target: 'readingEdit' }
									: context.values.tags?.length
										? { target: 'reading' }
										: { target: 'assessingTags' }
						},
						assessingTags: {
							type: 'choice',
							choice: (args) => {
								if (
									args.guards.interrupted(args) ||
									hasArchivedSelection(
										args.context.values,
										args.context.tags,
										retainedTags(args.context)
									) ||
									hasAmbiguousSelection(
										args.context.values,
										args.context.tags,
										retainedTags(args.context)
									)
								)
									return { target: 'blocked' }
								return { target: 'planning' }
							}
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
								input: ({ context }) => ({ tx: required(context.tx), id: context.transactionId }),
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
									values: required(context.values)
								}),
								onDone: (args) => {
									if (matchesState({ running: { control: 'interrupted' } }, args.value)) {
										return { target: 'blocked' }
									}
									return { target: 'assessingTags', context: { tags: args.event.output } }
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
			operationId: input.transactionId,
			workspaceId: input.values.organizationId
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
