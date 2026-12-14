import { financeFixture } from './helpers/worker-fixture.js'
import { expect, test, type Page } from '@playwright/test'

async function records(page: Page) {
	return financeFixture(page, 'fake-data.e2e:4')
}

test('fake data follows its own flag and survives refresh without duplication', async ({
	page
}, info) => {
	const enabled = info.config.metadata.seedEnabled === true
	const debug = info.config.metadata.debugEnabled === true
	let discoversAccountApp = false
	page.context().on('request', (request) => {
		if (
			request.method() === 'GET' &&
			new URL(request.url()).pathname.endsWith('/accounts/founding')
		)
			discoversAccountApp = true
	})
	const errors: string[] = []
	page.on('pageerror', (error) => errors.push(error.message))
	await page.goto('/accounts')
	await expect(
		page.getByRole('main').getByRole('heading', { name: 'Accounts', exact: true })
	).toBeVisible()
	// Readiness is independent of optional seeding; wait for its observable data result.
	if (enabled) await expect.poll(async () => (await records(page)).transactionIds.length).toBe(120)
	const initial = await records(page)
	expect(discoversAccountApp, 'a fresh guest learns its founding app from the backend').toBe(true)
	expect(initial.accountIds).toHaveLength(enabled ? 3 : 0)
	expect(initial.transactionIds).toHaveLength(enabled ? 120 : 0)
	if (enabled) expect(initial.kinds).toEqual(['bank', 'card', 'cash'])
	await expect(page.getByRole('button', { name: 'Developer menu', exact: true })).toHaveCount(
		debug ? 1 : 0
	)
	await page.reload()
	await expect(
		page.getByRole('main').getByRole('heading', { name: 'Accounts', exact: true })
	).toBeVisible()
	expect(await records(page)).toEqual(initial)
	if (enabled && debug) {
		const menu = page.getByRole('button', { name: 'Developer menu', exact: true })
		await menu.focus()
		await menu.press('Enter')
		const dialog = page.getByRole('dialog', { name: 'Developer menu', exact: true })
		await dialog
			.getByRole('button', { name: 'Add 25 sample Expense Transactions', exact: true })
			.click()
		await expect(dialog.getByRole('status')).toHaveText('Saved 25 of 25 sample transactions.')
		await expect.poll(async () => (await records(page)).transactionIds.length).toBe(145)
		await page.keyboard.press('Escape')
		await page.reload()
		await expect(
			page.getByRole('main').getByRole('heading', { name: 'Accounts', exact: true })
		).toBeVisible()
		expect((await records(page)).transactionIds).toHaveLength(145)
	}
	expect(errors).toEqual([])
})
