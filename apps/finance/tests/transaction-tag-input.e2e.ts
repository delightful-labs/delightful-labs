import { expect, test } from '@playwright/test'
import { financeFixture } from './helpers/worker-fixture.js'

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

for (const kind of ['expense', 'income'] satisfies ('expense' | 'income')[]) {
	test(
		`${kind} tag autocomplete works through the transaction form on the first tap`,
		{ tag: ['@transactions', '@tags'] },
		async ({ page }) => {
			await page.goto('/accounts')
			await expect(page.getByRole('button', { name: 'Add Account', exact: true })).toBeEnabled()
			const data = await financeFixture(page, 'duplicate-names.e2e:123')
			const route = kind === 'expense' ? '/expenses' : '/income'
			await page.goto(`${route}/new?workspace=${data.organizationId}`)
			await expect(page.getByLabel('Amount', { exact: true })).toBeEnabled()
			await page.getByLabel('Amount', { exact: true }).fill('12.34')
			await page
				.getByRole('combobox', { name: 'Account', exact: true })
				.selectOption({ label: 'Ledger · USD' })
			if (kind === 'expense')
				await page.getByLabel('Category', { exact: true }).selectOption(data.categoryId)
			const input = page.getByRole('combobox', { name: 'Tags', exact: true })
			await input.tap()
			await expect(input).toBeFocused()
			const suggestions = page.getByRole('listbox', { name: 'Tags', exact: true })
			await expect(suggestions).toBeVisible()
			await expect(suggestions.getByRole('option')).toHaveText([
				kind === 'expense' ? 'Expense only' : 'Income only'
			])
			await input.pressSequentially('No matching tag')
			await expect(suggestions).not.toBeVisible()
			await expect(input).toBeFocused()
			await input.fill('')
			await input.pressSequentially(kind === 'expense' ? 'Exp' : 'Inc')
			await expect(input).toBeFocused()
			await expect(suggestions).toBeVisible()
			const option = suggestions.getByRole('option', {
				name: kind === 'expense' ? 'Expense only' : 'Income only',
				exact: true
			})
			const inputBox = await input.boundingBox(),
				optionBox = await option.boundingBox()
			if (!inputBox || !optionBox) throw new Error('Expected tag input and suggestion geometry')
			expect(
				Math.min(
					Math.abs(optionBox.y - inputBox.y - inputBox.height),
					Math.abs(inputBox.y - optionBox.y - optionBox.height)
				)
			).toBeLessThan(12)
			await option.tap()
			await expect(
				page.getByRole('button', {
					name: `Remove ${kind === 'expense' ? 'Expense only' : 'Income only'}`,
					exact: true
				})
			).toBeVisible()
			await expect(input).toHaveValue('')
			await expect(input).toBeFocused()
			await page.getByRole('button', { name: 'Save Transaction', exact: true }).tap()
			await expect(page).toHaveURL((url) => url.pathname === route)
			await expect(
				page
					.getByRole('listitem')
					.filter({ has: page.getByRole('link', { name: /^Transaction details:/ }) })
					.filter({ hasText: kind === 'expense' ? 'Expense only' : 'Income only' })
			).toHaveCount(1)
		}
	)
}
