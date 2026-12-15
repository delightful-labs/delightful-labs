import { setup, types, createAsyncLogic, type OutputFrom } from 'xstate'
import { PersistedWriteRejectedError, type Db } from 'jazz-tools'
import { createTransactionOperation } from 'delightful-local-first/workspace/creation/workflow'
import { relatedRead, settledReads } from 'delightful-local-first/transactions/snapshot'
import { app } from '../../queries.js'
import { required } from '../../domain/required.js'
import {
	copyLegacyAvailabilitySource,
	prepareLegacyAccountAvailability,
	type LegacyAvailabilitySource
} from '../../domain/account-availability-migration.js'
import { retainFinanceTransaction } from '../persistence/domain-transaction.js'

type Database = Pick<Db, 'beginSerializableTransaction'>
type Transaction = ReturnType<Database['beginSerializableTransaction']>
type Write = ReturnType<Transaction['commit']>
type Identity = { operationId: string; workspaceId: string }
type Plan = Awaited<ReturnType<typeof prepareLegacyAccountAvailability>>
type Draft = { source: LegacyAvailabilitySource; plan: Plan }
type Receipt = { availableCategories: number; availableTags: number }
type Input = Identity & { source: LegacyAvailabilitySource }

async function readMigrationScope(tx: Pick<Transaction, 'all' | 'one'>, organizationId: string) {
	const [
		workspace,
		accounts,
		categories,
		tags,
		transactions,
		transactionTags,
		accountCategories,
		accountTags
	] = await settledReads([
		relatedRead(() => tx.one(app.organizations.where({ id: organizationId }))),
		relatedRead(() => tx.all(app.accounts.where({ organizationId }))),
		relatedRead(() => tx.all(app.categories.where({ organizationId }))),
		relatedRead(() => tx.all(app.tags.where({ organizationId }))),
		relatedRead(() => tx.all(app.transactions.where({ organizationId }))),
		relatedRead(() => tx.all(app.transactionTags.where({ organizationId }))),
		relatedRead(() => tx.all(app.accountCategories.where({ organizationId }))),
		relatedRead(() => tx.all(app.accountTags.where({ organizationId })))
	])
	return {
		workspace,
		accounts,
		categories,
		tags,
		transactions,
		transactionTags,
		accountCategories,
		accountTags
	}
}
/** Read-only coherent capture. Explicit maintenance callers own when to apply it. */
export async function captureAccountAvailabilitySource(
	db: Pick<Db, 'serializableTransaction'>,
	workspaceId: string
) {
	const captured = await db.serializableTransaction(async (tx) => {
		const records = await readMigrationScope(tx, workspaceId)
		required(records.workspace)
		return copyLegacyAvailabilitySource(records)
	})
	return captured.value
}

type Records = Awaited<ReturnType<typeof readMigrationScope>>

function unchangedRows<Row extends { id: string }>(
	expected: readonly Row[],
	current: readonly Row[],
	matches: (expected: Row, current: Row) => boolean
) {
	const currentById = new Map(current.map((row) => [row.id, row]))
	return (
		expected.length === current.length &&
		expected.every((row) => {
			const actual = currentById.get(row.id)
			return actual !== undefined && matches(row, actual)
		})
	)
}
function sourceMatches(source: LegacyAvailabilitySource, records: Records, workspaceId: string) {
	return (
		records.workspace?.id === workspaceId &&
		unchangedRows(
			source.accounts,
			records.accounts,
			(expected, current) =>
				expected.organizationId === current.organizationId &&
				(expected.catalogScope ?? null) === current.catalogScope
		) &&
		unchangedRows(
			source.categories,
			records.categories,
			(expected, current) =>
				expected.organizationId === current.organizationId &&
				expected.isSystem === current.isSystem &&
				(expected.catalogAccountId ?? null) === current.catalogAccountId
		) &&
		unchangedRows(
			source.tags,
			records.tags,
			(expected, current) =>
				expected.organizationId === current.organizationId &&
				expected.categoryId === current.categoryId &&
				(expected.catalogAccountId ?? null) === current.catalogAccountId
		) &&
		unchangedRows(
			source.transactions,
			records.transactions,
			(expected, current) =>
				expected.accountId === current.accountId && expected.categoryId === current.categoryId
		) &&
		unchangedRows(
			source.transactionTags,
			records.transactionTags,
			(expected, current) =>
				expected.transactionId === current.transactionId &&
				expected.tagId === current.tagId &&
				(expected.assigned ?? true) === current.assigned
		)
	)
}
function missingLinks(plan: Plan, records: Records): Plan {
	return {
		accountCategories: plan.accountCategories.filter(
			(link) =>
				!records.accountCategories.some(
					(existing) =>
						existing.accountId === link.accountId && existing.categoryId === link.categoryId
				)
		),
		accountTags: plan.accountTags.filter(
			(link) =>
				!records.accountTags.some(
					(existing) => existing.accountId === link.accountId && existing.tagId === link.tagId
				)
		)
	}
}
function receipt(plan: Plan): Receipt {
	return {
		availableCategories: plan.accountCategories.length,
		availableTags: plan.accountTags.length
	}
}

/** Explicit maintenance only. The caller captures and retains a coherent source before backfill.
 * Normal startup, pickers and invitation acceptance never invoke this operation. */
export function createAccountAvailabilityMigrationMachine(db: Database) {
	const transaction = createTransactionOperation<
		Draft,
		Transaction,
		Records,
		Receipt,
		Write,
		Identity
	>({
		open: () => db.beginSerializableTransaction(),
		retainDetached: (custody) => retainFinanceTransaction(db, custody),
		readLocal: (tx, attempt, call) => call(() => readMigrationScope(tx, attempt.workspaceId)),
		assess: (records, attempt) => {
			if (!sourceMatches(attempt.draft.source, records, attempt.workspaceId))
				return { outcome: 'blocked', reason: 'sourceChanged' }
			const missing = missingLinks(attempt.draft.plan, records)
			return missing.accountCategories.length || missing.accountTags.length
				? { outcome: 'eligible' }
				: { outcome: 'observed', receipt: receipt(attempt.draft.plan) }
		},
		stage: (tx, attempt, records, call) =>
			call(() => {
				const missing = missingLinks(attempt.draft.plan, records)
				for (const { id, ...values } of missing.accountCategories)
					tx.insert(app.accountCategories, values, { id })
				for (const { id, ...values } of missing.accountTags)
					tx.insert(app.accountTags, values, { id })
				return receipt(attempt.draft.plan)
			}),
		commit: (tx) => tx.commit(),
		rollback: (tx) => tx.rollback(),
		authority: {
			confirm: (write) => write.wait(),
			isRejected: (error) => error instanceof PersistedWriteRejectedError
		}
	})
	type Output =
		| { outcome: 'completed'; result: OutputFrom<typeof transaction> }
		| { outcome: 'failed'; settlement: 'notStarted' | 'unresolved'; error: unknown }
		| { outcome: 'cancelled' | 'closed'; settlement: 'notStarted' }
	const prepare = createAsyncLogic({
		run: ({ input }: { input: LegacyAvailabilitySource }) => prepareLegacyAccountAvailability(input)
	})
	return setup({
		schemas: {
			input: types<Input>(),
			context: types<{ input: Input; plan: Plan | undefined; result: Output | undefined }>(),
			output: types<Output>(),
			events: { CANCEL: types(), SHUTDOWN: types() }
		},
		actors: { prepare, transaction }
	}).createMachine({
		id: 'finance-account-availability-migration',
		initial: 'preparing',
		context: ({ input }) => ({
			input: { ...input, source: copyLegacyAvailabilitySource(input.source) },
			plan: undefined,
			result: undefined
		}),
		output: ({ context }) => required(context.result),
		states: {
			preparing: {
				invoke: {
					src: 'prepare',
					input: ({ context }) => context.input.source,
					onDone: ({ event }) => ({ target: 'operating', context: { plan: event.output } }),
					onError: ({ event }) => ({
						target: 'done',
						context: { result: { outcome: 'failed', settlement: 'notStarted', error: event.error } }
					})
				},
				on: {
					CANCEL: {
						target: 'done',
						context: { result: { outcome: 'cancelled', settlement: 'notStarted' } }
					},
					SHUTDOWN: {
						target: 'done',
						context: { result: { outcome: 'closed', settlement: 'notStarted' } }
					}
				}
			},
			operating: {
				invoke: {
					id: 'transaction',
					src: 'transaction',
					input: ({ context }) => ({
						attempt: {
							operationId: context.input.operationId,
							workspaceId: context.input.workspaceId,
							draft: { source: context.input.source, plan: required(context.plan) }
						}
					}),
					onDone: ({ event }) => ({
						target: 'done',
						context: { result: { outcome: 'completed', result: event.output } }
					}),
					onError: ({ event }) => ({
						target: 'done',
						context: { result: { outcome: 'failed', settlement: 'unresolved', error: event.error } }
					})
				},
				on: {
					CANCEL: ({ event }, enq) => enq.sendTo('transaction', event),
					SHUTDOWN: ({ event }, enq) => enq.sendTo('transaction', event)
				}
			},
			done: { type: 'final' }
		}
	})
}
