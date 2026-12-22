import { createRawSnippet } from 'svelte'
import { render } from 'svelte/server'
import { expect, it } from 'vitest'
import PageHeader from './PageHeader.svelte'

it('keeps the heading and caller-owned action content in the page header', () => {
	const actions = createRawSnippet(() => ({
		render: () => '<button type="button">Add Account</button>'
	}))
	const html = render(PageHeader, { props: { title: 'Accounts', actions } }).body
	expect(html).toMatch(/<h1\b[^>]*>[\s\S]*?Accounts[\s\S]*?<\/h1>/)
	expect(html).toContain('<button type="button">Add Account</button>')
})

it('preserves plain headings and the existing secondary navigation action', () => {
	const plain = render(PageHeader, { props: { title: 'Income' } }).body
	expect(plain).toContain('Income')
	expect(plain).not.toContain('<button')
	const linked = render(PageHeader, {
		props: { title: 'Transaction', action: { href: '/expenses', label: 'Back to List' } }
	}).body
	expect(linked).toContain('href="/expenses"')
	expect(linked).toContain('Back to List')
})
