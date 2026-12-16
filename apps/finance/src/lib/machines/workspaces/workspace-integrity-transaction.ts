import type { Db as JazzDb } from 'jazz-tools'
import { app } from '../../queries.js'
import {
	workspaceIntegrityAssessment,
	type IntegrityAssessment,
	type IntegrityAssessmentInput,
	type IntegrityPlan,
	type IntegrityRecords
} from './workspace-integrity-assessment.js'
import { createWorkspaceCreationTransaction } from 'delightful-local-first/workspace/creation/workflow'
import type { WorkspaceCreationResult } from 'delightful-local-first/workspace/creation/contracts'
import {
	retainFinanceTransaction,
	financeTransactionError,
	type FinanceReceipt
} from '../persistence/domain-transaction.js'
import { relatedRead, snapshotValue } from '../persistence/related-snapshot.js'
import { setup, types, initialTransition } from 'xstate'
import type { ActorRefFrom } from 'xstate'

export type IntegrityEvent = { type: 'CANCEL' } | { type: 'SHUTDOWN' }
export type IntegrityResult =
	| (Exclude<IntegrityAssessment, { outcome: 'repair' }> & {
			settlement: 'notStarted' | 'locallyPersisted'
	  })
	| { outcome: 'failed'; settlement: 'notStarted' | 'unresolved'; error: unknown }
	| {
			outcome: 'cancelled' | 'closed'
			settlement: 'notStarted' | 'locallyPersisted' | 'unresolved'
	  }
type Db = Pick<JazzDb, 'beginTransaction'>
type Transaction = ReturnType<Db['beginTransaction']>
type Input = Omit<IntegrityAssessmentInput, 'records'> & { db: Db; expected: IntegrityPlan }

function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing integrity transaction resource')
	return value
}
const transaction = createWorkspaceCreationTransaction<
	Input,
	Transaction,
	IntegrityRecords,
	FinanceReceipt,
	ReturnType<Transaction['commit']>
>({
	open: ({ draft }) => draft.db.beginTransaction(),
	retainDetached: (receipt, { draft }) => retainFinanceTransaction(draft.db, receipt),
	readLocal: async (tx, { draft }) => {
		const results = await Promise.allSettled([
			relatedRead(() => tx.all(app.profiles.where({ userId: draft.userId }))),
			relatedRead(() => tx.all(app.organizations.where({ id: draft.organizationId }))),
			relatedRead(() =>
				tx.all(
					app.organizationMembers.where({
						organizationId: draft.organizationId,
						userId: draft.userId
					})
				)
			)
		])
		return {
			profiles: snapshotValue(results[0]),
			organizations: snapshotValue(results[1]),
			memberships: snapshotValue(results[2])
		}
	},
	assess: (records, { draft }) => {
		// This chart has no effects or waiting states; reuse its canonical policy directly.
		const assessment = required(
			initialTransition(workspaceIntegrityAssessment, {
				userId: draft.userId,
				organizationId: draft.organizationId,
				profileId: draft.profileId,
				records
			})[0].output
		)
		if (assessment.outcome !== 'repair')
			return {
				outcome: 'blocked',
				reason: 'reason' in assessment ? assessment.reason : assessment.outcome
			}
		const actual = assessment.plan.profileLink,
			expected = draft.expected.profileLink
		return actual.membershipId === expected.membershipId && actual.profileId === expected.profileId
			? { outcome: 'eligible' }
			: { outcome: 'blocked', reason: 'repairPlanChanged' }
	},
	stage: async (tx, { draft }) => {
		const link = draft.expected.profileLink
		await tx.update(app.organizationMembers, link.membershipId, { profileId: link.profileId })
		return { id: link.membershipId }
	},
	commit: (tx) => tx.commit(),
	persistLocal: (write) => write.wait({ tier: 'local' }),
	rollback: (tx) => tx.rollback(),
	cleanupAfterIssue: 'retain'
})
function blockedResult(reason: string): IntegrityResult {
	if (reason === 'complete') return { outcome: 'complete', settlement: 'notStarted' }
	if (reason === 'partial')
		return { outcome: 'partial', issues: ['profileLink'], settlement: 'notStarted' }
	if (reason === 'profileMissing' || reason === 'accessUnavailable')
		return { outcome: 'unavailable', reason, settlement: 'notStarted' }
	if (
		reason === 'profileAmbiguous' ||
		reason === 'membershipAmbiguous' ||
		reason === 'repairPlanChanged'
	)
		return { outcome: 'conflict', reason, settlement: 'notStarted' }
	return {
		outcome: 'failed',
		settlement: 'notStarted',
		error: new Error('Expected terminal assessment')
	}
}
function completion(result: WorkspaceCreationResult<Input, FinanceReceipt>): IntegrityResult {
	const settlement =
		result.settlement.kind === 'locallyPersisted'
			? 'locallyPersisted'
			: result.settlement.kind !== 'notStarted' || result.rollback?.kind === 'unconfirmed'
				? 'unresolved'
				: 'notStarted'
	if (result.outcome === 'cancelled' || result.outcome === 'closed')
		return { outcome: result.outcome, settlement }
	if (result.settlement.kind === 'locallyPersisted')
		return { outcome: 'complete', settlement: 'locallyPersisted' }
	if (settlement === 'notStarted' && result.outcome === 'blocked')
		return blockedResult(result.reason)
	return {
		outcome: 'failed',
		settlement: settlement === 'locallyPersisted' ? 'unresolved' : settlement,
		error: financeTransactionError(result)
	}
}
/** Finance preserves the assessment and result protocol; DLF owns the sole transaction lifetime. */
export const workspaceIntegrityTransaction = setup({
	schemas: {
		input: types<Input>(),
		context: types<{ request: Input; operationId: string; result: IntegrityResult | undefined }>(),
		events: { CANCEL: types(), SHUTDOWN: types() },
		output: types<IntegrityResult>(),
		children: { transaction: types<ActorRefFrom<typeof transaction>>() }
	},
	actors: { transaction }
}).createMachine({
	id: 'workspace-integrity-transaction',
	context: ({ input, self }) => ({
		request: input,
		operationId: required(self.sessionId),
		result: undefined
	}),
	initial: 'running',
	output: ({ context }) => required(context.result),
	states: {
		running: {
			invoke: {
				id: 'transaction',
				src: 'transaction',
				input: ({ context }) => ({
					attempt: {
						operationId: context.operationId,
						membershipId: context.request.expected.profileLink.membershipId,
						workspaceId: context.request.organizationId,
						draft: context.request
					}
				}),
				onDone: ({ event }) => ({ target: 'done', context: { result: completion(event.output) } }),
				onError: ({ event }) => ({
					target: 'done',
					context: { result: { outcome: 'failed', settlement: 'unresolved', error: event.error } }
				})
			},
			on: {
				CANCEL: (_, enq) => {
					enq.sendTo('transaction', { type: 'CANCEL' })
				},
				SHUTDOWN: (_, enq) => {
					enq.sendTo('transaction', { type: 'SHUTDOWN' })
				}
			}
		},
		done: { type: 'final' }
	}
})
