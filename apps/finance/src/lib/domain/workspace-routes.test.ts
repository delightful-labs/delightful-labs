import { expect, it } from 'vitest'
import { switchedWorkspaceHref } from './workspace-routes.js'

it('clears an explicit account and pagination when switching workspaces and leaves transaction detail', () => {
	const href = switchedWorkspaceHref(
		'new-workspace',
		'/income/transaction-id',
		'?workspace=old&account=old-ledger&page=3&tag=chosen'
	)
	const url = new URL(href, 'https://finance.example')
	expect(url.pathname).toBe('/income')
	expect(url.searchParams.get('workspace')).toBe('new-workspace')
	expect(url.searchParams.has('account')).toBe(false)
	expect(url.searchParams.has('page')).toBe(false)
	expect(url.searchParams.get('tag')).toBe('chosen')
})
