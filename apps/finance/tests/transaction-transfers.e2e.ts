import { financeFixture } from './helpers/worker-fixture.js'
import { expect, test, type Page } from '@playwright/test'
import { seedTransaction, persisted } from './helpers/transactions.js'

async function transactionExists(page: Page, id: string) {
	return financeFixture(page, 'transaction-transfers.e2e:5', id)
}

async function transferExists(page: Page, expenseTransactionId: string) {
	return financeFixture(page, 'transaction-transfers.e2e:18', expenseTransactionId)
}

async function seedLinkedTransfer(page: Page, expenseId: string, incomeId: string) {
	await financeFixture(page, 'transaction-transfers.e2e:31', { expenseId, incomeId })
	await page.goto(`/income/${incomeId}`)
	await expect(page.getByText('Linked to Transfer')).toBeVisible()
}

test(
	'links and unlinks a matching synced transaction without changing either transaction',
	{ tag: ['@transactions', '@transaction-edit'] },
	async ({ page }) => {
		const seed = await seedTransaction(page, 'transfer')
		if (!seed.counterpartId) throw new Error('Missing transfer counterpart fixture')
		await page.goto(`/expenses/${seed.id}`)
		const convertToTransfer = page.getByRole('checkbox', {
			name: 'Convert this transaction to a transfer',
			exact: true
		})
		await expect(convertToTransfer).not.toBeChecked()
		await expect(page.getByRole('region', { name: 'Matching transactions' })).toHaveCount(0)
		await convertToTransfer.check()
		const suggestions = page.getByRole('region', { name: 'Matching transactions' })
		const counterpart = suggestions.getByRole('radio', {
			name: 'Oct 25, 2026 · Destination ledger USD 1.00',
			exact: true
		})
		await expect(counterpart).toBeVisible()
		await expect(suggestions.getByRole('radio')).toHaveCount(1)
		await counterpart.check()
		await suggestions
			.getByRole('button', { name: 'Link to existing Transaction', exact: true })
			.click()
		await expect(suggestions.getByText('Linked to Transfer')).toBeVisible()
		await expect(suggestions.getByText('Transfer saved.', { exact: true })).toBeVisible()
		await expect
			.poll(() => persisted(page, seed.id))
			.toMatchObject({
				source: 'simplefin',
				externalId: 'imported-edit-test',
				transfers: [{ expenseTransactionId: seed.id, incomeTransactionId: seed.counterpartId }]
			})
		const counterpartId = seed.counterpartId
		if (!counterpartId) throw new Error('Missing transfer counterpart fixture')
		await expect
			.poll(() => persisted(page, counterpartId))
			.toMatchObject({
				source: 'simplefin',
				externalId: 'imported-transfer-counterpart',
				transfers: []
			})
		const openCounterpart = suggestions.getByRole('link', { name: 'Open Transaction', exact: true })
		await expect(openCounterpart).toHaveAttribute(
			'href',
			new RegExp(`/income/${counterpartId}\\?workspace=`)
		)
		await openCounterpart.click()
		await expect(page).toHaveURL(
			(url) =>
				url.pathname === `/income/${counterpartId}` && Boolean(url.searchParams.get('workspace'))
		)
		await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('1.00')
		const linkedCounterpart = page.getByRole('region', { name: 'Matching transactions' })
		await expect(
			linkedCounterpart.getByRole('link', { name: 'Open Transaction', exact: true })
		).toHaveAttribute('href', new RegExp(`/expenses/${seed.id}\\?workspace=`))
		await linkedCounterpart.getByRole('button', { name: 'Unlink Transfer', exact: true }).click()
		await expect(linkedCounterpart.getByText('Transfer saved.')).toBeVisible()
		await expect
			.poll(() => persisted(page, seed.id))
			.toMatchObject({ internalTransferId: null, transfers: [] })
		await expect
			.poll(() => persisted(page, counterpartId))
			.toMatchObject({ internalTransferId: null, transfers: [] })
	}
)

test(
	'shows an inconsistent transfer and prevents further link actions',
	{ tag: ['@transactions', '@transaction-edit'] },
	async ({ page }) => {
		const seed = await seedTransaction(page, 'transfer')
		if (!seed.counterpartId) throw new Error('Missing transfer counterpart fixture')
		await seedLinkedTransfer(page, seed.id, seed.counterpartId)
		const suggestions = page.getByRole('region', { name: 'Matching transactions' })
		await suggestions.getByRole('link', { name: 'Open Transaction', exact: true }).click()
		await expect(page).toHaveURL(
			(url) => url.pathname === `/expenses/${seed.id}` && Boolean(url.searchParams.get('workspace'))
		)
		await expect(suggestions.getByText('Linked to Transfer')).toBeVisible()
		await financeFixture(page, 'transaction-transfers.e2e:154', seed.counterpartId)
		await expect(suggestions.getByText(/This transfer link is inconsistent\./)).toBeVisible()
		await expect(
			page.getByRole('checkbox', { name: 'Convert this transaction to a transfer' })
		).toHaveCount(0)
		await expect(suggestions.getByRole('button', { name: 'Unlink Transfer' })).toHaveCount(0)
		await expect(page.getByRole('button', { name: 'Delete Transactions' })).toHaveCount(0)
	}
)

test(
	'deletes both transactions from the linked-transaction choices',
	{ tag: ['@transactions', '@transaction-edit'] },
	async ({ page }) => {
		const seed = await seedTransaction(page, 'transfer')
		if (!seed.counterpartId) throw new Error('Missing transfer counterpart fixture')
		await seedLinkedTransfer(page, seed.id, seed.counterpartId)
		await page.getByRole('button', { name: 'Delete Transactions', exact: true }).click()
		const dialog = page.getByRole('dialog', { name: 'Delete Transactions' })
		await expect(
			dialog.getByText('Both transactions and their transfer link will be deleted.')
		).toBeVisible()
		await expect(
			dialog.getByText(/other transaction will remain as ordinary income or expense/)
		).toBeVisible()
		await dialog.getByRole('button', { name: 'Delete Transactions', exact: true }).click()
		await expect(
			page.getByText('Both linked transactions were deleted on this device.')
		).toBeVisible()
		await expect.poll(() => transactionExists(page, seed.id)).toBe(false)
		await expect.poll(() => transactionExists(page, seed.counterpartId!)).toBe(false)
		await expect.poll(() => transferExists(page, seed.id)).toBe(false)
	}
)

test(
	'unlinks and deletes only the current transaction, restoring the counterpart to totals',
	{ tag: ['@transactions', '@transaction-edit'] },
	async ({ page }) => {
		const seed = await seedTransaction(page, 'transfer')
		if (!seed.counterpartId) throw new Error('Missing transfer counterpart fixture')
		await seedLinkedTransfer(page, seed.id, seed.counterpartId)
		await page.getByRole('button', { name: 'Delete Transactions', exact: true }).click()
		const dialog = page.getByRole('dialog', { name: 'Delete Transactions' })
		await dialog.getByRole('button', { name: 'Delete Transaction', exact: true }).click()
		await expect(
			page.getByText(
				'This transaction was unlinked and deleted on this device. The other transaction remains.'
			)
		).toBeVisible()
		await expect.poll(() => transactionExists(page, seed.counterpartId!)).toBe(false)
		await expect.poll(() => transactionExists(page, seed.id)).toBe(true)
		await expect.poll(() => transferExists(page, seed.id)).toBe(false)
		await expect
			.poll(() => persisted(page, seed.id))
			.toMatchObject({ internalTransferId: null, amountMinor: 100, source: 'simplefin' })
		await page.goto('/expenses')
		// The restored transaction contributes to the expense chart on its transaction page.
		await page.getByRole('button', { name: 'Filter Transactions', exact: true }).click()
		await page.getByRole('radio', { name: 'Custom', exact: true }).check()
		await page.getByLabel('Start Date', { exact: true }).fill('2026-10-01')
		await page.getByLabel('End Date', { exact: true }).fill('2026-10-31')
		await page.keyboard.press('Escape')
		await expect(page.getByText('Total Expenses: USD 1.00', { exact: true })).toBeVisible()
	}
)

test(
	'suggests an exact amount match and filters out other amounts',
	{ tag: ['@transactions', '@transaction-edit'] },
	async ({ page }) => {
		const seed = await seedTransaction(page, 'transfer')
		await page.goto(`/expenses/${seed.id}`)
		const convertToTransfer = page.getByRole('checkbox', {
			name: 'Convert this transaction to a transfer',
			exact: true
		})
		await expect(page.getByRole('region', { name: 'Matching transactions' })).toHaveCount(0)
		await convertToTransfer.check()
		const suggestions = page.getByRole('region', { name: 'Matching transactions' })
		await expect(
			suggestions.getByRole('radio', {
				name: 'Oct 25, 2026 · Destination ledger USD 1.00',
				exact: true
			})
		).toBeVisible()
		await expect(suggestions.getByRole('radio')).toHaveCount(1)
	}
)

test(
	'linked transfers remain in combined and account activity while both charts exclude their endpoints',
	{ tag: ['@transactions', '@accounts'] },
	async ({ page }) => {
		const seed = await seedTransaction(page, 'transfer')
		if (!seed.counterpartId) throw new Error('Missing transfer counterpart')
		await seedLinkedTransfer(page, seed.id, seed.counterpartId)
		const workspace = new URL(page.url()).searchParams.get('workspace')
		if (!workspace) throw new Error('Missing workspace')
		await page.goto(`/?workspace=${workspace}`)
		const links = page.getByRole('link', { name: /^Transaction details:/ })
		await expect(links).toHaveCount(3)
		await expect(links.and(page.locator(`[href*="${seed.id}"]`))).toBeVisible()
		await expect(links.and(page.locator(`[href*="${seed.counterpartId}"]`))).toBeVisible()
		await expect(page.getByLabel('Daily total: USD 1.01', { exact: true })).toBeVisible()
		await page.goto(`/expenses?workspace=${workspace}`)
		await expect(
			page.getByRole('region', { name: 'Expenses by Category', exact: true })
		).toContainText('No Expenses in this time period.')
		await expect(links).toHaveCount(1)
		await page.goto(`/income?workspace=${workspace}`)
		await expect(
			page.getByRole('region', { name: 'Income by Category', exact: true })
		).toContainText('Total Income: USD 1.01')
		await expect(links).toHaveCount(2)
		await page.goto(`/accounts?workspace=${workspace}`)
		await page
			.getByRole('table', { name: 'Accounts', exact: true })
			.getByRole('link', { name: 'Editable ledger', exact: true })
			.click()
		await expect(links).toHaveCount(1)
		await expect(page.getByLabel('Daily total: -USD 1.00', { exact: true })).toBeVisible()
	}
)
