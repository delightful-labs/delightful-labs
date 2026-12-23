import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'svelte/server'
import TransactionChart from '#lib/components/reports/TransactionChart.svelte'
import CategoryLegend from '#lib/components/reports/CategoryLegend.svelte'
import type { TransactionRow } from '#lib/queries.js'
import { selectWorkerOverview } from '#lib/machines/runtime/worker-overview.js'
import { queryFacts } from '#lib/machines/runtime/worker-query.fixture.js'
import type { WorkerTransferRecord } from '#lib/contracts/worker-transfers.js'

function row(
	id: string,
	bookedOn: string,
	amountMinor: number,
	categoryId = 'food',
	currency = 'USD'
): TransactionRow {
	return {
		id,
		bookedOn,
		amountMinor,
		categoryId,
		currency,
		organizationId: 'org',
		accountId: 'account',
		kind: 'expense',
		source: 'manual',
		description: id,
		memo: null,
		paymentMethod: null,
		checkId: null,
		checkDetailsId: null,
		internalTransferId: null,
		externalId: null,
		batchId: null
	}
}
function overview(transactions: TransactionRow[], transfers: WorkerTransferRecord[] = []) {
	const data = selectWorkerOverview(
		queryFacts({
			transactions: transactions.map((row) => ({ ...row, tagIds: [], tagNames: [] })),
			transfers,
			categories: ['food', 'travel'].map((id) => ({
				id,
				organizationId: 'org',
				name: id === 'food' ? 'Food' : 'Travel',
				kind: 'expense',
				isSystem: false,
				archivedAt: null,

				deleted: false
			}))
		}),
		{ start: '2026-09-24', end: '2026-10-23', query: '', categoryId: '', currency: 'USD' },
		1,
		null
	)
	const html = render(TransactionChart, {
		props: {
			data,
			kind: 'expense',
			onfilterschange: () => {}
		}
	}).body
	return { html, data }
}
beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(new Date(2026, 9, 23, 12))
})
afterEach(() => vi.useRealTimers())

describe('transaction chart presentation', () => {
	it('uses the chosen inclusive date range and excludes dates outside either boundary', () => {
		const { html, data } = overview([
			row('included-start', '2026-09-24', 10),
			row('included-end', '2026-10-23', 20),
			row('excluded-old', '2026-09-23', 100),
			row('excluded-future', '2026-10-24', 100)
		])
		expect(
			data?.groups.flatMap((group) => group.transactions).map((row) => row.description)
		).toEqual(['included-end', 'included-start'])
		expect(html).toContain('USD 0.30')
	})
	it('aggregates integer category totals, includes zero entries and keeps currencies separate', () => {
		const { html, data } = overview([
			row('meal-one', '2026-10-23', 10),
			row('meal-two', '2026-10-23', 20),
			row('zero-entry', '2026-10-23', 0, 'travel'),
			row('euro-entry', '2026-10-23', 500, 'food', 'EUR')
		])
		expect(html).toContain('USD 0.30')
		expect(data?.slices).toContainEqual({ key: 'travel', value: 0n, name: 'Travel' })
		expect(
			data?.groups.flatMap((group) => group.transactions).map((row) => row.description)
		).not.toContain('euro-entry')
		expect(html).toContain('EUR')
		expect(html).not.toContain('USD 5.30')
	})
	it('excludes linked movements from totals, categories, and transaction rows', () => {
		const transactions = [
			row('ordinary-food', '2026-10-23', 500),
			{ ...row('linked-marker', '2026-10-23', 100), internalTransferId: 'transfer-a' },
			{ ...row('linked-food', '2026-10-23', 200), internalTransferId: 'transfer-b' },
			row('linked-travel', '2026-10-23', 300, 'travel')
		]
		const links = [
			{
				id: 'transfer-a',
				expenseTransactionId: 'linked-marker',
				incomeTransactionId: 'shared-income'
			},
			{
				id: 'transfer-b',
				expenseTransactionId: 'linked-food',
				incomeTransactionId: 'shared-income'
			},
			{
				id: 'transfer-pending',
				expenseTransactionId: 'linked-travel',
				incomeTransactionId: 'pending-income'
			}
		]
		const { html, data } = overview(
			transactions,
			links.map((link) => ({
				...link,
				organizationId: 'org',
				expenseAccountId: null,
				incomeAccountId: null,
				expenseAmountMinor: null,
				incomeAmountMinor: null,
				expenseCurrency: null,
				incomeCurrency: null,
				amountMinor: null,
				currency: null
			}))
		)
		expect(html).toContain('USD 5.00')
		expect(html).not.toContain('USD 10.00')
		expect(
			data?.groups.flatMap((group) => group.transactions).map((row) => row.description)
		).toEqual(['ordinary-food'])
		const legend = html.match(/<ul\b[^>]*>([\s\S]*?)<\/ul>/)?.[1]
		expect(legend).toBeDefined()
		expect(legend).toContain('Food')
		expect(legend).not.toContain('Travel')
	})
	it('handles empty periods and unavailable historical category names', () => {
		expect(overview([]).html).toContain('No Expenses in this time period.')
		expect(overview([row('historical', '2026-10-23', 100, 'removed')]).html).toContain(
			'Category unavailable'
		)
	})
	it('provides keyboard selection controls with the selected category exposed', () => {
		const html = render(CategoryLegend, {
			props: {
				items: [{ key: 'food', label: 'Food', value: 1234n, color: 'red' }],
				selectedKey: 'food',
				currency: 'USD',
				allLabel: 'All Categories',
				onselect: () => {},
				onclear: () => {}
			}
		}).body
		expect(html).toMatch(/aria-pressed="true"/)
		expect(html).toContain('USD 12.34')
		expect(html).toContain('All Categories')
	})
})
