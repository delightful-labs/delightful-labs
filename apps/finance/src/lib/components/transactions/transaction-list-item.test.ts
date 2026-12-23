import type { WorkerTransferListView } from '#lib/contracts/worker-application.js'
import { groupTransactionsByDate } from '#lib/domain/transaction-groups.js'
import { expect, it } from 'vitest'
import { render } from 'svelte/server'
import type { TransactionRow } from '#lib/queries.js'
import TransactionListItem from './TransactionListItem.svelte'
import TransferList from '../transfers/TransferList.svelte'
import { queryLinksKey, type QueryLinkContext } from '#lib/filters/query-links.js'

const transaction: TransactionRow = {
	id: 'expense',
	bookedOn: '2026-10-23',
	amountMinor: 4217,
	currency: 'USD',
	categoryId: 'food',
	organizationId: 'org',
	accountId: 'checking',
	kind: 'expense',
	source: 'manual',
	description: 'Weekly groceries',
	memo: null,
	paymentMethod: null,
	checkId: null,
	checkDetailsId: null,
	internalTransferId: null,
	externalId: null,
	batchId: null
}
const scope = {
	href: 'https://finance.example/expenses?workspace=personal&page=2&account=cash',
	keys: ['workspace', 'page', 'account']
} satisfies QueryLinkContext
const context = new Map([[queryLinksKey, scope]])

it('renders a native list item with one named link, row content and query inheritance', () => {
	const { body } = render(TransactionListItem, {
		props: {
			href: '/expenses/expense',
			transaction,
			categoryName: 'Food',
			tagNames: ['Weekly', 'Home']
		},
		context
	})
	expect([...body.matchAll(/<li\b/g)]).toHaveLength(1)
	expect([...body.matchAll(/<a\b/g)]).toHaveLength(1)
	expect(body).toContain('aria-label="Transaction details: Food, Weekly groceries, USD 42.17"')
	expect(body).toContain('href="/expenses/expense?workspace=personal&amp;page=2&amp;account=cash"')
	expect(body).toContain('Weekly groceries')
	expect(body).toContain('Weekly, Home')
})

it('keeps a useful accessible name when category and description are unavailable', () => {
	const { body } = render(TransactionListItem, {
		props: {
			href: '/expenses/expense?page=3',
			transaction: { ...transaction, description: null },
			categoryName: undefined
		},
		context
	})
	expect(body).toContain('aria-label="Transaction details: Category unavailable, USD 42.17"')
	expect(body).toContain('href="/expenses/expense?page=3&amp;workspace=personal&amp;account=cash"')
})

it('renders transfer rows with independent dates, currencies, descriptions and a scoped destination', () => {
	const pairs: WorkerTransferListView['pairs'] = [
		{
			id: 'transfer',
			expense: { ...transaction, tagIds: [], tagNames: [] },
			income: {
				...transaction,
				tagIds: [],
				tagNames: [],
				id: 'income',
				kind: 'income',
				accountId: 'savings',
				bookedOn: '2026-10-24',
				currency: 'EUR',
				amountMinor: 4000,
				description: 'Received transfer'
			}
		}
	]
	const { body } = render(TransferList, {
		props: {
			view: {
				pairs,
				selected: null,
				accounts: [
					{ id: 'checking', name: 'Checking', kind: 'cash', currency: 'USD' },
					{ id: 'savings', name: 'Savings', kind: 'cash', currency: 'USD' }
				],
				groups: groupTransactionsByDate(pairs.map((pair) => pair.expense)).map((group) => ({
					...group,
					totals: [...group.totals]
				})),
				noAccountsSelected: false,
				page: 1,
				pageCount: 1,
				requestedPage: 1
			},
			onPage: () => {},
			pageHref: (page: number) => `/transfers?page=${page}`,
			transferHref: (id: string) => `/transfers/${id}`
		},
		context
	})
	expect([...body.matchAll(/<li\b/g)]).toHaveLength(1)
	expect([...body.matchAll(/<a\b/g)]).toHaveLength(1)
	expect(body).toContain('aria-label="Transfer details: Checking → Savings, USD 42.17 → EUR 40.00"')
	expect(body).toContain(
		'href="/transfers/transfer?workspace=personal&amp;page=2&amp;account=cash"'
	)
	expect(body).toContain('datetime="2026-10-23"')
	expect(body).toContain('datetime="2026-10-24"')
	expect(body).toContain('Weekly groceries')
	expect(body).toContain('Received transfer')
})

it('distinguishes income and expenses and signs their amounts in combined activity', () => {
	const expense = render(TransactionListItem, {
		props: { transaction, href: '/expenses/expense', categoryName: 'Food', showKind: true }
	}).body
	const income = render(TransactionListItem, {
		props: {
			transaction: { ...transaction, kind: 'income' },
			href: '/income/income',
			categoryName: 'Salary',
			showKind: true
		}
	}).body
	expect(expense).toContain('Expense')
	expect(expense).toContain('-USD 42.17')
	expect(income).toContain('Income')
	expect(income).toContain('USD 42.17')
	expect(income).not.toContain('-USD 42.17')
})
