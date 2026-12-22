import { queryFacts } from './worker-query.fixture.js'
import { expect, it } from 'vitest'
import { selectWorkerLedger, emptyLedgerFilters } from './worker-ledger.js'
import { workerLedgerView, type WorkerLedgerRecord } from '../../contracts/worker-application.js'
import type { FinanceQueryFacts } from './worker-queries.js'

const organizationId = '20000000-0000-4000-8000-000000000001'
const categoryId = '50000000-0000-4000-8000-000000000001'
function facts(): FinanceQueryFacts {
	return queryFacts({
		binding: {},
		status: 'ready',
		transaction: undefined,
		workspaces: [],
		accounts: [],
		membership: null,
		grants: [],
		tags: [],
		categories: [
			{
				id: categoryId,
				organizationId,
				name: 'Archived Food',
				kind: 'expense',
				isSystem: false,
				archivedAt: new Date('2026-01-01'),

				deleted: false
			}
		],
		transactions: [
			{
				id: '60000000-0000-4000-8000-000000000001',
				organizationId,
				accountId: '30000000-0000-4000-8000-000000000001',
				categoryId,
				internalTransferId: null,
				kind: 'expense',
				amountMinor: 1234,
				currency: 'USD',
				bookedOn: '2026-11-18',
				description: 'Coffee',
				memo: 'Client visit',
				tagIds: [],
				tagNames: ['Remote']
			},
			{
				id: '60000000-0000-4000-8000-000000000002',
				organizationId,
				accountId: '30000000-0000-4000-8000-000000000002',
				categoryId,
				internalTransferId: null,
				kind: 'expense',
				amountMinor: 5000,
				currency: 'TZS',
				bookedOn: '2026-11-17',
				description: 'Bus',
				memo: null,
				tagIds: [],
				tagNames: []
			},
			{
				id: '60000000-0000-4000-8000-000000000003',
				organizationId,
				accountId: '30000000-0000-4000-8000-000000000001',
				categoryId,
				internalTransferId: null,
				kind: 'income',
				amountMinor: 10000,
				currency: 'USD',
				bookedOn: '2026-11-19',
				description: 'Pay',
				memo: null,
				tagIds: [],
				tagNames: []
			}
		]
	})
}
it('combines worker filters, keeps archived category names and projects only display fields', () => {
	const view = selectWorkerLedger(
		facts(),
		'expense',
		{
			...emptyLedgerFilters,
			start: '2026-11-18',
			end: '2026-11-19',
			currency: 'USD',
			categoryId,
			query: 'client remote'
		},
		2
	)
	expect(view?.page).toBe(1)
	expect(view?.groups.flatMap((g) => g.transactions).map((t) => t.description)).toEqual(['Coffee'])
	expect(view?.groups[0]?.totals).toEqual([['USD', 1234n]])
	expect(view?.categories).toEqual([[categoryId, 'Archived Food']])
	expect(view?.currencies).toEqual(['TZS', 'USD'])
	expect(view?.groups[0]?.transactions[0]).not.toHaveProperty('memo')
	expect(view?.groups[0]?.transactions[0]).not.toHaveProperty('organizationId')
	expect(workerLedgerView.parse(structuredClone(view))).toEqual(view)
})
it('keeps missing reads distinct from empty results and rejects inverted ranges in the worker view', () => {
	expect(
		selectWorkerLedger({ ...facts(), transactions: null }, 'expense', emptyLedgerFilters, 1)
	).toBeNull()
	expect(
		selectWorkerLedger({ ...facts(), transactions: [] }, 'expense', emptyLedgerFilters, 1)
	).toMatchObject({ rangeValid: true, groups: [], page: 1, pageCount: 1 })
	expect(
		selectWorkerLedger(
			facts(),
			'expense',
			{ ...emptyLedgerFilters, start: '2026-11-20', end: '2026-11-18' },
			2
		)
	).toMatchObject({ rangeValid: false, groups: [], page: 1, pageCount: 1 })
})

it('combines both kinds, preserves row kinds, paginates after filtering and computes net totals', () => {
	const source = facts()
	const original = source.transactions?.[0]
	if (!original) throw new Error('Missing ledger fixture')
	const records = Array.from({ length: 28 }, (_, index): WorkerLedgerRecord => ({
		...original,
		id: crypto.randomUUID(),
		kind: (index % 2 === 0 ? 'expense' : 'income') satisfies typeof original.kind,
		amountMinor: index % 2 === 0 ? 100 : 300
	}))
	const view = selectWorkerLedger({ ...source, transactions: records }, null, emptyLedgerFilters, 2)
	expect(view?.groups.flatMap((group) => group.transactions)).toHaveLength(3)
	expect(view?.pageCount).toBe(2)
	expect(view?.groups[0]?.totals).toEqual([['USD', 2800n]])
	expect(view?.groups[0]?.transactions.map((row) => row.kind)).toEqual([
		'income',
		'expense',
		'income'
	])
})

it('applies explicit account links independently of sidebar selection, without finding unknown accounts', () => {
	const source = facts(),
		accountId = source.transactions?.[0]?.accountId
	if (!accountId) throw new Error('Missing account')
	const selected = selectWorkerLedger(source, null, { ...emptyLedgerFilters, accountId }, 1, [])
	expect(selected?.noAccountsSelected).toBe(false)
	expect(
		selected?.groups.flatMap((group) => group.transactions).map((row) => row.description)
	).toEqual(['Pay', 'Coffee'])
	expect(
		selectWorkerLedger(source, null, { ...emptyLedgerFilters, accountId: 'unavailable' }, 1)?.groups
	).toEqual([])
	expect(selectWorkerLedger(source, null, emptyLedgerFilters, 1, [])).toMatchObject({
		noAccountsSelected: true,
		groups: []
	})
})

it('retains selected empty or historical tag/category choices and matches duplicate names by ID', () => {
	const source = facts(),
		first = source.transactions?.[0]
	if (!first) throw new Error('Missing transaction')
	const chosen = '70000000-0000-4000-8000-000000000001',
		other = '70000000-0000-4000-8000-000000000002'
	const transactions = [
		{ ...first, tagIds: [chosen], tagNames: ['Shared'] },
		{ ...first, id: crypto.randomUUID(), tagIds: [other], tagNames: ['Shared'] }
	]
	const view = selectWorkerLedger(
		{ ...source, transactions },
		'expense',
		{ ...emptyLedgerFilters, tagId: chosen },
		1
	)
	expect(view?.groups.flatMap((group) => group.transactions).map((row) => row.id)).toEqual([
		first.id
	])
	expect(view?.filterTags).toContainEqual([chosen, null])
	const empty = selectWorkerLedger(
		{ ...source, transactions: [] },
		'expense',
		{ ...emptyLedgerFilters, tagId: chosen, categoryId },
		1
	)
	expect(empty?.groups).toEqual([])
	expect(empty?.filterTags).toEqual([[chosen, null]])
	expect(empty?.filterCategories).toEqual([[categoryId, 'Archived Food']])
})
