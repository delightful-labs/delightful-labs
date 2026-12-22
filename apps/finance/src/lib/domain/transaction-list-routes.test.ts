import { expect, it } from 'vitest'
import { transactionListLocation, transactionListQuery } from './transaction-list-routes.js'
import { withQueryParams } from './query-params.js'

it('round-trips combined filters and page without dropping account, tag or workspace scope', () => {
	const search =
		'?workspace=workspace-a&account=account-a&category=food&tag=tag-a&start=2026-10-01&end=2026-10-31&currency=USD&q=client+dinner&page=3'
	const location = transactionListLocation(search)
	expect(location.filters).toEqual({
		start: '2026-10-01',
		end: '2026-10-31',
		categoryId: 'food',
		tagId: 'tag-a',
		accountId: 'account-a',
		currency: 'USD',
		query: 'client dinner'
	})
	expect(location.requestedPage).toBe(3)
	const href = withQueryParams('/expenses' + search, transactionListQuery(location.filters, 1))
	const params = new URL(href, 'https://finance.example').searchParams
	expect(params.get('workspace')).toBe('workspace-a')
	expect(params.get('tag')).toBe('tag-a')
	expect(params.get('account')).toBe('account-a')
	expect(params.has('page')).toBe(false)
	expect(transactionListLocation(new URL(href, 'https://finance.example').search).filters).toEqual(
		location.filters
	)
})

it('clears optional filters and rejects invalid page numbers', () => {
	const location = transactionListLocation('?tag=chosen&account=one&page=invalid')
	expect(location.requestedPage).toBe(1)
	expect(transactionListQuery({ ...location.filters, tagId: '', accountId: '' }, 1)).toMatchObject({
		tag: null,
		account: null,
		page: null
	})
	for (const page of ['0', '-1', '1.5', '9007199254740992'])
		expect(transactionListLocation('?page=' + page).requestedPage).toBe(1)
})
