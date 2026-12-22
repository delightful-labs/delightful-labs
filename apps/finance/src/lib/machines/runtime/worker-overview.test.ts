import { expect, it } from 'vitest'
import { selectWorkerOverview } from './worker-overview.js'
import { queryFacts } from './worker-query.fixture.js'
import { emptyLedgerFilters } from './worker-ledger.js'
import type { WorkerLedgerRecord } from '../../contracts/worker-application.js'

const accountId = '30000000-0000-4000-8000-000000000001'
const categoryId = '50000000-0000-4000-8000-000000000001'
const tagId = '70000000-0000-4000-8000-000000000001'
function row(kind: WorkerLedgerRecord['kind'], amountMinor: number): WorkerLedgerRecord {
	return {
		id: crypto.randomUUID(),
		organizationId: '20000000-0000-4000-8000-000000000001',
		accountId,
		categoryId,
		kind,
		amountMinor,
		currency: 'USD',
		bookedOn: '2026-12-20',
		description: 'Matched',
		memo: null,
		internalTransferId: null,
		tagIds: [tagId],
		tagNames: ['Shared']
	}
}

it('uses the selected transaction kind and never mixes income and expenses in a chart', () => {
	const facts = queryFacts({ transactions: [row('expense', 1200), row('income', 50000)] })
	expect(selectWorkerOverview(facts, emptyLedgerFilters, 1, null, 'income')?.total).toBe(50000n)
	expect(selectWorkerOverview(facts, emptyLedgerFilters, 1, null, 'expense')?.total).toBe(1200n)
})

it('combines URL filters using tag IDs, allows open date bounds and honors explicit account scope', () => {
	const chosen = row('income', 50000)
	const facts = queryFacts({
		transactions: [chosen, { ...row('income', 10000), tagIds: ['other'] }]
	})
	expect(
		selectWorkerOverview(
			facts,
			{ ...emptyLedgerFilters, accountId, tagId, query: 'matched', start: '2026-12-20' },
			1,
			[],
			'income'
		)?.total
	).toBe(50000n)
	expect(
		selectWorkerOverview(facts, { ...emptyLedgerFilters, end: '2026-12-19' }, 1, null, 'income')
			?.total
	).toBe(0n)
	expect(
		selectWorkerOverview(
			facts,
			{ ...emptyLedgerFilters, start: '2026-12-21', end: '2026-12-20' },
			1,
			null,
			'income'
		)?.rangeValid
	).toBe(false)
	expect(selectWorkerOverview(facts, emptyLedgerFilters, 1, [], 'income')?.total).toBe(0n)
})

it('keeps currencies separate, refuses a missing explicit currency and distinguishes unread facts', () => {
	const facts = queryFacts({
		transactions: [row('income', 100), { ...row('income', 500), currency: 'TZS' }]
	})
	expect(
		selectWorkerOverview(facts, { ...emptyLedgerFilters, currency: 'USD' }, 1, null, 'income')
			?.total
	).toBe(100n)
	expect(
		selectWorkerOverview(facts, { ...emptyLedgerFilters, currency: 'TZS' }, 1, null, 'income')
			?.total
	).toBe(500n)
	expect(
		selectWorkerOverview(facts, { ...emptyLedgerFilters, currency: 'EUR' }, 1, null, 'income')
	).toMatchObject({ currency: 'EUR', total: 0n, slices: [] })
	expect(
		selectWorkerOverview({ ...facts, transfers: null }, emptyLedgerFilters, 1, null)
	).toBeNull()
	expect(
		selectWorkerOverview({ ...facts, status: 'failed' }, emptyLedgerFilters, 1, null)
	).toBeNull()
})
