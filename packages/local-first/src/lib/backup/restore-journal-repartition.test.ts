import { describe, expect, it } from 'vitest'
import wire from '../../../tests/fixtures/restore-journal-v1.json'
import {
	parseRestoreJournalRecord,
	encodeRestoreJournalRecord,
	decodeRestoreJournalRecord
} from './restore-journal.js'
import { isRestoreJournalSuccessor } from './restore-journal-successor.js'

function pair() {
	const attempt = {
		writeId: 'batch-notes',
		issuance: 1,
		transactionId: 'rejected-write',
		settlement: { local: 'persisted', remote: 'rejected' }
	}
	const before = parseRestoreJournalRecord({
		...wire,
		revision: 7,
		checkpoint: {
			kind: 'writing',
			completed: [
				{
					writeId: 'prepare',
					issuance: 1,
					transactionId: 'prepared',
					settlement: { local: 'persisted', remote: 'accepted' }
				}
			],
			current: { status: 'issued', ...attempt }
		}
	})
	const after = parseRestoreJournalRecord({
		...before,
		revision: 8,
		intent: {
			...before.intent,
			plan: {
				...before.intent.plan,
				sha256: '7'.repeat(64),
				batches: [
					{ writeId: 'part-one', expectedContentSha256: '8'.repeat(64), mappingIndexes: [1] },
					{ writeId: 'part-two', expectedContentSha256: '9'.repeat(64), mappingIndexes: [2] }
				]
			}
		},
		repartitioned: {
			planSha256: before.intent.plan.sha256,
			contentSha256: '5'.repeat(64),
			attempt
		},
		checkpoint: {
			kind: 'writing',
			completed: before.checkpoint.kind === 'writing' ? before.checkpoint.completed : [],
			current: { status: 'notIssued', issuance: 0, writeId: 'part-one' }
		}
	})
	return { before, after }
}
describe('repartitioning a confirmed rejected restore batch', () => {
	it('retains settled preparation, destination identities and the rejected receipt', () => {
		const { before, after } = pair()
		expect(isRestoreJournalSuccessor(before, after)).toBe(true)
		expect(decodeRestoreJournalRecord(encodeRestoreJournalRecord(after))).toEqual(after)
		expect(after.intent.plan.mappings).toEqual(before.intent.plan.mappings)
		expect(after.repartitioned?.attempt.transactionId).toBe('rejected-write')
	})
	it.each(['unobserved', 'accepted'])('refuses a write whose remote settlement is %s', (remote) => {
		const { before, after } = pair()
		if (before.checkpoint.kind !== 'writing' || before.checkpoint.current.status !== 'issued')
			throw new Error('Missing attempt')
		const unsafe = parseRestoreJournalRecord({
			...before,
			checkpoint: {
				...before.checkpoint,
				current: { ...before.checkpoint.current, settlement: { local: 'persisted', remote } }
			}
		})
		expect(isRestoreJournalSuccessor(unsafe, after)).toBe(false)
	})
	it('retains preparation adopted from another device when repartitioning a rejected financial batch', () => {
		const { before, after } = pair()
		if (before.checkpoint.kind !== 'writing' || after.checkpoint.kind !== 'writing')
			throw new Error('Expected financial checkpoints')
		const completed = [
			{
				basis: 'remoteContentMatch',
				writeId: before.intent.plan.preparation.writeId,
				contentSha256: before.intent.plan.preparation.expectedContentSha256,
				localPersistence: 'unobserved',
				attempt: null
			}
		]
		const prior = parseRestoreJournalRecord({
			...before,
			intent: {
				...before.intent,
				plan: { ...before.intent.plan, requirements: { local: 'notRequired', remote: 'required' } }
			},
			checkpoint: { ...before.checkpoint, completed }
		})
		const candidate = parseRestoreJournalRecord({
			...after,
			intent: {
				...after.intent,
				plan: { ...after.intent.plan, requirements: { local: 'notRequired', remote: 'required' } }
			},
			checkpoint: { ...after.checkpoint, completed }
		})
		expect(isRestoreJournalSuccessor(prior, candidate)).toBe(true)
		expect(candidate.checkpoint).toMatchObject({ completed })
	})
	it('refuses identity changes, stale revisions, lost rejection evidence and repeated repartitions', () => {
		const { before, after } = pair()
		const { repartitioned: _removed, ...withoutEvidence } = after
		for (const candidate of [
			{ ...after, revision: 10 },
			withoutEvidence,
			{
				...after,
				intent: {
					...after.intent,
					operation: { ...after.intent.operation, identityId: 'another-owner' }
				}
			},
			{
				...after,
				intent: {
					...after.intent,
					plan: { ...after.intent.plan, expectedGraphSha256: '0'.repeat(64) }
				}
			}
		])
			expect(isRestoreJournalSuccessor(before, candidate)).toBe(false)
		expect(
			isRestoreJournalSuccessor({ ...before, repartitioned: after.repartitioned }, after)
		).toBe(false)
	})
})
