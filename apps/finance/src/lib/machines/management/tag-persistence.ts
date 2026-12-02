import { setup, types, createAsyncLogic } from 'xstate'
import { tagComparisonKey } from 'delightful-ui/tags'
import { app } from '../../queries.js'
import { sameManagementScope, managementScope } from './management.js'
import { canEditCategoriesAndTags } from '../../domain/organization-permissions.js'
import { tagArchiveSchema } from '../../validation/tags.js'
import type { z } from 'zod'
import type { FormOperationInput, FormOperationResult } from '../../contracts/form-contract.js'
import type {
	ManagementScope,
	ManagementObservation,
	ManagementReason,
	TagManagementValue
} from '../../contracts/management-contract.js'
import { createFinancePersistence } from '../persistence/domain-transaction.js'
import type { FinanceDomainInput, FinanceTransactionDb } from '../persistence/domain-transaction.js'
type Values = z.output<typeof tagArchiveSchema>
type Input = FormOperationInput<Values, ManagementScope, ManagementObservation>
type Result = FormOperationResult<TagManagementValue, ManagementReason>
type Rows = Awaited<ReturnType<typeof readRows>>
function readRows(input: FinanceDomainInput<Input>) {
	return input.resource.all(
		app.tags
			.where({ organizationId: input.attempt.draft.request.values.organizationId })
			.include({ transactionTags: true })
	)
}
export function createTagManagementPersistence(db: FinanceTransactionDb, isCurrent: () => boolean) {
	const read = createAsyncLogic({
		run: ({ input }: { input: FinanceDomainInput<Input> }) => readRows(input)
	})
	const domain = setup({
		schemas: {
			context: types<{ input: FinanceDomainInput<Input>; rows: Rows }>(),
			input: types<FinanceDomainInput<Input>>(),
			events: { STAGE: types(), CANCEL: types(), SHUTDOWN: types() },
			internalEvents: { STAGED: types() },
			output: types<{ id: string }>(),
			children: { read: types<import('xstate').ActorRefFrom<typeof read>>() }
		},
		actors: { read }
	}).createMachine({
		id: 'finance-tag-management',
		initial: 'reading',
		context: ({ input }) => ({ input, rows: [] }),
		output: ({ context }) => ({ id: context.input.attempt.draft.request.values.tagId }),
		states: {
			reading: {
				invoke: {
					src: 'read',
					input: ({ context }) => context.input,
					onDone: ({ event }) => ({ target: 'assessing', context: { rows: event.output } }),
					onError: { target: 'blocked' }
				},
				on: { CANCEL: { target: 'blocked' }, SHUTDOWN: { target: 'blocked' } }
			},
			assessing: {
				type: 'choice',
				choice: ({ context }) => {
					const values = context.input.attempt.draft.request.values
					const row = context.rows.find((tag) => tag.id === values.tagId)
					const collision =
						row &&
						context.rows.some(
							(tag) =>
								tag.id !== row.id &&
								tag.kind === row.kind &&
								!tag.archivedAt &&
								tagComparisonKey(tag.name) === tagComparisonKey(values.name ?? row.name)
						)
					return isCurrent() &&
						row &&
						(!(values.action === 'rename' || values.action === 'restore') || !collision)
						? { target: 'ready' }
						: { target: 'blocked' }
				}
			},
			ready: {
				entry: ({ context }, enq) => {
					enq.sendTo(context.input.owner, { type: 'PREPARED', assessment: { outcome: 'eligible' } })
				},
				on: {
					STAGE: { target: 'staging' },
					CANCEL: { target: 'blocked' },
					SHUTDOWN: { target: 'blocked' }
				}
			},
			staging: {
				entry: ({ context, self }, enq) => {
					enq(() => {
						if (!isCurrent()) throw new Error('Finance tag scope expired')
						const values = context.input.attempt.draft.request.values,
							tx = context.input.resource
						const row = context.rows.find((tag) => tag.id === values.tagId)
						if (!row) throw new Error('Missing tag')
						if (values.action === 'delete') {
							for (const link of row.transactionTags) tx.delete(app.transactionTags, link.id)
							tx.delete(app.tags, row.id)
						} else if (values.action === 'rename' && values.name !== undefined)
							tx.update(app.tags, row.id, { name: values.name })
						else
							tx.update(app.tags, row.id, {
								archivedAt: values.action === 'archive' ? new Date() : null
							})
					})
					enq.sendTo(self, { type: 'STAGED' })
				},
				on: { STAGED: { target: 'done' } }
			},
			blocked: {
				entry: ({ context }, enq) => {
					enq.sendTo(context.input.owner, {
						type: 'PREPARED',
						assessment: { outcome: 'blocked', reason: 'unavailableReference' }
					})
				}
			},
			done: { type: 'final' }
		}
	})
	const operation = createFinancePersistence(db, {
		parse: (input: Input) => ({
			...input,
			request: { ...input.request, values: tagArchiveSchema.parse(input.request.values) }
		}),
		identity: (input) => ({
			operationId: input.request.values.tagId,
			workspaceId: input.request.values.organizationId
		}),
		spawnDomain: (spawn, input) => spawn(domain, { input }),
		finish: (input, result): Result =>
			result.outcome === 'succeeded'
				? {
						outcome: 'succeeded',
						value: {
							name:
								input.request.values.name ??
								input.observation.facts.tags.find((tag) => tag.id === input.request.values.tagId)
									?.name ??
								'',
							message:
								input.request.values.action === 'archive'
									? 'status.archived_subject_name'
									: 'status.saved_subject_name'
						},
						settlement: 'locallyPersisted'
					}
				: result.outcome === 'failed'
					? { outcome: 'failed', code: 'operationFailed', settlement: result.settlement }
					: { outcome: result.outcome, settlement: result.settlement }
	})
	return setup({
		schemas: {
			input: types<Input>(),
			context: types<{ input: Input; result: Result | undefined }>(),
			output: types<Result>(),
			events: {
				OBSERVE: types<{
					observation: import('../../contracts/form-contract.js').FormObservation<ManagementObservation>
				}>(),
				INVALIDATE: types(),
				CANCEL: types(),
				SHUTDOWN: types()
			},
			children: { operation: types<import('xstate').ActorRefFrom<typeof operation>>() }
		},
		actors: { operation }
	}).createMachine({
		id: 'tag-management-form-operation',
		initial: 'working',
		context: ({ input }) => ({ input, result: undefined }),
		output: ({ context }) => {
			if (!context.result) throw new Error('Missing tag result')
			return context.result
		},
		states: {
			working: {
				invoke: {
					id: 'operation',
					src: 'operation',
					input: ({ context }) => context.input,
					onDone: ({ event }) => ({ target: 'done', context: { result: event.output } }),
					onError: () => ({
						target: 'done',
						context: {
							result: { outcome: 'failed', code: 'operationFailed', settlement: 'unknown' }
						}
					})
				},
				on: {
					CANCEL: (_, enq) => {
						enq.sendTo('operation', { type: 'CANCEL' })
					},
					INVALIDATE: (_, enq) => {
						enq.sendTo('operation', { type: 'INVALIDATE' })
					},
					SHUTDOWN: (_, enq) => {
						enq.sendTo('operation', { type: 'SHUTDOWN' })
					},
					OBSERVE: ({ context, event }, enq) => {
						const facts = event.observation.facts
						if (
							!sameManagementScope(context.input.request.scope, managementScope(facts)) ||
							!facts.organizationId ||
							!canEditCategoriesAndTags(facts.membership, facts.organizationId)
						)
							enq.sendTo('operation', { type: 'INVALIDATE' })
					}
				}
			},
			done: { type: 'final' }
		}
	})
}
