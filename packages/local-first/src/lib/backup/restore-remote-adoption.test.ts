import { describe, expect, it } from 'vitest'
import wire from '../../../tests/fixtures/restore-journal-v1.json'
import {
	decodeRestoreJournalRecord,
	encodeRestoreJournalRecord,
	parseRestoreJournalRecord
} from './restore-journal.js'
import { isRestoreJournalSuccessor } from './restore-journal-successor.js'
import { issueWriteStep, reconcileWriteStep, writeStepCanReconcile } from './restore.js'

function fresh() {
	return parseRestoreJournalRecord({
		...wire,
		revision: 0,
		intent: {
			...wire.intent,
			plan: { ...wire.intent.plan, requirements: { local: 'notRequired', remote: 'required' } }
		},
		checkpoint: {
			kind: 'writing',
			completed: [],
			current: { status: 'notIssued', writeId: 'prepare', issuance: 0 }
		}
	})
}

describe('remote content observed without a local transaction attempt', () => {
	it('records exact content evidence without inventing a transaction or local durability', () => {
		const before = fresh(),
			step = before.intent.plan.preparation,
			after = reconcileWriteStep(before, step)
		expect(writeStepCanReconcile(before, step)).toBe(true)
		expect(isRestoreJournalSuccessor(before, after)).toBe(true)
		if (after.checkpoint.kind !== 'writing') throw new Error('Expected next batch')
		expect(after.checkpoint.completed[0]).toEqual({
			basis: 'remoteContentMatch',
			writeId: 'prepare',
			contentSha256: step.expectedContentSha256,
			localPersistence: 'unobserved',
			attempt: null
		})
		expect(decodeRestoreJournalRecord(encodeRestoreJournalRecord(after))).toEqual(after)
		expect(after.intent).toEqual(before.intent)
	})
	it('does not erase an issued attempt or replace retained comparison evidence', () => {
		const before = fresh(),
			step = before.intent.plan.preparation,
			adopted = reconcileWriteStep(before, step),
			issued = issueWriteStep(before, step)
		expect(isRestoreJournalSuccessor(issued, { ...adopted, revision: 2 })).toBe(false)
		if (adopted.checkpoint.kind !== 'writing') throw new Error('Expected next batch')
		expect(
			isRestoreJournalSuccessor(adopted, {
				...adopted,
				revision: 2,
				checkpoint: {
					...adopted.checkpoint,
					completed: [
						{
							writeId: 'prepare',
							issuance: 1,
							transactionId: 'unearned-receipt',
							settlement: { local: 'unobserved', remote: 'accepted' }
						}
					]
				}
			})
		).toBe(false)
	})
	it('requires the planned digest and refuses invented local persistence', () => {
		const before = fresh(),
			after = reconcileWriteStep(before, before.intent.plan.preparation)
		if (after.checkpoint.kind !== 'writing') throw new Error('Expected next batch')
		const entry = after.checkpoint.completed[0]
		for (const patch of [
			{ contentSha256: '9'.repeat(64) },
			{ localPersistence: 'persisted' },
			{ writeId: 'other-step' }
		])
			expect(() =>
				parseRestoreJournalRecord({
					...after,
					checkpoint: { ...after.checkpoint, completed: [{ ...entry, ...patch }] }
				})
			).toThrow('invalidJournal')
	})
	it('does not bypass a local durability requirement or reset a nonzero issuance counter', () => {
		const before = fresh(),
			step = before.intent.plan.preparation
		const required = parseRestoreJournalRecord({
			...before,
			intent: {
				...before.intent,
				plan: { ...before.intent.plan, requirements: { local: 'required', remote: 'required' } }
			}
		})
		expect(writeStepCanReconcile(required, step)).toBe(false)
		expect(() => reconcileWriteStep(required, step)).toThrow('Expected reconcilable')
		const prior = parseRestoreJournalRecord({
			...before,
			revision: 2,
			checkpoint: {
				kind: 'writing',
				completed: [],
				current: { status: 'notIssued', writeId: 'prepare', issuance: 1 }
			}
		})
		expect(writeStepCanReconcile(prior, step)).toBe(false)
		expect(
			isRestoreJournalSuccessor(prior, {
				...reconcileWriteStep(before, step),
				revision: 3
			})
		).toBe(false)
	})
})
